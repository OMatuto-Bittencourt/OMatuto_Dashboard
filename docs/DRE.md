# DRE: regras, decisões e limitações

Tela `/dre`. O cálculo tem três camadas:

1. **Banco** (`supabase/dre.sql`): estrutura das linhas, de-para e views. Classifica cada lançamento.
2. **`lib/dre.ts`**: consultas, sempre em transação só de leitura.
3. **`lib/dre-calculo.ts`**: monta as linhas, os subtotais e as análises. Sem banco, testado em `tests/`.

Antes de usar, rodar `supabase/dre.sql` no SQL Editor do Supabase. Ele pode ser rodado de novo sem duplicar nada. Sem ele, a tela avisa
que o DRE ainda não foi criado. A conferência no fim do script precisa dar `diferenca = 0,00` em todos os meses.

## Critério

Regime de **competência** (`d_competencia` do Everest). Data de pagamento aparece no detalhe, mas nunca apura resultado.

## De onde vem cada valor

| Parte do DRE | Fonte | Observação |
|---|---|---|
| Vendas | `dashboard.vw_fat_mensal_loja` (Colibri e 3S) | Sem a taxa de serviço, que é informativa |
| Compras, despesas, folha, impostos | `everest_matuto.cap_titulos` | Valor original do título |
| Divisão da nota entre as linhas | `everest_matuto.adc_compras_itens` | Só define a proporção |
| Taxas de cartão, vales e iFood | `car_movimentos`, operação 149 menos 153 | Só de títulos não estornados |
| Folha por funcionário | `rh_matuto.folha_resumo` e `rh_matuto.folha` | Só o perfil master vê. Não entra na conta |

## Contra a dupla contagem

- Entram os títulos `ATIVO`, `LIQUIDADO` e os `BAIXADO` com "Título Agrupado" na observação.
- Ficam fora `ESTORNADO`, `SUBSTITUÍDO` e a série `TAG`. A `TAG` é a soma de títulos baixados que já entraram.
- O valor vem do título, nunca dos itens da nota. Uma nota com carne e limpeza vira duas partes, e as partes somam o título.
- A folha do DRE é a do contas a pagar. A do RM serve para conferir e para abrir por pessoa.

## Folha: Everest × TOTVS

O total da folha vem do Everest, tanto no DRE quanto na Visão geral. O TOTVS confere esse total e o abre por pessoa. As duas se ligam por
loja, mês e item. A regra está em `vw_dre_folha_rm` (por pessoa) e `vw_dre_folha_conciliacao` (por loja, sem nomes).

| Item | Everest (fornecedor) | TOTVS RM |
|---|---|---|
| Salários e adiantamentos | 1463 | Líquido da folha mensal e do adiantamento |
| 13º | 1575 | Líquido do período 4 |
| Férias | 1353 | Evento 4440 |
| Rescisões | 1354 | Evento 5575 |
| Pensão alimentícia | 1481 | Eventos 2108 e 2212 |

- **Só no Everest:** INSS, FGTS, dias trabalhados, benefícios, sindicatos, ações e avulsos. O RM carregado não tem esses valores.
- **Só no TOTVS:** pró-labore dos sócios (`CODTIPO = 'D'`) e quem está em empresa sem loja. Ficam fora da comparação.
- A comparação usa meses completos no Everest e com folha no RM, que começa em set/2026. Diferença abaixo de R$ 1 conta como igual.
- Em set e out/2026, férias batem em 32 de 32 casos, salários em 34 de 38, rescisões em 24 de 29 e pensão em 9 de 9 (um caso = um mês de
  uma loja). A maior diferença é a rescisão da loja 15: R$ 5.448 a mais no Everest em cada mês.

**Visão geral.** Mês completo no Everest usa a folha completa. Os outros seguem com a folha parcial do TOTVS (salário + 8% de FGTS), com o
aviso na tela. A variação contra o mês anterior só aparece quando os dois meses têm a mesma fonte. O % é menor que o do DRE porque ali o
faturamento inclui a taxa de serviço. Sem `dre.sql` no banco, a Visão geral continua como era.

## Classificação (`dashboard.dre_depara`)

| `tipo_regra` | Usada quando | `chave` |
|---|---|---|
| `item` | O título é de nota e o item tem regra própria | código do item |
| `familia` | O item não tem regra própria | 1º dígito do código (1 bebidas, 2 alimentos, 5 uso e consumo, 7 serviços) |
| `tipo_fornecedor` | O título é de nota, mas os itens não estão no banco | tipo no cadastro do fornecedor |
| `fornecedor` | O título foi lançado direto no financeiro | código do fornecedor |
| `cliente_car` | Taxa retida no contas a receber | código do cliente (adquirente, vale, iFood) |

Sem regra, o lançamento vai para **A classificar › Sem regra definida**. Cada regra tem uma justificativa, que a tela mostra.

Para mudar uma classificação em todo o histórico:

```sql
update dashboard.dre_depara set linha = 'royalties', justificativa = 'Confirmado pelo cliente em ...', atualizado_em = now()
where tipo_regra = 'fornecedor' and chave = '1234';
```

Para mudar só a partir de um mês, feche a vigência (`vigente_ate`) e insira outra regra com `vigente_de` no dia seguinte. Rodar
`dre.sql` de novo não desfaz ajustes em `dre_depara`, mas refaz nomes, ordem e descrições em `dre_linhas`.

## Como as linhas são calculadas

- Uma linha calculada é a soma de valor × sinal das linhas principais acima dela.
- **"sem dado"** é diferente de zero: não há fonte no banco. A linha fica fora da soma, e os subtotais abaixo recebem o selo **parcial**.
- **"não apurado"**: nada foi lançado entre um subtotal e o seguinte. É o caso hoje de EBIT e Resultado líquido, que só repetiriam o EBITDA.
- **A classificar** é subtraído do EBITDA e sempre aparece.
- **Equipamentos** e **taxa de serviço** são informativos, fora do resultado.
- Análise vertical: linha ÷ vendas do mesmo mês. Horizontal: variação sobre o mês anterior.
- Referência do CMV: 35% das vendas (`META_CMV`), definida pelo cliente.

Um mês é **completo** quando a carga do Everest começa até um mês antes dele e vai até 20 dias depois do fim. A folha e os impostos são lançados no
mês seguinte. A tela abre nos últimos quatro meses completos, e os demais aparecem como parciais. Se o período tem algum mês
parcial, os cartões não mostram percentual de CMV, folha e EBITDA, porque faltam despesas.

## Vendas por canal e iFood

A tela da linha Vendas (`/dre/vendas`) abre o valor por canal: Balcão, Mesa, Delivery (modo "Entrega"), Ficha e Totem.

- O Colibri informa o canal **com** a taxa de serviço, e a linha Vendas é **sem**. A consulta (`canaisDre`) desconta o `servico` que o mesmo
  relatório traz por canal. Essa soma é igual ao serviço do mês desde jun/2026. No 3S o canal já vem sem a gorjeta.
- A soma dos canais é sempre a linha Vendas. O que os relatórios do Colibri não explicam aparece em "Sem canal informado"
  (R$ 360,00 em jun/2026 e R$ 368,99 em ago/2026, loja 12; −R$ 631,00 em dez/2026, loja 07, ainda em aberto). Maio começa com a carga parcial.
- "Delivery e taxa do iFood" põe a venda do PDV ao lado da linha `fin_ifood`. A taxa **não** é descontada de novo. Mês incompleto no Everest
  não mostra percentual, e falta de lançamento é "sem dado", não zero.
- A taxa é cerca de 18,7% em todas as lojas e meses: é um percentual cadastrado no Everest, não a comissão do extrato do iFood. A loja 11 está
  sem iFood no Everest de 20 a 31/10/2026, por isso aparece abaixo das outras.

## Tela

- **Cartões:** vendas (com a variação contra o período anterior de mesma duração, só quando ele tem venda em todos os meses), CMV,
  folha, EBITDA e resultado líquido. Sem dado suficiente (mês incompleto ou subtotal não apurado), o cartão mostra **Não apurado**.
- **Análise de desempenho** (recolhível; o navegador lembra): divisão da venda entre CMV, folha, EBITDA e outras despesas, só quando as
  quatro partes são apuradas e positivas e não há mês incompleto (`composicaoReceita`). Evolução do EBITDA em % da venda, com variação
  em pontos percentuais; mês incompleto aparece vazado e tracejado.
- **Tabela:** busca por conta ou subconta (abre os grupos necessários), expandir/recolher tudo, coluna de análise em **% da venda**,
  **Variação** ou só **Valores**. Linhas abertas e modo de análise ficam na URL. Cores: receita em verde, subtotais em vermelho claro,
  EBITDA em âmbar; na variação, verde/vermelho seguem o tipo da conta (despesa subindo é ruim). No celular, a tabela vira lista por competência.
- **Painel da conta:** clicar no nome ou num valor abre o detalhamento sem sair do DRE: competência, valor, % da venda, comparação com o
  mês anterior e com a média do período, evolução, composição (por subconta; sem subconta, por fornecedor ou, nas vendas, por loja) e os
  maiores lançamentos. Os lançamentos vêm da server action `resumoConta` (`app/(painel)/dre/acoes.ts`), com a mesma máscara de nomes
  restritos da tela de detalhe. "Ver lançamentos" leva para `/dre/[linha]`.
- **Exportação:** Excel gerado no navegador, sem dependência (`lib/xlsx.ts` e `lib/dre-exportar.ts`), com todas as contas e subcontas.
  PDF pela impressão do navegador, em paisagem, com todos os grupos abertos.

## Acesso

Nas linhas marcadas como `restrito` (folha, pessoas físicas e cartão), nomes e observações só vão para `admin` e `master`. O corte é feito no
servidor, então o dado não chega ao navegador. A tabela de folha por pessoa é só para `master`. A comparação Everest × TOTVS não tem nomes e aparece para todos.

## Limitações

- **CMV é compra, não consumo.** O inventário e a ficha técnica exportados do Everest só têm o cabeçalho (sem quantidade nem custo), e o custo do Everest vem quebrado desde 23/09/2026.
- **Sem fonte no banco:** descontos, créditos tributários, taxa de propaganda, equipe administrativa, depreciação e IRPJ/CSLL.
- **Impostos sobre venda** só incluem o que foi lançado no contas a pagar (Simples, ICMS e ISS).
- **Energia:** o Everest usa o vencimento como competência.
- **Aguardando o cliente:** empresas do grupo e pagamentos mensais a pessoas físicas.
- **Plano gerencial:** se o Everest passar a exportar "Conta Plano Gerencial", ele pode substituir o de-para por fornecedor.

## Quando entrar a API do Everest

A troca é só na carga das tabelas `everest_matuto.*`. Se as colunas forem mantidas, views, consultas e telas não mudam.

## Desempenho

Somar o DRE exige ler todo o contas a pagar e as taxas do contas a receber (cerca de 112 mil lançamentos, 3 a 6 s no banco). Por isso o
servidor lê tudo **uma vez** e guarda na memória (`livroDre`, em `lib/dre.ts`). Trocar mês, loja, linha ou página só filtra o que já está
lá (`lib/dre-livro.ts`), em menos de 1 s.

- **Quando o livro é relido:** quando há carga nova do Everest (`everest_matuto.ingestoes`) ou mudança no de-para, na loja de uma empresa
  ou no nome de uma loja. A conferência é leve e acontece no máximo a cada minuto. Quem está navegando recebe o valor anterior enquanto o
  novo é lido. Alteração feita direto em `cap_titulos`, sem passar por `ingestoes`, só aparece ao reiniciar o servidor.
- **Vendas, meses e comparação da folha** valem por 5 minutos. Depois disso a tela responde com o último valor e busca o novo em segundo plano.
- **Primeira abertura:** depois de reiniciar o servidor, alguém espera a leitura inicial. Abrir a Visão geral já a adianta.
- **Memória:** cerca de 85 MB no servidor. Durante a troca do livro, os dois ficam guardados por alguns segundos.
- A máscara dos nomes restritos é aplicada no servidor, antes de agrupar ou devolver qualquer lançamento. A folha por pessoa do TOTVS nunca
  é guardada.
- `dre.sql` cria um índice só com as taxas (`car_movimentos_taxas_idx`), e a view junta títulos e taxas antes dos filtros.

## Testes

`npm test` cobre montagem, subtotais, linhas sem dado, análises, período padrão, filtros, comparação da folha, a fonte da folha na Visão geral, vendas por canal, taxa do iFood, busca, período anterior, divisão da venda e a planilha exportada.
