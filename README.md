# OMatuto_Dashboard

Dashboard interno que cruza o **faturamento do PDV Colibri** com a **folha do TOTVS RM** por loja, a partir do Supabase
(schemas `colibri_matuto` e `rh_matuto`).

## Telas

| Rota | Conteúdo |
|---|---|
| `/` | Visão geral: KPIs do mês, faturamento mensal e diário da rede, tabela por loja (faturamento, ticket, folha, folha/faturamento, status) |
| `/vendas` | Vendas por mês e loja: faturamento diário, faturamento médio por hora, modo de venda, meio de pagamento e entregas |
| `/dre` | DRE por competência: período e loja, análise vertical e horizontal, e detalhe de cada linha até o lançamento e os itens da nota ([regras](docs/DRE.md)) |
| `/ligacao` | Ligação Colibri × RM: pendências, ligações vigentes e coligadas classificadas fora de loja |
| `/modelo` | Modelo de dados: tabelas, views, PKs e FKs lidas do catálogo do Postgres |

## Banco (Supabase `omatuto-dados`)

- `colibri_matuto` e `rh_matuto`: carregados pelo n8n, dados brutos em JSON (`dados`). Não alterar.
- `dashboard`: ligação loja × coligada e views tipadas usadas pelo app. Não é tocado pelos syncs.
  O DRE precisa de `supabase/dre.sql`, rodado depois de `dashboard.sql`.
- `everest_matuto` e `"3s_matuto"`: financeiro/compras (Everest) e vendas do PDV 3S. Dados brutos, lidos pelas views.

## Chave de relacionamento

```
relatorio_linhas.dados (texto da loja) ──> dashboard.vw_loja_chaves ──> colibri_matuto.lojas.id (loja_id)
                                                                          │
                                         dashboard.coligada_loja (codcoligada, vigente_de, vigente_ate)
                                                                          │
                                  rh_matuto.folha_resumo / funcionarios / filiais (dados->>'CODCOLIGADA')
```

- Nunca ligar só pelo número da loja: há números duplicados em cadastros antigos ("Ant").
- As PKs físicas das tabelas do RM (`linha`) são posicionais; para relacionar use `CODCOLIGADA` + `CHAPA`.
- Folha × faturamento só é exibido para meses fechados com todos os dias de venda sincronizados
  (`dashboard.vw_cobertura_colibri`).

**Folha da Visão geral:** nos meses completos no Everest é a folha completa, igual à do DRE ([regras](docs/DRE.md)). Nos demais, o
custo vem do TOTVS e é parcial (salário pago + FGTS estimado de 8%). Não inclui INSS patronal,
RAT/FAP, terceiros, benefícios e provisões, porque a tabela `rh_matuto.encargos` ainda está vazia.

## Variáveis de ambiente

| Variável | Obrigatória | Descrição |
|---|---|---|
| `DATABASE_URL` | sim | Connection string do Supabase (Transaction pooler, porta 6543) |
| `SESSION_SECRET` | não | Chave (32+ caracteres) que assina o cookie de sessão. Se ausente, é derivada da `DATABASE_URL`; trocar invalida todas as sessões |
| `DATABASE_CA_CERT` | não | Certificado CA do Supabase (PEM) para validar o TLS do banco |
| `DATABASE_SSL=disable` | não | Só para desenvolvimento com Postgres local |

As consultas do painel rodam em transação `read only`. As únicas gravações são as de login/contas
(`dashboard.usuarios` e `dashboard.usuarios_eventos`: troca de senha, criar/desativar conta, histórico).
Recomenda-se um usuário dedicado, só com leitura nos dados e gravação nessas duas tabelas
(rodar no SQL Editor do Supabase, trocando a senha):

```sql
create role dashboard_ro login password 'TROQUE_ESTA_SENHA';

-- leitura
grant usage on schema colibri_matuto, rh_matuto, everest_matuto, "3s_matuto", dashboard to dashboard_ro;
grant select on all tables in schema colibri_matuto, rh_matuto, everest_matuto, "3s_matuto", dashboard to dashboard_ro;
alter default privileges in schema colibri_matuto grant select on tables to dashboard_ro;
alter default privileges in schema rh_matuto grant select on tables to dashboard_ro;
alter default privileges in schema everest_matuto grant select on tables to dashboard_ro;
alter default privileges in schema "3s_matuto" grant select on tables to dashboard_ro;
alter default privileges in schema dashboard grant select on tables to dashboard_ro;

-- gravação só onde o app precisa (login, troca de senha, admin de contas)
grant insert, update on dashboard.usuarios, dashboard.usuarios_eventos to dashboard_ro;
grant usage on all sequences in schema dashboard to dashboard_ro;  -- usuarios_eventos.id é identity

alter role dashboard_ro bypassrls;  -- as tabelas têm RLS ligado sem políticas
```

Sem os grants de gravação, o login até funciona, mas troca de senha e a tela `/admin` falham por permissão.

No pooler, o usuário fica `dashboard_ro.<project-ref>`. Use o host que aparece em **Connect → Transaction pooler**
(pode ser `aws-0-…` ou `aws-1-…`; o host errado responde `tenant/user not found`). Se a senha tiver `@`, `#`, `/`,
`?` ou `:`, codifique na URL (`@` → `%40`, `#` → `%23`). Se o `bypassrls` for recusado, crie políticas
`for select to dashboard_ro using (true)` nas tabelas lidas, ou use temporariamente a connection string padrão.

## Acesso

- Login próprio em `/login` (e-mail e senha), usuários em `dashboard.usuarios`. Senhas guardadas só como hash scrypt.
- Sessão em cookie assinado (`httpOnly`, 8 horas). Trocar a senha encerra as sessões antigas.
- No primeiro acesso, o usuário é obrigado a criar uma senha pessoal (`/trocar-senha`).
- 5 tentativas erradas bloqueiam o e-mail/IP por 15 minutos.
- Perfis: **master** cria admins e usuários; **admin** cria usuários; **usuário** só consulta o painel.
  Ninguém altera o master; admin não altera outro admin.
- Tela `/admin` (master e admin): criar conta (gera senha temporária, mostrada uma vez), desativar/reativar
  (desativar derruba as sessões na hora), redefinir senha, e painel de quem criou cada conta e quando.
- Toda ação fica registrada em `dashboard.usuarios_eventos`.

## Deploy (Easypanel)

O app é implantado a cada merge na `main`. Build pelo `Dockerfile` (Next.js standalone, porta **3000**).
Configure as variáveis acima no serviço do Easypanel.

## Desenvolvimento

```bash
npm ci
cp .env.example .env.local   # preencher
npm run dev
npm test        # cálculos do DRE
```
