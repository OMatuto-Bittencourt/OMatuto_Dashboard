-- Módulo DRE do painel O Matuto (Etapa 2). Rodar no SQL Editor do Supabase, depois de supabase/dashboard.sql.
--
-- O que faz: cria 2 tabelas e 6 views no schema `dashboard`, um índice em everest_matuto.car_movimentos e liga às lojas
-- as empresas que faltavam: 3 do Everest e 1 do TOTVS RM.
-- O que NÃO faz: não altera nem apaga nenhum lançamento financeiro. Pode ser rodado de novo sem duplicar nada.
--
-- Regras principais (detalhes em docs/DRE.md):
--  * Regime de competência (d_competencia). Nada aqui usa data de pagamento para apurar resultado.
--  * O valor vem sempre do título do contas a pagar. Os itens da nota só dizem quanto vai para cada linha.
--  * Ficam fora: ESTORNADO, SUBSTITUÍDO e a série TAG (soma de títulos BAIXADOS, contaria duas vezes).
--  * Sem regra no de-para = "A classificar". Nada é escondido em outra linha.

begin;

-- ---------------------------------------------------------------------------
-- 1) Vínculo empresa Everest -> loja que faltava (só preenche se estiver vazio)
-- ---------------------------------------------------------------------------
-- Base: cartões recebidos x venda da loja, jul a out/2026 (relatório da Etapa 1, item 9).
update everest_matuto.empresas e
   set loja_id = v.loja_id, atualizado_em = now()
  from (values (102, '1677507001385'),   -- LEONOR JAIME            -> 41 Churrascaria Ibitinga
               (54,  '1752021182736'),   -- EXPRESSA DEBORA D.PEDRO -> 08 Expressa Dom Pedro
               (55,  '1492707416392')    -- EXPRESSA AVELINO JUNDIAI-> 12 Expressa Jundiaí
       ) v(empresa, loja_id)
 where e.empresa = v.empresa and e.loja_id is null;

-- Mesma empresa no TOTVS RM: a coligada 21 (Jaime) estava sem loja. CNPJ igual ao da empresa 102 do Everest, e com ela a folha líquida
-- da loja 41 fecha com a do Everest (set e out/2026). Afeta também a folha da loja 41 na Visão geral.
insert into dashboard.coligada_loja (codcoligada, loja_id, vigente_de, observacao, cnpj_loja)
select 21, '1677507001385', date '2020-01-01', '41 Chusc Ibitinga - Jaime (mesmo CNPJ da empresa 102 do Everest)', '14550658000181'
where not exists (select 1 from dashboard.coligada_loja where codcoligada = 21);

-- ---------------------------------------------------------------------------
-- 2) Estrutura do DRE
-- ---------------------------------------------------------------------------
create table if not exists dashboard.dre_linhas (
  codigo    text primary key check (codigo ~ '^[a-z0-9_]+$'),
  pai       text references dashboard.dre_linhas (codigo),
  ordem     int  not null,
  nome      text not null,
  tipo      text not null check (tipo in ('valor', 'calculada', 'sem_dado', 'informativo')),
  sinal     smallint not null default -1 check (sinal in (-1, 0, 1)),
  restrito  boolean not null default false,
  descricao text
);
create index if not exists dre_linhas_pai_idx on dashboard.dre_linhas (pai);
comment on table dashboard.dre_linhas is
 'Linhas do DRE. "calculada" = soma de valor x sinal das linhas principais acima dela. "sem_dado" = sem fonte no banco (a tela mostra "sem dado", nunca zero). "informativo" = fora do resultado. restrito = nomes e observações só para admin/master.';
alter table dashboard.dre_linhas enable row level security;

insert into dashboard.dre_linhas (codigo, pai, ordem, nome, tipo, sinal, restrito, descricao) values
 ('vendas',            null, 100, 'Vendas (receita bruta)', 'valor', 1, false, 'Venda do PDV (Colibri e 3S), sem a taxa de serviço.'),
 ('impostos',          null, 200, 'Impostos sobre venda', 'valor', -1, false, 'Simples, ICMS e ISS lançados no contas a pagar. PIS, COFINS e outros não foram encontrados no banco.'),
 ('descontos',         null, 300, 'Descontos', 'sem_dado', -1, false, 'O relatório de descontos do Colibri ainda não é extraído.'),
 ('vendas_liquidas',   null, 400, 'Vendas líquidas', 'calculada', 0, false, 'Vendas − impostos sobre venda − descontos.'),
 ('cmv',               null, 500, 'CMV (compras)', 'valor', -1, false, 'Compras de alimentos e bebidas do mês. Não considera variação de estoque. Referência do cliente: até 35% das vendas.'),
 ('descartaveis',      null, 600, 'Descartáveis', 'valor', -1, false, 'Embalagens, copos, guardanapos, sacolas e similares, pelo código do item na nota.'),
 ('creditos',          null, 700, 'Créditos tributários', 'sem_dado', 1, false, 'Não há fonte no banco.'),
 ('royalties',         null, 800, 'Royalties', 'valor', -1, false, 'Somente MTO Franquias. Outras empresas do grupo estão em "A classificar".'),
 ('resultado_bruto',   null, 900, 'Resultado bruto', 'calculada', 0, false, 'Vendas líquidas − CMV − descartáveis + créditos tributários − royalties.'),
 ('ocupacao',          null, 1000, 'Custo de ocupação', 'valor', -1, false, 'Aluguel, condomínio, estacionamento e tributos do ponto.'),
 ('utilidades',        null, 1100, 'Utilidades', 'valor', -1, false, 'Energia, água, gás, telefone e internet.'),
 ('informatica',       null, 1200, 'Informática', 'valor', -1, false, 'Licenças de sistemas, suporte e suprimentos.'),
 ('servicos',          null, 1300, 'Serviços de terceiros', 'valor', -1, false, 'Consultorias, dedetização, seguros e outros serviços.'),
 ('materiais',         null, 1400, 'Materiais e insumos', 'valor', -1, false, 'Limpeza, uniformes, escritório, carvão e utensílios.'),
 ('manutencao',        null, 1500, 'Manutenção', 'valor', -1, false, 'Reparos, refrigeração, exaustão e obras pequenas.'),
 ('taxas',             null, 1600, 'Taxas diversas', 'valor', -1, false, 'Prefeituras, alvarás e guias.'),
 ('marketing',         null, 1700, 'Marketing local', 'valor', -1, false, 'Agência, mídia, gráfica e comunicação visual.'),
 ('financeiras',       null, 1800, 'Despesas financeiras', 'valor', -1, false, 'Taxas de cartão, vales e iFood (operação 149 menos o estorno 153 do contas a receber) e tarifas.'),
 ('folha',             null, 1900, 'Folha de pagamento', 'valor', -1, true, 'Folha, encargos, rescisões, benefícios e avulsos lançados no contas a pagar.'),
 ('propaganda',        null, 2000, 'Taxa de propaganda', 'sem_dado', -1, false, 'Há pagamentos à 95 TH Publicidade que podem ser esta linha. Estão em "A classificar" até o cliente confirmar.'),
 ('a_classificar',     null, 2100, 'A classificar', 'valor', -1, true, 'Lançamentos sem fundamento suficiente para entrar em outra linha. São subtraídos do resultado e ficam visíveis.'),
 ('ebitda',            null, 2200, 'EBITDA', 'calculada', 0, false, 'Resultado bruto − todas as despesas − A classificar.'),
 ('equipe_adm',        null, 2300, 'Equipe administrativa', 'sem_dado', -1, false, 'Não identificada no banco.'),
 ('depreciacao',       null, 2400, 'Depreciação', 'sem_dado', -1, false, 'Não há fonte no banco.'),
 ('ebit',              null, 2500, 'EBIT', 'calculada', 0, false, 'EBITDA − equipe administrativa − depreciação.'),
 ('irpj_csll',         null, 2600, 'IRPJ / CSLL', 'sem_dado', -1, false, 'Nenhum lançamento identificado no banco.'),
 ('resultado_liquido', null, 2700, 'Resultado líquido', 'calculada', 0, false, 'EBIT − IRPJ / CSLL.'),
 ('equipamentos',      null, 2800, 'Equipamentos (investimento)', 'informativo', 0, false, 'Compra de bens duráveis. Fora do EBITDA.'),
 ('taxa_servico',      null, 2900, 'Taxa de serviço cobrada', 'informativo', 0, false, 'Cobrada do cliente nas churrascarias. Fora das vendas e do resultado.'),
 -- subcategorias
 ('impostos_simples',        'impostos', 201, 'Simples Nacional', 'valor', -1, false, null),
 ('impostos_icms_iss',       'impostos', 202, 'ICMS, ISS e guias estaduais', 'valor', -1, false, null),
 ('cmv_alimentos',           'cmv', 501, 'Alimentos', 'valor', -1, false, 'Itens de nota com código iniciado em 2 e sachês de alimento.'),
 ('cmv_bebidas',             'cmv', 502, 'Bebidas', 'valor', -1, false, 'Itens de nota com código iniciado em 1.'),
 ('cmv_sem_item',            'cmv', 503, 'Compras sem item identificado', 'valor', -1, false, 'Fornecedor de alimento ou bebida cujo título não tem os itens da nota no banco.'),
 ('ocupacao_shopping',       'ocupacao', 1001, 'Shoppings e condomínios', 'valor', -1, false, null),
 ('ocupacao_aluguel',        'ocupacao', 1002, 'Aluguel de imóvel', 'valor', -1, false, null),
 ('ocupacao_estacionamento', 'ocupacao', 1003, 'Estacionamento', 'valor', -1, false, null),
 ('ocupacao_municipal',      'ocupacao', 1004, 'Tributos municipais do ponto', 'valor', -1, false, null),
 ('util_energia',            'utilidades', 1101, 'Energia', 'valor', -1, false, 'O Everest usa a data do vencimento como competência.'),
 ('util_agua',               'utilidades', 1102, 'Água e esgoto', 'valor', -1, false, null),
 ('util_gas',                'utilidades', 1103, 'Gás', 'valor', -1, false, null),
 ('util_telefone',           'utilidades', 1104, 'Telefone e internet', 'valor', -1, false, null),
 ('info_sistemas',           'informatica', 1201, 'Licenças e sistemas', 'valor', -1, false, null),
 ('info_suporte',            'informatica', 1202, 'Suporte, equipamentos e suprimentos', 'valor', -1, false, null),
 ('serv_consultoria',        'servicos', 1301, 'Consultorias e jurídico', 'valor', -1, false, null),
 ('serv_limpeza',            'servicos', 1302, 'Dedetização, limpeza e lavanderia', 'valor', -1, false, null),
 ('serv_seguros',            'servicos', 1303, 'Seguros', 'valor', -1, false, null),
 ('serv_outros',             'servicos', 1304, 'Outros serviços', 'valor', -1, false, null),
 ('mat_limpeza',             'materiais', 1401, 'Limpeza e higiene', 'valor', -1, false, null),
 ('mat_uniformes',           'materiais', 1402, 'Uniformes e EPI', 'valor', -1, false, null),
 ('mat_escritorio',          'materiais', 1403, 'Escritório e bobinas', 'valor', -1, false, null),
 ('mat_carvao',              'materiais', 1404, 'Carvão', 'valor', -1, false, null),
 ('mat_outros',              'materiais', 1405, 'Utensílios e outros', 'valor', -1, false, 'Inclui item de uso e consumo (código iniciado em 5) ainda sem regra própria.'),
 ('mkt_campanhas',           'marketing', 1701, 'Agência, mídia e eventos', 'valor', -1, false, null),
 ('mkt_grafica',             'marketing', 1702, 'Gráfica e comunicação visual', 'valor', -1, false, null),
 ('fin_ifood',               'financeiras', 1801, 'iFood', 'valor', -1, false, 'Comissão e taxas retidas pelo iFood.'),
 ('fin_cartoes',             'financeiras', 1802, 'Cartões', 'valor', -1, false, null),
 ('fin_vales',               'financeiras', 1803, 'Vales e Elo', 'valor', -1, false, null),
 ('fin_outras',              'financeiras', 1804, 'Outras taxas e tarifas', 'valor', -1, false, null),
 ('folha_salarios',          'folha', 1901, 'Salários e adiantamentos', 'valor', -1, true, null),
 ('folha_encargos',          'folha', 1902, 'Encargos (INSS e FGTS)', 'valor', -1, true, null),
 ('folha_rescisoes',         'folha', 1903, 'Rescisões, férias e 13º', 'valor', -1, true, null),
 ('folha_beneficios',        'folha', 1904, 'Benefícios', 'valor', -1, true, 'Vales, saúde, odontologia, alojamento e refeição de funcionários.'),
 ('folha_sindicatos',        'folha', 1905, 'Sindicatos', 'valor', -1, true, null),
 ('folha_acoes',             'folha', 1906, 'Ações e acordos trabalhistas', 'valor', -1, true, null),
 ('folha_avulsos',           'folha', 1907, 'Avulsos e recrutamento', 'valor', -1, true, null),
 ('grupo_empresas',          'a_classificar', 2101, 'Empresas do grupo', 'valor', -1, false, 'J Jost, 1997 Adm, Financeiro MTO-JJ-1997, 95 TH e Eve. Falta o cliente dizer se é royalty, propaganda ou administração.'),
 ('pessoas_fisicas',         'a_classificar', 2102, 'Pagamentos mensais a pessoas físicas', 'valor', -1, true, 'Falta o cliente dizer se é salário, pró-labore ou distribuição de lucro.'),
 ('class_cartao',            'a_classificar', 2103, 'Cartão corporativo', 'valor', -1, true, null),
 ('class_veiculos',          'a_classificar', 2104, 'Veículos e combustível', 'valor', -1, false, null),
 ('class_outros',            'a_classificar', 2105, 'Sem regra definida', 'valor', -1, true, 'Fornecedor ou item ainda sem regra no de-para.')
on conflict (codigo) do update set pai = excluded.pai, ordem = excluded.ordem, nome = excluded.nome, tipo = excluded.tipo,
  sinal = excluded.sinal, restrito = excluded.restrito, descricao = excluded.descricao;

-- ---------------------------------------------------------------------------
-- 3) De-para: o que vai para qual linha
-- ---------------------------------------------------------------------------
create table if not exists dashboard.dre_depara (
  tipo_regra    text not null check (tipo_regra in ('fornecedor', 'item', 'familia', 'tipo_fornecedor', 'cliente_car')),
  chave         text not null,
  linha         text not null references dashboard.dre_linhas (codigo),
  justificativa text not null,
  vigente_de    date not null default date '2000-01-01',
  vigente_ate   date,
  atualizado_em timestamptz not null default now(),
  primary key (tipo_regra, chave, vigente_de),
  constraint dre_depara_vigencia_ck check (vigente_ate is null or vigente_ate >= vigente_de),
  constraint dre_depara_sem_sobreposicao exclude using gist
    (tipo_regra with =, chave with =, daterange(vigente_de, vigente_ate, '[]') with &&)
);
create index if not exists dre_depara_linha_idx on dashboard.dre_depara (linha);
comment on table dashboard.dre_depara is
 'Regras de classificação do DRE. fornecedor = título sem nota; item/familia = item da nota (familia = 1º dígito); tipo_fornecedor = nota sem itens; cliente_car = taxa retida no contas a receber. Sem regra = class_outros. Para mudar a classificação a partir de um mês, feche a vigência da regra e crie outra.';
alter table dashboard.dre_depara enable row level security;

-- "do nothing": rodar de novo não desfaz ajuste feito à mão na tabela.
insert into dashboard.dre_depara (tipo_regra, chave, linha, justificativa) values
 ('familia', '1', 'cmv_bebidas', 'Código iniciado em 1 no Everest: bebidas e revenda'),
 ('familia', '2', 'cmv_alimentos', 'Código iniciado em 2 no Everest: alimentos'),
 ('familia', '5', 'mat_outros', 'Código iniciado em 5 no Everest: uso e consumo, sem regra própria do item'),
 ('familia', '7', 'manutencao', 'Código iniciado em 7 no Everest: serviços'),
 ('tipo_fornecedor', 'INSUMOS', 'cmv_sem_item', 'Nota sem itens no banco; cadastro do fornecedor: insumos'),
 ('tipo_fornecedor', 'MATERIA PRIMA', 'cmv_sem_item', 'Nota sem itens no banco; cadastro do fornecedor: matéria-prima'),
 ('tipo_fornecedor', 'REVENDA', 'cmv_sem_item', 'Nota sem itens no banco; cadastro do fornecedor: revenda'),
 ('tipo_fornecedor', 'DESC/EMBALAGEM', 'descartaveis', 'Nota sem itens no banco; cadastro do fornecedor: descartáveis e embalagens'),
 ('tipo_fornecedor', 'OBRAS', 'manutencao', 'Nota sem itens no banco; cadastro do fornecedor: obras'),
 ('tipo_fornecedor', 'EQUIP/MANUTENCAO', 'manutencao', 'Nota sem itens no banco; cadastro do fornecedor: equipamento e manutenção'),
 ('cliente_car', '1256', 'fin_ifood', 'IFOOD'),
 ('cliente_car', '1244', 'fin_cartoes', 'CIELO'),
 ('cliente_car', '1119', 'fin_cartoes', 'REDECARD'),
 ('cliente_car', '1248', 'fin_vales', 'SODEXO'),
 ('cliente_car', '1245', 'fin_vales', 'ALELO'),
 ('cliente_car', '1250', 'fin_vales', 'TICKET'),
 ('cliente_car', '1252', 'fin_vales', 'VR'),
 ('cliente_car', '1251', 'fin_vales', 'VEROCARD'),
 ('cliente_car', '1249', 'fin_vales', 'ELO'),
 ('cliente_car', '1247', 'fin_vales', 'BEN VISA VALE'),
 -- títulos sem nota: código do fornecedor no Everest
 ('fornecedor', '1360', 'impostos_simples', 'SIMPLES NACIONAL · o próprio fornecedor cadastrado no Everest é a conta'),
 ('fornecedor', '1359', 'impostos_icms_iss', 'ICMS · o próprio fornecedor cadastrado no Everest é a conta'),
 ('fornecedor', '1362', 'impostos_icms_iss', 'ISSQN · o próprio fornecedor cadastrado no Everest é a conta'),
 ('fornecedor', '1834', 'impostos_icms_iss', 'DARE-SP · o próprio fornecedor cadastrado no Everest é a conta'),
 ('fornecedor', '998', 'royalties', 'MTO FRANQUIAS · cobrança mensal da franqueadora MTO'),
 ('fornecedor', '1762', 'cmv_sem_item', 'MDXS DISTRIBUIDORA DE BEBIDAS E ALIMENTO · fornecedor de alimento ou bebida; título sem nota com itens'),
 ('fornecedor', '1065', 'cmv_sem_item', 'JOATE COMERCIO E REPRESENTACOES DE PRODU · fornecedor de alimento ou bebida; título sem nota com itens'),
 ('fornecedor', '1018', 'cmv_sem_item', 'Minerva S.a. · fornecedor de alimento ou bebida; título sem nota com itens'),
 ('fornecedor', '1161', 'cmv_sem_item', 'CARAPRETA · fornecedor de alimento ou bebida; título sem nota com itens'),
 ('fornecedor', '2037', 'cmv_sem_item', '55.944.217 FAGNER SANTOS DE SOUSA · fornecedor de alimento ou bebida; título sem nota com itens'),
 ('fornecedor', '2047', 'cmv_sem_item', 'QUEIJARIA ALVORADA MISSIONEIRA · fornecedor de alimento ou bebida; título sem nota com itens'),
 ('fornecedor', '1696', 'cmv_sem_item', 'VIVE LE VIN · fornecedor de alimento ou bebida; título sem nota com itens'),
 ('fornecedor', '2183', 'cmv_sem_item', 'MATEUS (VASILHAME KS) · fornecedor de alimento ou bebida; título sem nota com itens'),
 ('fornecedor', '2095', 'descartaveis', 'RIO NOVO EMBALAGENS LTDA · ramo do fornecedor'),
 ('fornecedor', '1970', 'descartaveis', 'SLIM KITCHEN · ramo do fornecedor'),
 ('fornecedor', '1089', 'descartaveis', 'UNILABEL COMERCIO DE ETIQUETAS ADESIVA L · ramo do fornecedor'),
 ('fornecedor', '1415', 'ocupacao_shopping', 'CONS. SHOPP. PQ D. PEDRO · condomínio, aluguel ou associação do shopping'),
 ('fornecedor', '1589', 'ocupacao_shopping', 'CONSORCIO SHOPPING PARQUE DOM PEDRO · condomínio, aluguel ou associação do shopping'),
 ('fornecedor', '1421', 'ocupacao_shopping', 'SHOPPING METRO TATUAPE · condomínio, aluguel ou associação do shopping'),
 ('fornecedor', '1416', 'ocupacao_shopping', 'ADMINISTRADORA SHOPPING PARQUE DAS BANDE · condomínio, aluguel ou associação do shopping'),
 ('fornecedor', '1417', 'ocupacao_shopping', 'CONSORCIO EMPREENDEDOR DO SHOPPING PIRAC · condomínio, aluguel ou associação do shopping'),
 ('fornecedor', '1206', 'ocupacao_shopping', 'SUBCONDOMINIO POLO SHOPPING INDAIATUBA · condomínio, aluguel ou associação do shopping'),
 ('fornecedor', '1420', 'ocupacao_shopping', 'SHOPPING METRO ITAQUERA · condomínio, aluguel ou associação do shopping'),
 ('fornecedor', '1422', 'ocupacao_shopping', 'CONSORCIO EMPREENDEDOR SHOPPING TAMBORE · condomínio, aluguel ou associação do shopping'),
 ('fornecedor', '1413', 'ocupacao_shopping', 'ASSOCIACAO SHOPPING HORTOLANDIA · condomínio, aluguel ou associação do shopping'),
 ('fornecedor', '1419', 'ocupacao_shopping', 'CONSORCIO EMPREENDEDOR CAMPINAS SHOPPING · condomínio, aluguel ou associação do shopping'),
 ('fornecedor', '1412', 'ocupacao_shopping', 'CONDOMINIO CIVIL DO INTERNACIONAL GUARUL · condomínio, aluguel ou associação do shopping'),
 ('fornecedor', '1414', 'ocupacao_shopping', 'SHOPPING CENTER IGUATEMI CAMPINAS · condomínio, aluguel ou associação do shopping'),
 ('fornecedor', '1349', 'ocupacao_shopping', 'MAXISHOP ADMINISTRACAO E PARTICIPACOES S · condomínio, aluguel ou associação do shopping'),
 ('fornecedor', '1732', 'ocupacao_shopping', 'AMERICA MALL''S GESTAO E ADMINISTRACAO · condomínio, aluguel ou associação do shopping'),
 ('fornecedor', '1350', 'ocupacao_shopping', 'CONDOMINIO MAXI SHOPPING JUNDIAI · condomínio, aluguel ou associação do shopping'),
 ('fornecedor', '1471', 'ocupacao_shopping', 'SUDOESTE PARTICIPACOES E ADMINISTRACAO · condomínio, aluguel ou associação do shopping'),
 ('fornecedor', '1418', 'ocupacao_shopping', 'CONDOMINIO CIVIL VOLUNTARIO DO UNIMART S · condomínio, aluguel ou associação do shopping'),
 ('fornecedor', '2191', 'ocupacao_shopping', 'SHOPPING CENTER IGUATEMI ESPLANADA · condomínio, aluguel ou associação do shopping'),
 ('fornecedor', '1351', 'ocupacao_shopping', 'ASSOCIACAO DOS LOJISTAS DO MAXI SHOPPING · condomínio, aluguel ou associação do shopping'),
 ('fornecedor', '1456', 'ocupacao_shopping', 'ASSOCIACAO DOS LOJISTAS DO INTERNACIONAL · condomínio, aluguel ou associação do shopping'),
 ('fornecedor', '1329', 'ocupacao_aluguel', 'ALUGUEL LOJA · o próprio fornecedor cadastrado no Everest é a conta'),
 ('fornecedor', '1625', 'ocupacao_aluguel', 'EVERALDO ALUGUEL · o próprio fornecedor cadastrado no Everest é a conta'),
 ('fornecedor', '1627', 'ocupacao_aluguel', 'DILAMARA ALUGUEL · o próprio fornecedor cadastrado no Everest é a conta'),
 ('fornecedor', '2125', 'ocupacao_estacionamento', 'MHO AGROPECUARIA (ESTACIONAMENTO) · o próprio fornecedor cadastrado no Everest é a conta'),
 ('fornecedor', '1558', 'ocupacao_estacionamento', 'ESTACIONAMENTO · o próprio fornecedor cadastrado no Everest é a conta'),
 ('fornecedor', '2091', 'ocupacao_estacionamento', 'GUSTAVO CARVALHO P (PIX 224.764.388.47) · observação dos títulos: aluguel de estacionamento'),
 ('fornecedor', '2135', 'ocupacao_municipal', 'PREFEITURA MUNICIPAL DE CAMPINAS · observação dos títulos: renovação anual Setec e tributos municipais do ponto'),
 ('fornecedor', '1302', 'util_energia', 'CPFL · o próprio fornecedor cadastrado no Everest é a conta'),
 ('fornecedor', '1512', 'util_energia', 'COOPERATIVA NOVA ENERGIA/NEX ENERGY · o próprio fornecedor cadastrado no Everest é a conta'),
 ('fornecedor', '1301', 'util_agua', 'SANASA CAMPINAS · o próprio fornecedor cadastrado no Everest é a conta'),
 ('fornecedor', '1303', 'util_gas', 'COMGAS · o próprio fornecedor cadastrado no Everest é a conta'),
 ('fornecedor', '1307', 'util_gas', 'ULTRAGAZ · o próprio fornecedor cadastrado no Everest é a conta'),
 ('fornecedor', '1305', 'util_telefone', 'VIVO · o próprio fornecedor cadastrado no Everest é a conta'),
 ('fornecedor', '1306', 'util_telefone', 'CLARO · o próprio fornecedor cadastrado no Everest é a conta'),
 ('fornecedor', '1387', 'util_telefone', 'NET TURBO · o próprio fornecedor cadastrado no Everest é a conta'),
 ('fornecedor', '1434', 'util_telefone', 'CONNECT TELECOM · o próprio fornecedor cadastrado no Everest é a conta'),
 ('fornecedor', '1457', 'util_telefone', 'VOZIO  COMUNICACAO LTDA · o próprio fornecedor cadastrado no Everest é a conta'),
 ('fornecedor', '1545', 'util_telefone', 'AMIGO E AVATO · observação dos títulos: internet'),
 ('fornecedor', '1339', 'info_sistemas', 'ACOM SISTEMAS/EVEREST · licença ou mensalidade de sistema'),
 ('fornecedor', '1314', 'info_sistemas', 'TOTVS S.A. · licença ou mensalidade de sistema'),
 ('fornecedor', '1327', 'info_sistemas', 'COLIBRI SISTEMAS · licença ou mensalidade de sistema'),
 ('fornecedor', '2158', 'info_sistemas', '3S CHECKOUT · licença ou mensalidade de sistema'),
 ('fornecedor', '1330', 'info_sistemas', 'PLAN SISTEMAS  LTDA · licença ou mensalidade de sistema'),
 ('fornecedor', '1381', 'info_sistemas', 'HARMO · licença ou mensalidade de sistema'),
 ('fornecedor', '1556', 'info_sistemas', 'TAGME SISTEMAS · licença ou mensalidade de sistema'),
 ('fornecedor', '1648', 'info_sistemas', 'LENANZO CERTIFICADORA DIGITAL LTDA · licença ou mensalidade de sistema'),
 ('fornecedor', '1792', 'info_sistemas', 'SKYTEF · licença ou mensalidade de sistema'),
 ('fornecedor', '1551', 'info_sistemas', 'CARMOB/2VTEC SOLUCOES TECNOLOGICAS · licença ou mensalidade de sistema'),
 ('fornecedor', '2056', 'info_sistemas', 'PLAY DEVELOPER · licença ou mensalidade de sistema'),
 ('fornecedor', '1430', 'info_sistemas', 'TECSYSTEN · licença ou mensalidade de sistema'),
 ('fornecedor', '1514', 'info_sistemas', 'PEKUS · licença ou mensalidade de sistema'),
 ('fornecedor', '1328', 'info_suporte', 'DIMEP · equipamento, suprimento ou suporte de informática e ponto'),
 ('fornecedor', '1336', 'info_suporte', 'W/COM - IMPRESSORAS · equipamento, suprimento ou suporte de informática e ponto'),
 ('fornecedor', '1528', 'info_suporte', 'WE2 INFORMATICA · equipamento, suprimento ou suporte de informática e ponto'),
 ('fornecedor', '1055', 'info_suporte', 'THOMASI & CASELL IMPRESSORAS LTDA · equipamento, suprimento ou suporte de informática e ponto'),
 ('fornecedor', '2041', 'info_suporte', 'CONTROL ID · equipamento, suprimento ou suporte de informática e ponto'),
 ('fornecedor', '1549', 'info_suporte', 'GOLDSYSTEM SEGURANCA ELETRONICA · equipamento, suprimento ou suporte de informática e ponto'),
 ('fornecedor', '1318', 'info_suporte', 'ROMILDO · observação dos títulos: rede, CPU, PDV e CFTV'),
 ('fornecedor', '2107', 'info_suporte', 'SMART ID · observação dos títulos: manutenção de impressora'),
 ('fornecedor', '1259', 'info_suporte', 'PORBRACH · observação dos títulos: manutenção de impressora'),
 ('fornecedor', '1839', 'serv_consultoria', 'BITTENCOURT CONSULTORIA EMPRESARIAL & FR · consultoria, jurídico ou nutrição'),
 ('fornecedor', '2119', 'serv_consultoria', 'B&M CONSULTORES · consultoria, jurídico ou nutrição'),
 ('fornecedor', '2122', 'serv_consultoria', 'FERESHTEH MATHIAS · consultoria, jurídico ou nutrição'),
 ('fornecedor', '2094', 'serv_consultoria', 'FERESHTEH MATHIAS MORAES DE SOUZA · consultoria, jurídico ou nutrição'),
 ('fornecedor', '2015', 'serv_consultoria', 'CONSULTORIA DE DOCES · consultoria, jurídico ou nutrição'),
 ('fornecedor', '1394', 'serv_limpeza', 'D. D. PORTO CONTROLE DE PRAGAS URBANAS · dedetização, controle de pragas ou limpeza técnica'),
 ('fornecedor', '1898', 'serv_limpeza', 'PRIMORDIAL CONTROLE DE PRAGAS · dedetização, controle de pragas ou limpeza técnica'),
 ('fornecedor', '1446', 'serv_limpeza', 'SOUSA QUIMICA PRODUTOS E MANUTENCAO DE L · dedetização, controle de pragas ou limpeza técnica'),
 ('fornecedor', '2082', 'serv_limpeza', 'MICROBIAL · dedetização, controle de pragas ou limpeza técnica'),
 ('fornecedor', '1897', 'serv_limpeza', 'CODIGO MUNDO EM SERVICOS · dedetização, controle de pragas ou limpeza técnica'),
 ('fornecedor', '1837', 'serv_limpeza', 'BIOTRATA · observação dos títulos: dedetização e limpeza de caixa d''água e de gordura'),
 ('fornecedor', '1594', 'serv_limpeza', 'LAVANDERIA · observação dos títulos: lavanderia'),
 ('fornecedor', '1968', 'serv_limpeza', 'BRUNO ALMEIDA · observação dos títulos: lavanderia'),
 ('fornecedor', '1896', 'serv_limpeza', 'GRASIELI NOVAIS · observação dos títulos: limpeza de coifa'),
 ('fornecedor', '1654', 'serv_seguros', 'SEGUROS · seguradora'),
 ('fornecedor', '1452', 'serv_seguros', 'PORTO SEGURO COMPANHIA DE SEGUROS GERAIS · seguradora'),
 ('fornecedor', '1680', 'serv_seguros', 'ALLIANZ SEGUROS S/A · seguradora'),
 ('fornecedor', '1681', 'serv_seguros', 'YELUM SEGURADORA · seguradora'),
 ('fornecedor', '2049', 'serv_seguros', 'MAG SEGUROS · seguradora'),
 ('fornecedor', '2117', 'serv_seguros', 'MAG SEGUROS · seguradora'),
 ('fornecedor', '1552', 'serv_outros', 'CORREIO · correio, frete ou direitos autorais (ECAD)'),
 ('fornecedor', '1615', 'serv_outros', 'ECAD · correio, frete ou direitos autorais (ECAD)'),
 ('fornecedor', '2193', 'serv_outros', 'CAXIAS CARGAS AEREAS LTDA · correio, frete ou direitos autorais (ECAD)'),
 ('fornecedor', '1624', 'serv_outros', 'MOVATI LOG · correio, frete ou direitos autorais (ECAD)'),
 ('fornecedor', '2114', 'serv_outros', 'Movati · correio, frete ou direitos autorais (ECAD)'),
 ('fornecedor', '1550', 'serv_outros', 'ECOLAR/PORTE ENGENHARIA · observação dos títulos: secador de mãos do vestiário, cobrança mensal'),
 ('fornecedor', '2146', 'serv_outros', 'C. R. CACAMBAS · observação dos títulos: caçamba'),
 ('fornecedor', '1435', 'mat_limpeza', 'RCB - PRATA MAT. P LIMPEZA ESPEC. USO DO · ramo do fornecedor'),
 ('fornecedor', '1158', 'mat_limpeza', 'RESTOCLEAN DO BRASIL · ramo do fornecedor'),
 ('fornecedor', '1807', 'mat_limpeza', 'SISTERA HIGIENE PROFISSIONAL LTDA · ramo do fornecedor'),
 ('fornecedor', '1536', 'mat_uniformes', 'AMADEU UNIFORMES · ramo do fornecedor'),
 ('fornecedor', '2140', 'mat_uniformes', 'VILLE EQUIPAMENTOS LTDA · observação dos títulos: manga e mangote de cozinha'),
 ('fornecedor', '1540', 'mat_escritorio', 'KALUNGA SA · ramo do fornecedor'),
 ('fornecedor', '1542', 'mat_escritorio', 'Acm Carimbos · ramo do fornecedor'),
 ('fornecedor', '1748', 'mat_escritorio', 'COMERCIAL OFFICE PLAST · ramo do fornecedor'),
 ('fornecedor', '1432', 'mat_escritorio', 'INFO_SYSTEM · observação dos títulos: impressão e encadernação'),
 ('fornecedor', '1729', 'mat_escritorio', 'VINICIUS JOSE · observação dos títulos: protetor de crachá'),
 ('fornecedor', '1234', 'mat_outros', 'STAR DISPLAYS · ramo do fornecedor'),
 ('fornecedor', '1220', 'mat_outros', 'INSIGHT DISPLAYS LTDA · ramo do fornecedor'),
 ('fornecedor', '1222', 'mat_outros', 'ISALOG CARRINHOS RODAS E RODIZIOS · ramo do fornecedor'),
 ('fornecedor', '1147', 'mat_outros', 'TECNICRYL INDUSTRIA E COMERCIO LTDA · ramo do fornecedor'),
 ('fornecedor', '1617', 'mat_outros', 'GCRIL - ARTESANATOS EM ACRILICO · ramo do fornecedor'),
 ('fornecedor', '1746', 'mat_outros', 'ESCOVA DE ACO P/ CHURRASQUEIRA · ramo do fornecedor'),
 ('fornecedor', '1761', 'mat_outros', 'ARTUZI FLOWERS MARKET · ramo do fornecedor'),
 ('fornecedor', '1977', 'mat_outros', 'HAPPY FESTA DOCERIA LTDA · ramo do fornecedor'),
 ('fornecedor', '2112', 'mat_outros', 'BRIX · ramo do fornecedor'),
 ('fornecedor', '2115', 'mat_outros', 'PLURAL COMERCIO DE TAPETES E ALCOCHOADOS · ramo do fornecedor'),
 ('fornecedor', '2136', 'mat_outros', 'CIA DO VASO - FABRICACAO E COMERCIO LTDA · ramo do fornecedor'),
 ('fornecedor', '1773', 'mat_outros', 'PALLET · observação dos títulos: caixas e cestos plásticos, pallet'),
 ('fornecedor', '2186', 'mat_outros', 'MUNDO TRANSPARENTE · observação dos títulos: porta-cardápio em acrílico'),
 ('fornecedor', '1553', 'mat_outros', 'C2 WOODWORK · observação dos títulos: tábuas e placas'),
 ('fornecedor', '1078', 'mat_outros', 'SPECIAL GASES DO BRASIL LTDA · observação dos títulos: aluguel de cilindros'),
 ('fornecedor', '1533', 'mat_outros', 'MERCADO LIVRE · observação dos títulos: compras variadas, na maioria utensílios; inclui alguns micro-ondas e balanças'),
 ('fornecedor', '1789', 'manutencao', 'FIXOBRA&COOLOR (ALEX MANUTENCAO) · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '1895', 'manutencao', 'M. R. VALERIO ZAMBON · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '1317', 'manutencao', 'M.R. VALERIO · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '1393', 'manutencao', 'EXAUSTORES SOFIA CAMPINAS LTDA · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '1439', 'manutencao', 'RESFRIAR REFRIGERACAO · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '1484', 'manutencao', 'AGILTEC · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '1423', 'manutencao', 'FRIOCHOPP REFRIGERACAO · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '2003', 'manutencao', 'GELOMAQ CAMPINAS · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '2062', 'manutencao', 'ANDRADE MANUTENCAO · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '1193', 'manutencao', 'CHOPSTICKS COMERCIO DE PRODUTOS ELETRONI · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '1192', 'manutencao', 'CENTRAL INTELIGENTE · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '1592', 'manutencao', 'JARDINAGEM · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '2085', 'manutencao', 'JARDINAGEM · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '1046', 'manutencao', 'NET LIGHT · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '1440', 'manutencao', 'JULIO CESAR FERREIRA DE ANDRADE 25054421 · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '1691', 'manutencao', 'REIS DAS SOLDAS LTDA · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '1603', 'manutencao', 'MARCOS ANTONIO LAZARIN · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '1343', 'manutencao', 'CD BAZALI/CF DE OLIVEIRA · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '1299', 'manutencao', 'REFRIGERACAO PAULO LTDA · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '1694', 'manutencao', 'RRB MANUTENCAO INDUSTRIAL LTDA · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '2000', 'manutencao', 'LUIZ ANDRADE ( ASSISTENCIA TECNICA ) · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '2010', 'manutencao', 'A L SILVA SERRALHERIA · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '1508', 'manutencao', 'A. ALVORADA DESENTUPIDORA · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '2046', 'manutencao', 'ELITE ASSISTENCIA TECNICA · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '1816', 'manutencao', 'MG MANUTENCAO PARA COZINHA INDUSTRIAL LT · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '1817', 'manutencao', 'Z.M MANUTENCAO · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '2004', 'manutencao', 'REFRICLIMA · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '1833', 'manutencao', 'Igloo Refrigeracao · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '1449', 'manutencao', 'ALEF RODRIGO OLIVEIRA · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '1700', 'manutencao', 'ALLIANCE · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '1639', 'manutencao', 'DISMOTOR COMERCIO DE MOTORES ELETRICOS L · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '1875', 'manutencao', 'SM SOLUCOES · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '1709', 'manutencao', 'INDA FIRE · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '1812', 'manutencao', 'V8 - REFORMAS DA CONSTRUCAO E COMERCIO L · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '2147', 'manutencao', '31.369.262 AILTON PEREIRA LUZ · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '1044', 'manutencao', 'DUFRIO · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '1768', 'manutencao', 'CASTELO BOMBAS · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '2109', 'manutencao', 'DONIZETE REGINALDO DE OLIVEIRA 178797948 · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '2079', 'manutencao', '68.150.767 JORGE LUIZ RODRIGUES · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '2102', 'manutencao', 'AN DESENTUPIDORA · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '2192', 'manutencao', 'Nikita Reformas e Desentupidora · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '1437', 'manutencao', 'JOSIMAR DE GOES ALVES 22241148857 · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '1845', 'manutencao', 'CAMP MAQ · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '2151', 'manutencao', '60.449.216 ROSELI RUBIO ECKERMANN · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '2118', 'manutencao', 'MANUTENCAO CARRINHO DE SORVETE · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '1904', 'manutencao', 'ACL ANDAIMES · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '1213', 'manutencao', 'CASI MOTORES · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '2077', 'manutencao', '66.221.860 GUSTAVO HENRIQUE SANTOS DA SI · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '2071', 'manutencao', 'DIROL COMERCIAL LTDA · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '1999', 'manutencao', 'ALEX SOARES DA SILVA · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '1300', 'manutencao', 'TREVO EXTINTORES · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '1853', 'manutencao', 'JOSIANE MACHADO LEITE DE FREITAS · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '2167', 'manutencao', '66.916.837 JEFFERSON MACHADO DE SOUSA · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '1876', 'manutencao', 'ASM CARVALHO SERVICOS EIRELI · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '2164', 'manutencao', 'ANDRE OLIVEIRA MARTINS · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '1755', 'manutencao', 'SAMPA SERV · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '2051', 'manutencao', 'CAMPINAS PLAY · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '2126', 'manutencao', 'CAMPINAS PLAY · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '1690', 'manutencao', 'REIZINHO VEICULOS E EQUIPAMENTOS LTDA · manutenção, refrigeração, exaustão, reparo ou reforma'),
 ('fornecedor', '1447', 'manutencao', 'BALCAMP BALANCAS LTDA · observação dos títulos: conserto de balança'),
 ('fornecedor', '1579', 'manutencao', 'HOSYANDER PEREIRA · observação dos títulos: conserto de balança'),
 ('fornecedor', '1584', 'manutencao', 'VANIA OLIVEIRA SOARES · observação dos títulos: câmeras de segurança'),
 ('fornecedor', '2018', 'manutencao', 'ROBERTO MASSAMI · observação dos títulos: glicol da refrigeração'),
 ('fornecedor', '1322', 'manutencao', '56.888.004 THAIS IZABEL CAETANO · observação dos títulos: reparos'),
 ('fornecedor', '1619', 'manutencao', 'JCA BRASIL EMPREITEIRA, COMERCIO E SERV · observação dos títulos: duto'),
 ('fornecedor', '1030', 'manutencao', 'A.F.LOPES DE OLIVEIRA REPRESENTACOES · observação dos títulos: recarga de cilindro e solenoide'),
 ('fornecedor', '1060', 'manutencao', 'MACOM LTDA · observação dos títulos: peças para fritadeira; há também uma mesa inox de R$ 3.031,08'),
 ('fornecedor', '1179', 'manutencao', 'CAMAL CAMPINAS ALUMINIO LTDA · observação dos títulos: cantoneira antiderrapante'),
 ('fornecedor', '1241', 'manutencao', 'SCHEER CHURRASQUEIRAS E ACESSORIOS LTDA · observação dos títulos: esticador de corrente da churrasqueira'),
 ('fornecedor', '1604', 'manutencao', 'ESSENCIA MARMORARIA · observação dos títulos: pedras de degrau'),
 ('fornecedor', '2057', 'manutencao', '21.152.904 LAERCIO DONIZETTI HENRIQUE · observação dos títulos: manutenção de liquidificadores'),
 ('fornecedor', '2137', 'manutencao', '63.484.970 ROMULO NOLETTO · observação dos títulos: troca de vidro e manutenção de portas'),
 ('fornecedor', '1856', 'taxas', 'PREFEITURA MUNICIPAL INDAIATUBA · prefeitura ou guia'),
 ('fornecedor', '2050', 'taxas', 'MUNICIPIO DE PIRACICABA · prefeitura ou guia'),
 ('fornecedor', '1888', 'taxas', 'PREFEITURA DE GUARULHOS · prefeitura ou guia'),
 ('fornecedor', '2068', 'taxas', 'ADRIANO CIPRIANO · observação dos títulos: regularização de alvará'),
 ('fornecedor', '2165', 'taxas', 'Safety FG Consultoria e Instalacoes · observação dos títulos: taxa de responsabilidade técnica (ART)'),
 ('fornecedor', '1379', 'mkt_campanhas', 'C 4 PUBLICIDADE · agência, vídeo, mídia, evento ou decoração'),
 ('fornecedor', '1830', 'mkt_campanhas', '1506 Films · agência, vídeo, mídia, evento ou decoração'),
 ('fornecedor', '1580', 'mkt_campanhas', 'MARKENTING · agência, vídeo, mídia, evento ou decoração'),
 ('fornecedor', '1489', 'mkt_campanhas', 'DCA UNIMIDIA · agência, vídeo, mídia, evento ou decoração'),
 ('fornecedor', '1653', 'mkt_campanhas', 'EVENTO · agência, vídeo, mídia, evento ou decoração'),
 ('fornecedor', '1703', 'mkt_campanhas', 'LOCACAO ARVORE DE NATAL · agência, vídeo, mídia, evento ou decoração'),
 ('fornecedor', '1315', 'mkt_grafica', 'MAM GRAFICA · gráfica, comunicação visual ou brinde'),
 ('fornecedor', '1938', 'mkt_grafica', 'M A M GRAFICA · gráfica, comunicação visual ou brinde'),
 ('fornecedor', '1240', 'mkt_grafica', 'F4 COMUNICACAO VISUAL LTDA · gráfica, comunicação visual ou brinde'),
 ('fornecedor', '1571', 'mkt_grafica', 'HEFEITO COMUNICACAO VISUAL · gráfica, comunicação visual ou brinde'),
 ('fornecedor', '1070', 'mkt_grafica', 'ACM IDENTIFICACAO VISUAL LTDA · gráfica, comunicação visual ou brinde'),
 ('fornecedor', '2159', 'mkt_grafica', 'COLOR HANDS BRINDES · gráfica, comunicação visual ou brinde'),
 ('fornecedor', '1324', 'mkt_grafica', 'CYBERDOC · observação dos títulos: cardápio, placa mural e etiquetas de preço'),
 ('fornecedor', '2044', 'mkt_grafica', 'BOX · observação dos títulos: caixas, sacochilas e squeezes personalizados'),
 ('fornecedor', '2134', 'mkt_grafica', 'INSIDE · observação dos títulos: letreiro'),
 ('fornecedor', '1131', 'mkt_grafica', 'RODNEY MURRER PIRES · observação dos títulos: caixas personalizadas de fim de ano'),
 ('fornecedor', '2108', 'mkt_grafica', 'CATARINA LEITE BICUDO · observação dos títulos: placa dupla face'),
 ('fornecedor', '1554', 'fin_outras', 'EPOSSIBLE INOVACAO LTDA (PAGCERTO) · adquirente ou tarifa bancária'),
 ('fornecedor', '1494', 'fin_outras', 'GETCARD · adquirente ou tarifa bancária'),
 ('fornecedor', '2011', 'fin_outras', 'PAGAR.ME PAGAMENTOS · adquirente ou tarifa bancária'),
 ('fornecedor', '1826', 'fin_outras', 'TARIFAS BANCARIAS · adquirente ou tarifa bancária'),
 ('fornecedor', '1463', 'folha_salarios', 'FOLHA DE PAGAMENTO · o próprio fornecedor cadastrado no Everest é a conta'),
 ('fornecedor', '1363', 'folha_salarios', 'DIAS TRABALHADOS · o próprio fornecedor cadastrado no Everest é a conta'),
 ('fornecedor', '1481', 'folha_salarios', 'PENSAO ALIMENTICIA · o próprio fornecedor cadastrado no Everest é a conta'),
 ('fornecedor', '1358', 'folha_encargos', 'INSS · o próprio fornecedor cadastrado no Everest é a conta'),
 ('fornecedor', '1356', 'folha_encargos', 'FGTS MENSAL · o próprio fornecedor cadastrado no Everest é a conta'),
 ('fornecedor', '2103', 'folha_encargos', 'FGTS · o próprio fornecedor cadastrado no Everest é a conta'),
 ('fornecedor', '1354', 'folha_rescisoes', 'RESCISAO · o próprio fornecedor cadastrado no Everest é a conta'),
 ('fornecedor', '1353', 'folha_rescisoes', 'FERIAS · o próprio fornecedor cadastrado no Everest é a conta'),
 ('fornecedor', '1575', 'folha_rescisoes', 'DECIMO TERCEIRO · o próprio fornecedor cadastrado no Everest é a conta'),
 ('fornecedor', '1357', 'folha_rescisoes', 'FGTS RESCISAO · o próprio fornecedor cadastrado no Everest é a conta'),
 ('fornecedor', '1331', 'folha_acoes', 'ACORDO TRABALHISTA · o próprio fornecedor cadastrado no Everest é a conta'),
 ('fornecedor', '1916', 'folha_acoes', 'ACORDO PROCESSO · o próprio fornecedor cadastrado no Everest é a conta'),
 ('fornecedor', '1332', 'folha_acoes', 'GUIA RECURSAL · observação dos títulos: depósito recursal e guias de processo trabalhista'),
 ('fornecedor', '1687', 'folha_acoes', 'GUIA PROCESSO · observação dos títulos: depósito recursal e guias de processo trabalhista'),
 ('fornecedor', '1460', 'folha_beneficios', 'VALE TRANSPORTE · vale, saúde, odontologia, transporte ou alojamento'),
 ('fornecedor', '1461', 'folha_beneficios', 'VALE ALIMENTACAO · vale, saúde, odontologia, transporte ou alojamento'),
 ('fornecedor', '1245', 'folha_beneficios', 'ALELO · vale, saúde, odontologia, transporte ou alojamento'),
 ('fornecedor', '1515', 'folha_beneficios', 'ODONTOPREV · vale, saúde, odontologia, transporte ou alojamento'),
 ('fornecedor', '1500', 'folha_beneficios', 'INSTITUTO DE ASSISTENCIA/SINDICATO · vale, saúde, odontologia, transporte ou alojamento'),
 ('fornecedor', '1326', 'folha_beneficios', 'MEDNEXT · vale, saúde, odontologia, transporte ou alojamento'),
 ('fornecedor', '1935', 'folha_beneficios', 'Saude da Gente · vale, saúde, odontologia, transporte ou alojamento'),
 ('fornecedor', '1675', 'folha_beneficios', 'ALUGUEL ALOJAMENTO · vale, saúde, odontologia, transporte ou alojamento'),
 ('fornecedor', '2153', 'folha_beneficios', 'SPTRANS · vale, saúde, odontologia, transporte ou alojamento'),
 ('fornecedor', '2154', 'folha_beneficios', 'TRANSURB · vale, saúde, odontologia, transporte ou alojamento'),
 ('fornecedor', '2156', 'folha_beneficios', 'RAPIDO SUMARE · vale, saúde, odontologia, transporte ou alojamento'),
 ('fornecedor', '2152', 'folha_beneficios', 'SOU - SISTEMA DE ONIBUS URBANO · vale, saúde, odontologia, transporte ou alojamento'),
 ('fornecedor', '2155', 'folha_beneficios', 'SOU - SISTEMA DE ONIBUS URBANO · vale, saúde, odontologia, transporte ou alojamento'),
 ('fornecedor', '1919', 'folha_beneficios', 'BENEFICIO SOCIAL FAMILIAR · vale, saúde, odontologia, transporte ou alojamento'),
 ('fornecedor', '1355', 'folha_beneficios', 'VALE · vale, saúde, odontologia, transporte ou alojamento'),
 ('fornecedor', '2024', 'folha_beneficios', 'VALE FUNCIONARIO · vale, saúde, odontologia, transporte ou alojamento'),
 ('fornecedor', '1927', 'folha_beneficios', 'HERMES & SALAMON SERVICOS · observação dos títulos: cesta social'),
 ('fornecedor', '1380', 'folha_sindicatos', 'SINDICATO · o próprio fornecedor cadastrado no Everest é a conta'),
 ('fornecedor', '1926', 'folha_sindicatos', 'SINDICATO DE RESTAURANTES · o próprio fornecedor cadastrado no Everest é a conta'),
 ('fornecedor', '1910', 'folha_sindicatos', 'SINDICATO DOS TRABALHADORES · o próprio fornecedor cadastrado no Everest é a conta'),
 ('fornecedor', '2012', 'folha_sindicatos', 'SINDICATO HOTEIS · o próprio fornecedor cadastrado no Everest é a conta'),
 ('fornecedor', '1918', 'folha_sindicatos', 'SINDICATO DOS TRABALHADORES · o próprio fornecedor cadastrado no Everest é a conta'),
 ('fornecedor', '1920', 'folha_sindicatos', 'SINDICATO DOS EMPREGADOS · o próprio fornecedor cadastrado no Everest é a conta'),
 ('fornecedor', '1921', 'folha_sindicatos', 'SINDICATO DOS TRABALHADORES · o próprio fornecedor cadastrado no Everest é a conta'),
 ('fornecedor', '1922', 'folha_sindicatos', 'SINDICATO DOS EMPREGADOS · o próprio fornecedor cadastrado no Everest é a conta'),
 ('fornecedor', '1511', 'folha_sindicatos', 'SINDICATO DE HOTEIS, RESTAURANTES, BARES · o próprio fornecedor cadastrado no Everest é a conta'),
 ('fornecedor', '1989', 'folha_avulsos', 'Closeer · mão de obra avulsa ou recrutamento'),
 ('fornecedor', '1352', 'folha_avulsos', 'EXTRA · mão de obra avulsa ou recrutamento'),
 ('fornecedor', '2054', 'folha_avulsos', 'GUPY TECNOLOGIA EM RECRUTAMENTO · mão de obra avulsa ou recrutamento'),
 ('fornecedor', '999', 'grupo_empresas', 'J JOST ADM · empresa do grupo: falta o cliente dizer se é royalty, propaganda ou administração'),
 ('fornecedor', '1995', 'grupo_empresas', '1997 ADM · empresa do grupo: falta o cliente dizer se é royalty, propaganda ou administração'),
 ('fornecedor', '2066', 'grupo_empresas', 'FINANCEIRO MTO-JJ-1997 · empresa do grupo: falta o cliente dizer se é royalty, propaganda ou administração'),
 ('fornecedor', '2138', 'grupo_empresas', '95 TH PUBLICIDADE · empresa do grupo: falta o cliente dizer se é royalty, propaganda ou administração'),
 ('fornecedor', '2090', 'grupo_empresas', 'EVE CONSULTORIA · empresa do grupo: falta o cliente dizer se é royalty, propaganda ou administração'),
 ('fornecedor', '1403', 'pessoas_fisicas', 'ALDO FERREIRA · pagamento mensal a pessoa física: falta o cliente dizer se é salário, pró-labore ou distribuição de lucro'),
 ('fornecedor', '1404', 'pessoas_fisicas', 'WANDERLEY BARBOSA · pagamento mensal a pessoa física: falta o cliente dizer se é salário, pró-labore ou distribuição de lucro'),
 ('fornecedor', '1401', 'pessoas_fisicas', 'ALISSON HEIDER CHAVES · pagamento mensal a pessoa física: falta o cliente dizer se é salário, pró-labore ou distribuição de lucro'),
 ('fornecedor', '1405', 'pessoas_fisicas', 'DARLEI CONCATTO · pagamento mensal a pessoa física: falta o cliente dizer se é salário, pró-labore ou distribuição de lucro'),
 ('fornecedor', '1402', 'pessoas_fisicas', 'ALESSE AGUIAR · pagamento mensal a pessoa física: falta o cliente dizer se é salário, pró-labore ou distribuição de lucro'),
 ('fornecedor', '1406', 'pessoas_fisicas', 'ROBERTO MALLMAN · pagamento mensal a pessoa física: falta o cliente dizer se é salário, pró-labore ou distribuição de lucro'),
 ('fornecedor', '1945', 'pessoas_fisicas', 'JOSE MAURO MORAIS · pagamento mensal a pessoa física: falta o cliente dizer se é salário, pró-labore ou distribuição de lucro'),
 ('fornecedor', '1944', 'pessoas_fisicas', 'SANDRO LUCIO TEIXEIRA · pagamento mensal a pessoa física: falta o cliente dizer se é salário, pró-labore ou distribuição de lucro'),
 ('fornecedor', '1731', 'pessoas_fisicas', 'TALIVAN ISRAEL · pagamento mensal a pessoa física: falta o cliente dizer se é salário, pró-labore ou distribuição de lucro'),
 ('fornecedor', '1664', 'pessoas_fisicas', 'JOELSO BUENO · pagamento mensal a pessoa física: falta o cliente dizer se é salário, pró-labore ou distribuição de lucro'),
 ('fornecedor', '1661', 'pessoas_fisicas', 'GERRE · pagamento mensal a pessoa física: falta o cliente dizer se é salário, pró-labore ou distribuição de lucro'),
 ('fornecedor', '1665', 'pessoas_fisicas', 'MIQUEIAS BRANDAO · pagamento mensal a pessoa física: falta o cliente dizer se é salário, pró-labore ou distribuição de lucro'),
 ('fornecedor', '1663', 'pessoas_fisicas', 'FRANCISCO CHAGAS · pagamento mensal a pessoa física: falta o cliente dizer se é salário, pró-labore ou distribuição de lucro'),
 ('fornecedor', '1667', 'pessoas_fisicas', 'EDINEI GRANDO · pagamento mensal a pessoa física: falta o cliente dizer se é salário, pró-labore ou distribuição de lucro'),
 ('fornecedor', '1662', 'pessoas_fisicas', 'EDIMA TEXEIRA CHAVES · pagamento mensal a pessoa física: falta o cliente dizer se é salário, pró-labore ou distribuição de lucro'),
 ('fornecedor', '1774', 'pessoas_fisicas', 'VICTOR DIOGO WAGNER · pagamento mensal a pessoa física: falta o cliente dizer se é salário, pró-labore ou distribuição de lucro'),
 ('fornecedor', '2157', 'pessoas_fisicas', 'ROBERTO ALMEIDA CUNHA · pagamento mensal a pessoa física: falta o cliente dizer se é salário, pró-labore ou distribuição de lucro'),
 ('fornecedor', '1400', 'pessoas_fisicas', 'NAILSON AMARAL DE SOUSA · pagamento mensal a pessoa física: falta o cliente dizer se é salário, pró-labore ou distribuição de lucro'),
 ('fornecedor', '1407', 'pessoas_fisicas', 'LUCIANO AMARAL DE SOUSA · pagamento mensal a pessoa física: falta o cliente dizer se é salário, pró-labore ou distribuição de lucro'),
 ('fornecedor', '1474', 'pessoas_fisicas', 'MARIA EDUARDA ISRAEL DA SILVA · pagamento mensal a pessoa física: falta o cliente dizer se é salário, pró-labore ou distribuição de lucro'),
 ('fornecedor', '1866', 'pessoas_fisicas', 'MATHEUS · pagamento mensal a pessoa física: falta o cliente dizer se é salário, pró-labore ou distribuição de lucro'),
 ('fornecedor', '1399', 'pessoas_fisicas', 'CAIO VINICIUS LAGE · pagamento mensal a pessoa física: falta o cliente dizer se é salário, pró-labore ou distribuição de lucro'),
 ('fornecedor', '1541', 'pessoas_fisicas', 'JOAO PAULO OLIVEIRA LIMA · pagamento mensal a pessoa física: falta o cliente dizer se é salário, pró-labore ou distribuição de lucro'),
 ('fornecedor', '2123', 'pessoas_fisicas', 'JOAO PAULO DE LIMA RIBERA DE OLIVEIRA · pagamento mensal a pessoa física: falta o cliente dizer se é salário, pró-labore ou distribuição de lucro'),
 ('fornecedor', '1376', 'pessoas_fisicas', 'ALVONI · pagamento mensal a pessoa física: falta o cliente dizer se é salário, pró-labore ou distribuição de lucro'),
 ('fornecedor', '1527', 'class_cartao', 'GASTOS CARTAO DE CREDITO · gastos do cartão corporativo, sem abertura'),
 ('fornecedor', '2028', 'class_veiculos', 'PAULINHO COMERCIO DE VEICULOS · veículo, combustível ou transporte: falta definir a linha'),
 ('fornecedor', '1493', 'class_veiculos', 'COMBUSTIVEL · veículo, combustível ou transporte: falta definir a linha'),
 ('fornecedor', '2032', 'class_veiculos', 'POSTO WASHINGTON · veículo, combustível ou transporte: falta definir a linha'),
 ('fornecedor', '2017', 'class_veiculos', 'UBER · veículo, combustível ou transporte: falta definir a linha'),
 ('fornecedor', '1546', 'equipamentos', 'TALHERES CHINA · compra de equipamento ou utensílio durável'),
 ('fornecedor', '2045', 'equipamentos', 'COZIL EQUIPAMENTOS INDUSTRIAIS LTDA · compra de equipamento ou utensílio durável'),
 ('fornecedor', '1658', 'equipamentos', 'PRATICA PRODUTOS · compra de equipamento ou utensílio durável'),
 ('fornecedor', '1532', 'equipamentos', 'DAIMON SYSTEMS · observação dos títulos: máquina seladora parcelada; há também um serviço de R$ 250,00'),
 ('fornecedor', '2059', 'equipamentos', 'MAGAZINE LUIZA · observação dos títulos: panelas de pressão elétricas e computador'),
 ('fornecedor', '2143', 'equipamentos', 'AA FRIGELAR SA · observação dos títulos: ar-condicionado e freezer'),
 ('fornecedor', '1265', 'equipamentos', 'AA FRIGELAR SA · observação dos títulos: ar-condicionado e freezer'),
 ('fornecedor', '2141', 'equipamentos', 'DELTA SERBRAFE · observação dos títulos: armário e roupeiro'),
 ('fornecedor', '1752', 'equipamentos', 'ALPHA GONDOLAS · observação dos títulos: armário e roupeiro'),
 -- itens de nota com regra própria (os demais seguem a família)
 ('item', '5000000', 'cmv_alimentos', 'ACUCAR SACHE'),
 ('item', '5000001', 'cmv_alimentos', 'ADOCANTE SACHE'),
 ('item', '5000002', 'mat_limpeza', 'ALCOOL'),
 ('item', '5000003', 'mat_limpeza', 'ALCOOL EM GEL'),
 ('item', '5000004', 'mat_uniformes', 'AVENTAL TRANSPARENTE'),
 ('item', '5000007', 'descartaveis', 'BARQUETE 20X6X5'),
 ('item', '5000009', 'mat_escritorio', 'BOBINA 57X40 TERMICA'),
 ('item', '5000010', 'mat_escritorio', 'BOBINA TERMICA 80X40'),
 ('item', '5000011', 'mat_outros', 'BOBINA PICOTADA 20X30'),
 ('item', '5000012', 'mat_outros', 'BOBINA PICOTADA 30X40'),
 ('item', '5000013', 'mat_outros', 'BOBINA PICOTADA 40X60'),
 ('item', '5000016', 'descartaveis', 'CANUDO BIO'),
 ('item', '5000017', 'mat_carvao', 'CARVAO'),
 ('item', '5000018', 'cmv_alimentos', 'CATCHUP SACHE'),
 ('item', '5000019', 'descartaveis', 'CLIPS P/HASHI'),
 ('item', '5000020', 'mat_limpeza', 'CLORO 5LT'),
 ('item', '5000021', 'mat_limpeza', 'CLORO SALADA'),
 ('item', '5000023', 'descartaveis', 'COLHER DESCARTAVEL'),
 ('item', '5000024', 'descartaveis', 'COPO DESCART.200 ML'),
 ('item', '5000025', 'descartaveis', 'COPO DESCART.50 ML'),
 ('item', '5000027', 'descartaveis', 'COPO DESCART.330 ML'),
 ('item', '5000028', 'descartaveis', 'COPO DESCART.550 ML'),
 ('item', '5000029', 'mat_limpeza', 'DESINFETANTE'),
 ('item', '5000030', 'mat_limpeza', 'DETERGENTE 5 LT'),
 ('item', '5000031', 'mat_limpeza', 'DETERGENTE MAQ.'),
 ('item', '5000032', 'mat_limpeza', 'DETERGENTE YPE'),
 ('item', '5000033', 'descartaveis', 'EMBALAGEM  ISOPOR'),
 ('item', '5000036', 'mat_limpeza', 'ESCOVA'),
 ('item', '5000037', 'mat_limpeza', 'ESPONJA'),
 ('item', '5000038', 'descartaveis', 'ETIQUETA PUDIM'),
 ('item', '5000039', 'mat_escritorio', 'ETIQUETA TERMICA'),
 ('item', '5000040', 'mat_limpeza', 'FIBRACO LIMPEZA'),
 ('item', '5000041', 'descartaveis', 'FILME PVC'),
 ('item', '5000042', 'mat_outros', 'FIO DENTAL'),
 ('item', '5000043', 'mat_escritorio', 'FITA'),
 ('item', '5000044', 'descartaveis', 'FORMA P/PUDIM DESCAR'),
 ('item', '5000047', 'mat_outros', 'GAS DE BEBIDA'),
 ('item', '5000049', 'mat_outros', 'GELO'),
 ('item', '5000050', 'descartaveis', 'GUARDANAPO FOLHA DUPLA CH -RELEVO'),
 ('item', '5000051', 'descartaveis', 'HASHI'),
 ('item', '5000054', 'mat_limpeza', 'DESINCRUSTANTE'),
 ('item', '5000057', 'mat_uniformes', 'MASCARA DESCARTAVEL'),
 ('item', '5000058', 'cmv_alimentos', 'MOLHO SACHE'),
 ('item', '5000059', 'mat_uniformes', 'OCULOS PROTECAO'),
 ('item', '5000060', 'mat_limpeza', 'PA DE LIXO'),
 ('item', '5000062', 'descartaveis', 'PALITO SACHE'),
 ('item', '5000063', 'mat_limpeza', 'PANO LIMPEZA'),
 ('item', '5000064', 'mat_limpeza', 'PANO PERFEX MULTIUSO AZUL'),
 ('item', '5000065', 'descartaveis', 'PAPEL ALUMINIO'),
 ('item', '5000066', 'mat_limpeza', 'PAPEL HIGIENICO'),
 ('item', '5000067', 'mat_limpeza', 'TOALHA INTERFOLHADA - EX'),
 ('item', '5000068', 'mat_limpeza', 'PAPEL TOALHA BOBINA'),
 ('item', '5000073', 'descartaveis', 'PRATO DESCARTAVEIS'),
 ('item', '5000074', 'mat_limpeza', 'PULVERIZADOR'),
 ('item', '5000075', 'mat_uniformes', 'TOUCA PRETA - REDINHA CABELO'),
 ('item', '5000076', 'mat_limpeza', 'REFIL BORRACHA RODO'),
 ('item', '5000077', 'mat_limpeza', 'RODO ALUMINIO'),
 ('item', '5000079', 'mat_limpeza', 'SABAO EM PO 1KG'),
 ('item', '5000080', 'mat_limpeza', 'SABONETE LIQUIDO'),
 ('item', '5000081', 'mat_limpeza', 'SACO ALVEJADO'),
 ('item', '5000083', 'mat_outros', 'SACO P/ AMOSTRA'),
 ('item', '5000084', 'mat_limpeza', 'SACO LIXO 40L'),
 ('item', '5000085', 'descartaveis', 'SACO P/TALHER - CH'),
 ('item', '5000086', 'descartaveis', 'SACOLA'),
 ('item', '5000087', 'cmv_alimentos', 'SAL SACHE'),
 ('item', '5000088', 'mat_limpeza', 'SECANTE (JET DRY BB)'),
 ('item', '5000090', 'cmv_alimentos', 'SHOYU SACHE'),
 ('item', '5000092', 'descartaveis', 'TAMPA TERMICA'),
 ('item', '5000095', 'mat_limpeza', 'TOALHA EM ROLO'),
 ('item', '5000096', 'mat_limpeza', 'TOALHA INTERFOLHADA SIMPLES - CH'),
 ('item', '5000097', 'mat_uniformes', 'TOUCA BRANCA DESCARTAVEL (PCT C/100)'),
 ('item', '5000098', 'mat_limpeza', 'VASSOURA'),
 ('item', '5000101', 'mat_escritorio', 'MATERIAL DE ESCRITORIO GENERICO'),
 ('item', '5000102', 'cmv_alimentos', 'MOLHO TARE SACHE'),
 ('item', '5000103', 'folha_beneficios', 'SECOS FUNCIONARIOS'),
 ('item', '5000104', 'mat_outros', 'ANTISSEPTICO BUCAL'),
 ('item', '5000106', 'equipamentos', 'GRELHA ACO INOX'),
 ('item', '5000107', 'mat_outros', 'CILINDRO CO2'),
 ('item', '5000109', 'manutencao', 'MATERIAL DECONSERVACAO/CONSTRUCAO PREDIALGENERICO'),
 ('item', '5000110', 'manutencao', 'MATERIAL DE REFRIGERACAO GENERICO'),
 ('item', '5000111', 'manutencao', 'MANUTENCAO EQUIPAMENTOSGENERICO'),
 ('item', '5000112', 'mat_limpeza', 'AGUA SANITARIA'),
 ('item', '5000113', 'descartaveis', 'COPO DESCART.180 ML'),
 ('item', '5000114', 'mat_outros', 'FOLHA BLOCADA'),
 ('item', '5000118', 'mat_outros', 'CAPSULA GAS CHANTILLY'),
 ('item', '5000119', 'mat_uniformes', 'LUVA TERMICA'),
 ('item', '5000121', 'mat_limpeza', 'LIMPADOR MULTIUSO'),
 ('item', '5000125', 'mat_outros', 'UTENSILIOS DE SALAO GENERICO'),
 ('item', '5000127', 'mat_outros', 'FOLHAS DUOFRESH OMATUTO'),
 ('item', '5000128', 'info_suporte', 'MATERIAL DE INFORMATICA GENERICO'),
 ('item', '5000129', 'mat_limpeza', 'ALCOOL 70'),
 ('item', '5000130', 'descartaveis', 'CANUDO MEXEDOR'),
 ('item', '5000131', 'descartaveis', 'EMBALAGEM A VACUO 15X25'),
 ('item', '5000132', 'descartaveis', 'SACOLA MATUTO'),
 ('item', '5000133', 'mat_limpeza', 'DETERGENTE  MAX FOAM PLUS 5L -DECLOR'),
 ('item', '5000134', 'mat_limpeza', 'MATERIAL DE LIMPEZA GENERICO'),
 ('item', '5000135', 'descartaveis', 'LACRE MATUTO - CH'),
 ('item', '5000136', 'mat_limpeza', 'SABONETE ESPUMA'),
 ('item', '5000138', 'mat_outros', 'MOLHEIRA OVAL'),
 ('item', '5000140', 'descartaveis', 'EMBALAGEM P-26'),
 ('item', '5000142', 'mat_uniformes', 'LUVA LIMPEZA LATEX'),
 ('item', '5000143', 'descartaveis', 'CAIXA FRITAS'),
 ('item', '5000144', 'descartaveis', 'SACO IFOOD SOS'),
 ('item', '5000145', 'descartaveis', 'SACO OMATUTO DELIVERY (LANCHES)'),
 ('item', '5000146', 'mat_limpeza', 'EMULSIFICANTE'),
 ('item', '5000147', 'cmv_alimentos', 'QUEIJO PARMESAO SACHE'),
 ('item', '5000148', 'mat_limpeza', 'WIPER HEAVY-DUTY CLEANING'),
 ('item', '5000149', 'mat_limpeza', 'LIXEIRA'),
 ('item', '5000150', 'mat_limpeza', 'X-10'),
 ('item', '5000151', 'mat_limpeza', 'BLOQUEADOR DE ODORES SANITARIO'),
 ('item', '5000152', 'mat_uniformes', 'CALCADOS PROFISSIONAIS / BOTASANTIDERRAPANTES'),
 ('item', '5000153', 'mat_outros', 'REFIL PURIFICADOR DE AGUA'),
 ('item', '5000154', 'mat_outros', 'ITENS PARA DECORACAO GENERICO'),
 ('item', '5000155', 'descartaveis', 'TAMPA RETA'),
 ('item', '5000156', 'descartaveis', 'ETIQUETA BOPP 60X60 BRANCA'),
 ('item', '5000157', 'mat_escritorio', 'RIBBON'),
 ('item', '5000158', 'descartaveis', 'FUNDO DO KIT - BE86 - SCUADRA'),
 ('item', '5000159', 'descartaveis', 'TAMPA DO KIT - BE86-A - SCUADRA'),
 ('item', '5000160', 'descartaveis', 'BERCO/SUPORTE - BE293'),
 ('item', '5000161', 'manutencao', 'MATERIAL ELETRICO GENERICO'),
 ('item', '5000163', 'util_gas', 'GAS GLP'),
 ('item', '5000165', 'folha_beneficios', 'PROTEINAS FUNCIONARIOS'),
 ('item', '5000167', 'mat_uniformes', 'JAPONA TERMICA'),
 ('item', '5000168', 'mat_uniformes', 'AVENTAL DE COZINHA PRETO'),
 ('item', '5000169', 'mat_uniformes', 'MANGOTE DE GRAFATEX'),
 ('item', '5000171', 'descartaveis', 'EMBALAGEM BANDEJA PP MONTADA 350ML - FF26'),
 ('item', '5000172', 'equipamentos', 'EQUIPAMENTOS GENERICO'),
 ('item', '5000173', 'descartaveis', 'EMBALAGEM G-240 (MO-90) PRETA 800ML'),
 ('item', '5000174', 'descartaveis', 'EMBALAGEM G-206 (MO-70) PRETA 500ML'),
 ('item', '5000175', 'descartaveis', 'EMBALAGEM G-201 (CHURRASCO P/ 2)PRETA 1000ML'),
 ('item', '5000177', 'descartaveis', 'EMBALAGEM G-695 PRETA (POTE MOLHO)PRETA 30ML'),
 ('item', '5000179', 'mat_uniformes', 'LUVA PVC'),
 ('item', '5000180', 'manutencao', 'EXTINTOR'),
 ('item', '5000181', 'descartaveis', 'EMBALAGEM SELADA 140 ML SE54-SCUADRA'),
 ('item', '5000182', 'descartaveis', 'EMBALAGEM SELADA 460 ML  SE27 -SCUADRA'),
 ('item', '5000183', 'descartaveis', 'EMBALAGEM G-330 (3 DIVISORIAS) PRETA1150ML'),
 ('item', '5000184', 'descartaveis', 'GARRAFA 300ML PARA SUCO'),
 ('item', '5000186', 'mat_uniformes', 'LUVA LIMPEZA AMARELA'),
 ('item', '5000187', 'mat_uniformes', 'LUVA VINIL SEM TALCO - GRANDE'),
 ('item', '5000188', 'mat_uniformes', 'LUVA VINIL SEM TALCO - MEDIA'),
 ('item', '5000189', 'mat_limpeza', 'SACO LIXO 100LT - PRETO'),
 ('item', '5000190', 'mat_limpeza', 'SACO LIXO ROLINHO 30LT PRETO'),
 ('item', '5000191', 'descartaveis', 'CONJUNTO GARFO/FACA PRETO'),
 ('item', '5000192', 'descartaveis', 'BARQUETE 20X6X2,5'),
 ('item', '5000193', 'descartaveis', 'ETIQUETA BOPP 40X40'),
 ('item', '5000195', 'mat_uniformes', 'LUVA VINIL TALCADA - MEDIA'),
 ('item', '5000196', 'mat_uniformes', 'LUVA VINIL TALCADA - GRANDE'),
 ('item', '5000197', 'mat_limpeza', 'SACO DE LIXO 60L - PRETO'),
 ('item', '5000199', 'mat_outros', 'FILTRO PARA BEBEDOURO'),
 ('item', '5000204', 'descartaveis', 'ESPETO BAMBU GOLFE - 25CM'),
 ('item', '5000205', 'mat_limpeza', 'DISPENSER/ TOALHEIRO/ PAPEL'),
 ('item', '5000206', 'mat_uniformes', 'LUVA VINIL SEM TALCO - PEQUENA'),
 ('item', '5000209', 'mkt_grafica', 'MATERIAL GRAFICO / IMPRESSOS'),
 ('item', '5000210', 'descartaveis', 'SACO 15X20'),
 ('item', '5000211', 'equipamentos', 'PANELA DE PRESSAO ELETRICA'),
 ('item', '5000213', 'mkt_grafica', 'MATERIAL DE COMUNICACAO VISUAL'),
 ('item', '5000214', 'mat_uniformes', 'EQUIPAMENTOS DE PROTECAOINDIVIDUAL (EPI) GENERICO'),
 ('item', '5000216', 'mat_limpeza', 'SABONETEIRA C/ RESERVATORIO'),
 ('item', '5000217', 'mat_uniformes', 'LUVA NITRILICA PRETA'),
 ('item', '5000219', 'descartaveis', 'BOBINA P/ CHURRASCO / CELOFANE - 60CM X 300 M'),
 ('item', '5000220', 'mat_limpeza', 'RODO PARA PIA'),
 ('item', '5000222', 'descartaveis', 'MARMITA ISOPOR 3 E 4 DIV HF'),
 ('item', '5000223', 'descartaveis', 'MARMITA ISOPOR 4 DIV - HF100/4'),
 ('item', '5000224', 'mat_outros', 'BARBANTE'),
 ('item', '5000225', 'descartaveis', 'SACO PLASTICO PE 35X80X0,15'),
 ('item', '5000227', 'descartaveis', 'EMBALAGEM C/ TRAVA FAST LOCK 300 MLARTE FRASE - RT12 - SCUADRA'),
 ('item', '5000228', 'descartaveis', 'EMBALAGEM C/ TRAVA FAST LOCK 300 MLARTE LOGO - RT12 - SCUADRA'),
 ('item', '5000229', 'descartaveis', 'EMBALAGEM SELADA 1400 ML - SE50 -SCUADRA'),
 ('item', '5000233', 'descartaveis', 'FRASCO PUMP 500ML'),
 ('item', '5000234', 'mat_outros', 'BANDEJA PLASTICA P/ SERVIR'),
 ('item', '5000237', 'descartaveis', 'EMBALAGEM PP K-051 PRETA EASY OPENAF'),
 ('item', '5000238', 'descartaveis', 'EMBALAGEM PP K-067 PRETA EASY OPENAF'),
 ('item', '5000240', 'descartaveis', 'EMBALAGEM PP P-13 NAT EASY OPEN AF'),
 ('item', '5000242', 'mat_limpeza', 'LIMPA INOX'),
 ('item', '5000243', 'manutencao', 'OBRAS'),
 ('item', '5000247', 'descartaveis', 'POTE QUADRADO C/ TAMPA 220ML'),
 ('item', '5000250', 'equipamentos', 'MOVEIS GENERICO'),
 ('item', '5000256', 'mat_uniformes', 'UNIFORMES SALAO GENERICO'),
 ('item', '5000257', 'mat_uniformes', 'UNIFORMES COZINHA GENERICO'),
 ('item', '5000259', 'manutencao', 'MATERIAL EXAUSTAO GENERICO'),
 ('item', '5000260', 'descartaveis', 'TP SELO EASY OPEN AF P-13/MINI PUDIM500UN'),
 ('item', '5000264', 'mat_outros', 'FACA'),
 ('item', '5000265', 'mat_outros', 'GARFO'),
 ('item', '5000266', 'mat_outros', 'COLHER'),
 ('item', '5000267', 'mat_outros', 'PRATO OVAL'),
 ('item', '5000276', 'mat_limpeza', 'BORRIFADOR LARANJA'),
 ('item', '5000277', 'descartaveis', 'TAMPA DOMO'),
 ('item', '5000281', 'mat_outros', 'MOEDOR DE GERGELIM'),
 ('item', '5000284', 'mat_outros', 'FLORES E TEMPEROS EM VASOS PARADECORACAO'),
 ('item', '5000287', 'manutencao', 'MATERIAL PARA SISTEMAS CONTRAINCENDIO GENERICO'),
 ('item', '5000295', 'mat_limpeza', 'BALDE OVAL 14 LTS'),
 ('item', '5000296', 'mat_outros', 'COLHER DE SOBREMESA'),
 ('item', '5000306', 'mat_limpeza', 'PLIX DESINF. MARINE BB 5L'),
 ('item', '5000312', 'mat_limpeza', 'SACO DE LIXO 60L - VERMELHO'),
 ('item', '5000313', 'mat_limpeza', 'SACO DE LIXO 60L - MARROM'),
 ('item', '5000314', 'mat_limpeza', 'SACO DE LIXO 60L - AZUL'),
 ('item', '5000316', 'mat_limpeza', 'SACO LIXO 100LT - AZUL'),
 ('item', '5000317', 'mat_limpeza', 'SACO LIXO 100LT - MARROM'),
 ('item', '5000319', 'mat_limpeza', 'SACO LIXO 100LT - VERDE'),
 ('item', '5000320', 'mat_limpeza', 'SACO DE LIXO 60L - BRANCO'),
 ('item', '5000321', 'mat_limpeza', 'SACO LIXO 100LT - BRANCO'),
 ('item', '5000325', 'descartaveis', 'ETIQUETA BOPP BRANCO FOSCOCORONA ( PERMANENTE ) 100 X 75'),
 ('item', '5000326', 'descartaveis', 'PAPEL BANDEJA'),
 ('item', '5000330', 'mat_uniformes', 'PROTETOR SOLAR'),
 ('item', '5000331', 'mat_outros', 'TIGELA DE SALADA 15CM'),
 ('item', '5000332', 'mat_outros', 'PRATO RASO 25CM'),
 ('item', '5000339', 'descartaveis', 'SACO P/TALHER - EX'),
 ('item', '5000340', 'descartaveis', 'LACRE MATUTO -  EX'),
 ('item', '5000341', 'descartaveis', 'GUARDANAPO SACHE - EX'),
 ('item', '5000342', 'descartaveis', 'EMBALAGEM PP P-026 NAT EASY OPEN'),
 ('item', '5000345', 'descartaveis', 'TACA ACRILICO 140ML'),
 ('item', '5000347', 'mat_limpeza', 'MAX FORCE 5L'),
 ('item', '5000349', 'mat_limpeza', 'MAX DET NEUTRO CONC 5L'),
 ('item', '5000350', 'descartaveis', 'FORMA MINI P/ PUDIM - DELIVERY'),
 ('item', '5000353', 'descartaveis', 'ROLO DE LACRES IFOOD'),
 ('item', '5000356', 'mat_limpeza', 'LIMPA GRYL GRATTY BB5L'),
 ('item', '5000358', 'descartaveis', 'EMBALAGEM A VACUO 25X35'),
 ('item', '5000359', 'mat_limpeza', 'TOALHA INTERFOLHADA PREMIUM - CH'),
 ('item', '5000362', 'descartaveis', 'ETIQUETA ADESIVA BOPP 80MM KIDS'),
 ('item', '5000364', 'mat_limpeza', 'MAX DECRUST DECAPANTE ACIDO 5L'),
 ('item', '5000365', 'mat_limpeza', 'ESTERA WASH 5L'),
 ('item', '5000366', 'mat_limpeza', 'ESTERA CLOR 5L'),
 ('item', '5000367', 'mat_limpeza', 'ESTERA GRILL'),
 ('item', '5000368', 'mat_limpeza', 'ESTERA PEROXY'),
 ('item', '5000369', 'mat_limpeza', 'ESTERA BACT MARINER'),
 ('item', '5000370', 'mat_limpeza', 'ALUMIBRIL 5L'),
 ('item', '5000371', 'mat_limpeza', 'CLOR BB 20L'),
 ('item', '5000372', 'mat_limpeza', 'SECANTE BB 20L'),
 ('item', '5000373', 'mat_limpeza', 'AZ CLOR BJ 05'),
 ('item', '5000375', 'mat_limpeza', 'AZ HS BJ 05'),
 ('item', '5000376', 'descartaveis', 'EMBALAGEM G-324 (4 DIVISORIAS) PRETA1225ML'),
 ('item', '5000377', 'mat_limpeza', 'BORRIFADOR VARIAS CORES'),
 ('item', '5000378', 'folha_beneficios', 'REFRIGERANTES 1L, 1,5L, 2L, 2,5L E 3L(FUNCIONARIOS)'),
 ('item', '5000382', 'mat_limpeza', 'TORK PREM HIG INTERF 12/620 FD COD0803120233BR'),
 ('item', '5000385', 'mat_limpeza', 'TORK ALCOOL EM GEL 6/1000ML COD813420103'),
 ('item', '5000386', 'mat_limpeza', 'TORK SUAVE SABONETE ESPUMA 6/100MLCOD 0809520501'),
 ('item', '5000391', 'mat_limpeza', 'TORK ADV TOALHA ROLO 4/250 COD080510630053'),
 ('item', '5000392', 'descartaveis', 'ESTOJO HF 90/3 FUNDO RETANGULAR22X17'),
 ('item', '5000393', 'descartaveis', 'ESTOJO HF70 RETANG 17X12X5 50'),
 ('item', '5000394', 'descartaveis', 'ESTOJO HF70 TAMPA RETANG 17X12X5'),
 ('item', '5000395', 'descartaveis', 'COPO DESCARTAVEL 440ML'),
 ('item', '5000397', 'descartaveis', 'ETIQUETA BRIGADEIRO'),
 ('item', '5000398', 'descartaveis', 'COPO PP PERSONALIZADO 300ML'),
 ('item', '5000399', 'descartaveis', 'BARQUETE 11X7X4 BATATA'),
 ('item', '5000401', 'mat_limpeza', 'TORK WIPER'),
 ('item', '7000000', 'info_suporte', 'INFORMATICA'),
 ('item', '7000002', 'manutencao', 'JARDINAGEM'),
 ('item', '7000005', 'manutencao', 'MANUTENCAO PREVENTIVA'),
 ('item', '7000006', 'manutencao', 'MANUTENCAO'),
 ('item', '2000440', 'class_outros', 'PRODUTO TESTE: não dá para saber o que é')
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- 4) Views
-- ---------------------------------------------------------------------------

-- Índice só para as taxas retidas: evita ler os 206 mil movimentos do contas a receber a cada consulta. Não altera dados.
create index if not exists car_movimentos_taxas_idx on everest_matuto.car_movimentos
  (empresa, serie, titulo, parcela) include (o_financeira, v_lancamento) where o_financeira in ('149', '153');

-- Itens das notas de compra, cada um com a linha do DRE e a regra que o classificou.
create or replace view dashboard.vw_dre_itens_nota with (security_invoker = true) as
select e.empresa, i.fornecedor, ltrim(i.nr_danfe, '0') as nota, i.seq, i.item, i.descricao_do_item as descricao, i.um,
       i.entrada_q_item as quantidade, i.entrada_v_total as valor, i.d_lancamento,
       coalesce(ri.linha, rf.linha, 'class_outros') as linha,
       case when ri.linha is not null then 'item ' || i.item
            when rf.linha is not null then 'família ' || rf.chave
            else 'sem regra' end as regra
from everest_matuto.adc_compras_itens i
join everest_matuto.empresas e on upper(btrim(e.fantasia)) = upper(btrim(i.empresa_nome))
left join dashboard.dre_depara ri on ri.tipo_regra = 'item' and ri.chave = i.item
  and i.d_lancamento >= ri.vigente_de and (ri.vigente_ate is null or i.d_lancamento <= ri.vigente_ate)
left join dashboard.dre_depara rf on rf.tipo_regra = 'familia' and rf.chave = left(i.item, 1)
  and i.d_lancamento >= rf.vigente_de and (rf.vigente_ate is null or i.d_lancamento <= rf.vigente_ate);

-- Lançamentos que formam as despesas do DRE. Uma nota com itens de linhas diferentes vira uma linha para cada parte,
-- e a soma das partes é sempre o valor do título.
create or replace view dashboard.vw_dre_lancamentos with (security_invoker = true) as
with rateio as (
  select empresa, fornecedor, nota, linha, string_agg(distinct regra, ', ') as regra,
         sum(valor) / nullif(sum(sum(valor)) over (partition by empresa, fornecedor, nota), 0) as peso
  from dashboard.vw_dre_itens_nota
  group by empresa, fornecedor, nota, linha
),
cap as (
  select t.*, ltrim(coalesce(nullif(t.n_fiscal, ''), t.titulo), '0') as nota
  from everest_matuto.cap_titulos t
  where t.serie <> 'TAG'
    and (t.situacao in ('ATIVO', 'LIQUIDADO') or (t.situacao = 'BAIXADO' and t.observacao like '%Título Agrupado%'))
),
-- "materialized": junta títulos e movimentos antes dos filtros da tela. Sem isso o Postgres estima 2 linhas onde há
-- 10 mil e compara 40 milhões de pares (12 s em vez de 2 s).
taxas as materialized (
  select t.empresa, t.serie, t.titulo, t.parcela, t.cliente, t.fantasia_cliente, t.d_competencia, t.d_vencimento,
         t.d_liquidacao, t.situacao, t.v_original, m.valor
  from everest_matuto.car_titulos t
  join (select empresa, serie, titulo, parcela,
               sum(case o_financeira when '149' then v_lancamento else -v_lancamento end) as valor
        from everest_matuto.car_movimentos
        where o_financeira in ('149', '153')
        group by empresa, serie, titulo, parcela) m using (empresa, serie, titulo, parcela)
  where t.situacao <> 'ESTORNADO'
)
-- notas de compra, rateadas pelos itens
select 'nota'::text as origem, e.loja_id, c.empresa, e.fantasia as empresa_nome, c.d_competencia,
       date_trunc('month', c.d_competencia::timestamp)::date as competencia,
       coalesce(r.linha, tf.linha, 'class_outros') as linha,
       c.fornecedor, c.fantasia_fornecedor as fornecedor_nome, c.serie, c.titulo, c.parcela, c.nota,
       c.situacao, c.d_vencimento, c.d_liquidacao, c.observacao,
       c.v_original as valor_titulo, c.v_original * coalesce(r.peso, 1) as valor,
       coalesce(r.regra, 'tipo do fornecedor: ' || tf.chave, 'sem regra') as regra,
       tf.justificativa
from cap c
left join everest_matuto.empresas e on e.empresa = c.empresa
left join rateio r on r.empresa = c.empresa and r.fornecedor = c.fornecedor and r.nota = c.nota and r.peso is not null
left join everest_matuto.cap_fornecedores f on r.linha is null and f.fornecedor = c.fornecedor
left join dashboard.dre_depara tf on tf.tipo_regra = 'tipo_fornecedor' and tf.chave = f.tipo_fornecedor
  and c.d_competencia >= tf.vigente_de and (tf.vigente_ate is null or c.d_competencia <= tf.vigente_ate)
where c.origem = 'DANFE'
union all
-- títulos lançados direto no financeiro
select 'financeiro', e.loja_id, c.empresa, e.fantasia, c.d_competencia, date_trunc('month', c.d_competencia::timestamp)::date,
       coalesce(d.linha, 'class_outros'),
       c.fornecedor, c.fantasia_fornecedor, c.serie, c.titulo, c.parcela, c.nota,
       c.situacao, c.d_vencimento, c.d_liquidacao, c.observacao, c.v_original, c.v_original,
       coalesce('fornecedor ' || d.chave, 'sem regra'), d.justificativa
from cap c
left join everest_matuto.empresas e on e.empresa = c.empresa
left join dashboard.dre_depara d on d.tipo_regra = 'fornecedor' and d.chave = c.fornecedor
  and c.d_competencia >= d.vigente_de and (d.vigente_ate is null or c.d_competencia <= d.vigente_ate)
where c.origem is distinct from 'DANFE'
union all
-- taxas retidas por cartões, vales e iFood
select 'taxa', e.loja_id, t.empresa, e.fantasia, t.d_competencia, date_trunc('month', t.d_competencia::timestamp)::date,
       coalesce(d.linha, 'fin_outras'),
       t.cliente, t.fantasia_cliente, t.serie, t.titulo, t.parcela, null,
       t.situacao, t.d_vencimento, t.d_liquidacao, null, t.v_original, t.valor,
       coalesce('cliente ' || d.chave, 'taxa sem regra própria'), d.justificativa
from taxas t
left join everest_matuto.empresas e on e.empresa = t.empresa
left join dashboard.dre_depara d on d.tipo_regra = 'cliente_car' and d.chave = t.cliente
  and t.d_competencia >= d.vigente_de and (d.vigente_ate is null or t.d_competencia <= d.vigente_ate);

-- Valor por mês, loja e linha (sempre positivo; o sinal está em dre_linhas).
create or replace view dashboard.vw_dre_mensal with (security_invoker = true) as
select competencia, loja_id, linha, sum(valor) as valor, count(*) as lancamentos
from dashboard.vw_dre_lancamentos
group by competencia, loja_id, linha
union all
select f.competencia, f.loja_id, x.linha, x.valor, null::bigint
from dashboard.vw_fat_mensal_loja f
cross join lateral (values ('vendas', f.total_real), ('taxa_servico', f.servico)) x(linha, valor)
where x.valor <> 0;

-- Meses com venda e se o contas a pagar já está completo para cada um. O mês é completo quando a carga do Everest
-- começa até um mês antes dele (compras e parcelas lançadas antes) e vai até 20 dias depois do fim (folha e impostos).
create or replace view dashboard.vw_dre_cobertura with (security_invoker = true) as
select v.competencia, l.de as lancado_de, l.ate as lancado_ate,
       l.de <= (v.competencia - interval '1 month')::date
         and l.ate >= (v.competencia + interval '1 month' + interval '20 days')::date as completo
from (select distinct competencia from dashboard.vw_fat_mensal_loja where total_real > 0) v
cross join (select min(d_lancamento) as de, max(d_lancamento) as ate from everest_matuto.cap_titulos) l;

-- Folha do TOTVS RM por pessoa, já nos mesmos itens que o Everest usa no contas a pagar. Dado pessoal: só a tela do perfil
-- master lê nomes daqui. Não entra no cálculo do DRE (seria contar duas vezes).
--  * salarios = líquido da folha mensal e do adiantamento; decimo = período 4 (13º);
--  * ferias (4440), rescisoes (5575) e pensao (2108, 2212) vêm dos eventos, porque são pagos fora do líquido da folha.
-- socio = CODTIPO 'D' (pró-labore). Não está na folha do Everest, então fica fora da conciliação.
create or replace view dashboard.vw_dre_folha_rm with (security_invoker = true) as
select i.competencia, cl.loja_id, i.codcoligada, i.chapa, p.nome, p.funcao, coalesce(p.socio, false) as socio, i.item, i.valor
from (
  select make_date(r.ano::int, r.mes::int, 1) as competencia, (r.dados ->> 'CODCOLIGADA')::int as codcoligada, r.dados ->> 'CHAPA' as chapa,
         case r.dados ->> 'NROPERIODO' when '4' then 'decimo' else 'salarios' end as item, sum((r.dados ->> 'LIQUIDO')::numeric) as valor
  from rh_matuto.folha_resumo r
  where r.dados ->> 'NROPERIODO' <> '10' -- período 10 = rescisão, que vem do evento 5575
  group by 1, 2, 3, 4
  union all
  select make_date(f.ano::int, f.mes::int, 1), (f.dados ->> 'CODCOLIGADA')::int, f.dados ->> 'CHAPA',
         case f.dados ->> 'CODEVENTO' when '4440' then 'ferias' when '5575' then 'rescisoes' else 'pensao' end, sum((f.dados ->> 'VALOR')::numeric)
  from rh_matuto.folha f
  where f.dados ->> 'CODEVENTO' in ('4440', '5575', '2108', '2212')
  group by 1, 2, 3, 4
) i
left join dashboard.coligada_loja cl on cl.codcoligada = i.codcoligada
  and i.competencia >= cl.vigente_de and (cl.vigente_ate is null or i.competencia <= cl.vigente_ate)
left join (select distinct on (dados ->> 'CODCOLIGADA', dados ->> 'CHAPA') (dados ->> 'CODCOLIGADA')::int as codcoligada, dados ->> 'CHAPA' as chapa,
                  dados ->> 'NOME' as nome, dados ->> 'FUNCAO' as funcao, dados ->> 'CODTIPO' = 'D' as socio
           from rh_matuto.funcionarios order by dados ->> 'CODCOLIGADA', dados ->> 'CHAPA', linha) p
  on p.codcoligada = i.codcoligada and p.chapa = i.chapa
where i.valor <> 0;

-- Everest x TOTVS por mês, loja e item da folha. Só meses com a folha do RM carregada. Sem dado pessoal.
create or replace view dashboard.vw_dre_folha_conciliacao with (security_invoker = true) as
with rm as (
  select competencia, loja_id, item, sum(valor) as valor
  from dashboard.vw_dre_folha_rm
  where loja_id is not null and not socio
  group by 1, 2, 3
),
ev as (
  select competencia, loja_id,
         case fornecedor when '1463' then 'salarios' when '1353' then 'ferias' when '1354' then 'rescisoes' when '1481' then 'pensao' else 'decimo' end as item,
         sum(valor) as valor
  from dashboard.vw_dre_lancamentos
  where origem = 'financeiro' and linha in ('folha_salarios', 'folha_rescisoes')
    and fornecedor in ('1463', '1353', '1354', '1481', '1575') and loja_id is not null
  group by 1, 2, 3
)
select competencia, loja_id, item, coalesce(ev.valor, 0) as everest, coalesce(rm.valor, 0) as totvs
from ev full join rm using (competencia, loja_id, item)
where competencia in (select competencia from rm);

commit;

-- Estatísticas das tabelas novas, para o Postgres já escolher um bom plano na primeira consulta.
analyze dashboard.dre_linhas;
analyze dashboard.dre_depara;

-- ---------------------------------------------------------------------------
-- 5) Conferência (só leitura). Esperado: diferenca = 0,00 em todos os meses.
-- ---------------------------------------------------------------------------
with titulos as (
  select date_trunc('month', d_competencia::timestamp)::date as mes, count(*) as titulos, sum(v_original) as valor
  from everest_matuto.cap_titulos
  where serie <> 'TAG' and (situacao in ('ATIVO', 'LIQUIDADO') or (situacao = 'BAIXADO' and observacao like '%Título Agrupado%'))
  group by 1),
dre as (
  select competencia as mes, sum(valor) as valor, sum(valor) filter (where linha = 'class_outros') as sem_regra,
         count(*) filter (where loja_id is null) as sem_loja
  from dashboard.vw_dre_lancamentos where origem <> 'taxa' group by 1)
select to_char(mes, 'YYYY-MM') as mes, t.titulos, round(t.valor, 2) as contas_a_pagar, round(d.valor, 2) as dre,
       round(t.valor - d.valor, 2) as diferenca, round(d.sem_regra, 2) as sem_regra, d.sem_loja
from titulos t full join dre d using (mes)
where mes between date '2026-07-01' and date '2026-10-01'
order by 1;
