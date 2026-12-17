-- =============================================================================
-- Alertas e agente de WhatsApp do O Matuto (rascunho, 14/12/2026)
--
-- O painel grava a configuração de cada usuário (dashboard.alerta_config).
-- O n8n chama as funções public.matuto_* pela API do Supabase (service_role) e
-- só envia o que elas devolvem. A regra fica toda aqui, num lugar só: o painel
-- mostra a prévia com a mesma função que o n8n usa para enviar.
--
-- Regra "venda abaixo do normal" (dia fechado):
--   normal da loja = mediana da venda dos últimos 8 dias de mesmo dia da semana
--                    com venda (> 0), antes do dia analisado. Precisa de pelo
--                    menos 4 dias na base, senão a loja não é avaliada.
--   alerta         = venda do dia < limite% × normal  (limite escolhido no painel)
--   Mediana e mesmo dia da semana: sábado não é comparado com segunda.
--
-- Feriados (dashboard.feriado + dashboard.loja_cidade): loja em feriado ou dia
-- atípico não é avaliada, e esses dias são pulados na base do normal.
--
-- Loja "sem venda registrada": vendeu em pelo menos 4 dos últimos 8 dias de mesmo
-- dia da semana e não tem venda no dia analisado. Pode ser loja fechada, falha de
-- carga ou loja que migrou de sistema sem ligação no painel. NUNCA é tratada como
-- venda zero no cálculo da rede.
--
-- Dado pronto: o dia só é avaliado depois que a carga dele terminou depois da
-- meia-noite (Colibri: colibri_matuto.periodos; 3S: carregado_em). Hoje o
-- Colibri fecha o dia anterior por volta das 08h e o 3S às 10h.
--
-- Idempotente. Não altera nenhum objeto existente.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Configuração por usuário (editada no painel: sino > Alertas no WhatsApp)
-- ---------------------------------------------------------------------------
create table if not exists dashboard.alerta_config (
  usuario_id       uuid primary key references dashboard.usuarios(id) on delete cascade,
  ativo            boolean not null default false,
  whatsapp         text,                                   -- só dígitos, com DDI: 5519999999999
  dias_semana      smallint[] not null default '{1,2,3,4,5,6,7}', -- dias de ENVIO, ISO: 1 = segunda ... 7 = domingo
  hora_envio       time not null default '10:30',
  loja_abaixo      boolean not null default true,
  loja_limite_pct  numeric(5,2) not null default 80,
  rede_abaixo      boolean not null default true,
  rede_limite_pct  numeric(5,2) not null default 90,
  loja_sem_venda   boolean not null default true,
  resumo_diario    boolean not null default false,         -- manda o resumo mesmo sem alerta
  agente_ativo     boolean not null default false,         -- permite perguntar ao agente por este número
  atualizado_em    timestamptz not null default now(),
  constraint alerta_config_whatsapp_ck check (whatsapp is null or whatsapp ~ '^55[1-9][0-9][0-9]{8,9}$'),
  constraint alerta_config_ativo_ck check (not (ativo or agente_ativo) or whatsapp is not null),
  constraint alerta_config_dias_ck check (dias_semana <@ '{1,2,3,4,5,6,7}'::smallint[] and cardinality(dias_semana) between 1 and 7),
  constraint alerta_config_hora_ck check (hora_envio between '08:00' and '20:00'),
  constraint alerta_config_limites_ck check (loja_limite_pct between 30 and 100 and rede_limite_pct between 30 and 100)
);
create unique index if not exists alerta_config_whatsapp_uk on dashboard.alerta_config (whatsapp) where whatsapp is not null;
alter table dashboard.alerta_config enable row level security;
comment on table dashboard.alerta_config is
  'Alertas por WhatsApp: uma linha por usuário do painel. Limites em % do normal (mediana dos últimos 8 dias de mesmo dia da semana).';

-- Histórico de envios: evita mandar duas vezes o mesmo dia e serve de auditoria.
create table if not exists dashboard.alerta_envio (
  id          bigint generated always as identity primary key,
  usuario_id  uuid not null references dashboard.usuarios(id) on delete cascade,
  referencia  date not null,                 -- dia analisado (normalmente ontem)
  status      text not null check (status in ('enviado', 'sem_alerta', 'erro')),
  whatsapp    text,
  mensagem    text,
  erro        text,
  em          timestamptz not null default now()
);
create unique index if not exists alerta_envio_uk on dashboard.alerta_envio (usuario_id, referencia) where status in ('enviado', 'sem_alerta');
create index if not exists alerta_envio_usuario_idx on dashboard.alerta_envio (usuario_id, em desc);
alter table dashboard.alerta_envio enable row level security;
comment on table dashboard.alerta_envio is 'Envios de alerta por WhatsApp (n8n). Um envio por usuário e dia analisado; erro pode repetir.';

-- ---------------------------------------------------------------------------
-- 2. Feriados e dias atípicos
--    Dia analisado que é feriado ou dia atípico para a loja: a loja não é avaliada (sem alerta).
--    Na base do normal, esses dias são pulados (pega os 8 últimos dias "comuns").
-- ---------------------------------------------------------------------------

-- Cidade de cada loja. O campo cidade do Colibri não serve para isso ("Tatuape", Guarulhos cadastrada como
-- Campinas, Sorocaba vazia). Preenchido pelo nome da loja: conferir com o cliente.
create table if not exists dashboard.loja_cidade (
  loja_id text primary key,
  cidade  text not null,
  uf      text not null default 'SP'
);
alter table dashboard.loja_cidade enable row level security;
comment on table dashboard.loja_cidade is 'Município de cada loja, para aplicar feriados estaduais e municipais. Loja fora daqui recebe só os nacionais e os do estado do Colibri.';
insert into dashboard.loja_cidade (loja_id, cidade) values
  ('1492704231666', 'Campinas'),     -- 05 Exp Bandeiras
  ('1492704268636', 'Hortolândia'),  -- 06 Exp Horto
  ('1753363437004', 'Campinas'),     -- 07 Exp CPS Shop
  ('1752021182736', 'Campinas'),     -- 08 Exp D Pedro
  ('1492707319293', 'Campinas'),     -- 09 Exp Iguatemi
  ('1492707351665', 'Piracicaba'),   -- 10 Exp Piracicaba
  ('1492707386251', 'Campinas'),     -- 11 Exp Unimart
  ('1492707416392', 'Jundiaí'),      -- 12 Exp Jundiaí
  ('1509102734372', 'São Paulo'),    -- 13 Exp Itaquera
  ('1539008865481', 'São Paulo'),    -- 14 Exp Tatuapé
  ('1546517555236', 'Campinas'),     -- 15 Chusc Taquaral
  ('1573658454708', 'Campinas'),     -- 16 Chusc D Pedro
  ('1660138314661', 'Guarulhos'),    -- 17 Exp Guarulhos
  ('1666657703283', 'Barueri'),      -- 18 Exp Tamboré
  ('1715099280297', 'Indaiatuba'),   -- 19 Exp Indaiatuba
  ('1761329024289', 'Americana'),    -- 22 Exp Americana
  ('1744913755446', 'Campinas'),     -- 23 Exp M Sales
  ('1677507001385', 'Campinas'),     -- 41 Chusc Ibitin
  ('1677506947351', 'Campinas'),     -- 43 Chusc Marechal
  ('3s-8',          'Sorocaba')      -- Expressa Sorocaba (3S)
on conflict (loja_id) do nothing;

create table if not exists dashboard.feriado (
  id      bigint generated always as identity primary key,
  data    date not null,
  nome    text not null,
  tipo    text not null check (tipo in ('feriado', 'atipico')),  -- atipico: ponto facultativo, véspera, carnaval
  uf      text,                                                   -- uf e cidade nulos = nacional; só uf = estadual
  cidade  text,                                                   -- cidade = municipal
  fonte   text,
  constraint feriado_abrangencia_ck check (cidade is null or uf is not null)
);
create unique index if not exists feriado_uk on dashboard.feriado (data, coalesce(uf, ''), coalesce(cidade, ''));
alter table dashboard.feriado enable row level security;
comment on table dashboard.feriado is
  'Feriados e dias atípicos. Lojas nesses dias não recebem alerta, e esses dias não entram na base do normal. Incluir novos com insert.';

-- Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher), para os feriados móveis.
create or replace function dashboard.fn_pascoa(ano int)
returns date language sql immutable set search_path = '' as $$
  with v as (select ano % 19 as a, ano / 100 as b, ano % 100 as c),
  w as (select a, b, c, b / 4 as d, b % 4 as e, (b + 8) / 25 as f from v),
  x as (select a, c, e, d, b, (b - f + 1) / 3 as g from w),
  y as (select a, c, e, (19 * a + b - d - g + 15) % 30 as h from x),
  z as (select a, h, (32 + 2 * e + 2 * (c / 4) - h - (c % 4)) % 7 as l from y),
  t as (select h, l, (a + 11 * h + 22 * l) / 451 as m from z)
  select make_date(ano, (h + l - 7 * m + 114) / 31, (h + l - 7 * m + 114) % 31 + 1) from t
$$;

-- Nacionais, estadual de SP e dias atípicos de 2025 a 2028.
insert into dashboard.feriado (data, nome, tipo, uf, cidade, fonte)
select d.data, d.nome, d.tipo, d.uf, null, d.fonte
from generate_series(2025, 2028) as a(ano)
cross join lateral (values
  (make_date(ano, 1, 1),   'Confraternização Universal', 'feriado', null, 'Lei 662/1949'),
  (make_date(ano, 4, 21),  'Tiradentes', 'feriado', null, 'Lei 662/1949'),
  (make_date(ano, 5, 1),   'Dia do Trabalho', 'feriado', null, 'Lei 662/1949'),
  (make_date(ano, 9, 7),   'Independência', 'feriado', null, 'Lei 662/1949'),
  (make_date(ano, 10, 12), 'Nossa Senhora Aparecida', 'feriado', null, 'Lei 6.802/1980'),
  (make_date(ano, 11, 2),  'Finados', 'feriado', null, 'Lei 662/1949'),
  (make_date(ano, 11, 15), 'Proclamação da República', 'feriado', null, 'Lei 662/1949'),
  (make_date(ano, 11, 20), 'Consciência Negra', 'feriado', null, 'Lei 14.759/2023'),
  (make_date(ano, 12, 25), 'Natal', 'feriado', null, 'Lei 662/1949'),
  (dashboard.fn_pascoa(ano) - 2,  'Sexta-feira Santa', 'feriado', null, 'Páscoa − 2'),
  (dashboard.fn_pascoa(ano) - 48, 'Carnaval (segunda)', 'atipico', null, 'Páscoa − 48, ponto facultativo'),
  (dashboard.fn_pascoa(ano) - 47, 'Carnaval (terça)', 'atipico', null, 'Páscoa − 47, ponto facultativo'),
  (dashboard.fn_pascoa(ano) - 46, 'Quarta-feira de Cinzas', 'atipico', null, 'Páscoa − 46, ponto facultativo'),
  (dashboard.fn_pascoa(ano) + 60, 'Corpus Christi', 'atipico', null, 'Páscoa + 60, ponto facultativo nacional'),
  (make_date(ano, 12, 24), 'Véspera de Natal', 'atipico', null, 'shoppings fecham mais cedo'),
  (make_date(ano, 12, 31), 'Véspera de Ano-Novo', 'atipico', null, 'shoppings fecham mais cedo'),
  (make_date(ano, 7, 9),   'Revolução Constitucionalista', 'feriado', 'SP', 'Lei estadual 9.497/1997')
) as d(data, nome, tipo, uf, fonte)
on conflict (data, coalesce(uf, ''), coalesce(cidade, '')) do nothing;

-- MUNICIPAIS: ver bloco no fim do arquivo.

-- Feriado de cada loja: nacional vale para todas; estadual pela UF; municipal pela cidade de dashboard.loja_cidade.
create or replace view dashboard.vw_loja_feriado with (security_invoker = true) as
select l.loja_id, f.data, f.nome, f.tipo
from dashboard.vw_lojas l
left join dashboard.loja_cidade c on c.loja_id = l.loja_id
join dashboard.feriado f
  on (f.uf is null and f.cidade is null)
  or (f.cidade is null and f.uf = coalesce(c.uf, l.uf))
  or (f.cidade is not null and f.uf = c.uf and f.cidade = c.cidade);

-- ---------------------------------------------------------------------------
-- 3. Regra: venda de um dia × normal da loja
-- ---------------------------------------------------------------------------
drop function if exists dashboard.fn_venda_vs_normal(date);
create or replace function dashboard.fn_venda_vs_normal(p_dia date)
returns table (
  loja_id text, loja text, origem text, venda numeric, normal numeric, pct numeric,
  dias_base_com_venda int, ultima_venda date, sem_venda boolean, dado_pronto boolean,
  feriado text   -- preenchido se p_dia é feriado ou dia atípico para a loja: a loja não é avaliada
)
language sql stable set search_path = '' as $$
  with dia as (
    select f.loja_id, f.data, sum(f.faturamento) as fat
    from dashboard.vw_fat_diario_loja f
    where f.loja_id is not null and f.data between p_dia - 84 and p_dia
    group by 1, 2
  ),
  fer as (select x.loja_id, x.data, x.nome from dashboard.vw_loja_feriado x where x.data between p_dia - 84 and p_dia),
  cand as (   -- dias de mesmo dia da semana antes de p_dia, sem feriado, do mais recente para o mais antigo
    select d.loja_id, d.fat, row_number() over (partition by d.loja_id order by d.data desc) as n
    from dia d
    where d.data < p_dia and extract(isodow from d.data) = extract(isodow from p_dia)
      and not exists (select 1 from fer where fer.loja_id = d.loja_id and fer.data = d.data)
  ),
  base as (   -- os 8 mais recentes
    select c.loja_id,
           percentile_cont(0.5) within group (order by c.fat) filter (where c.fat > 0) as normal,
           count(*) filter (where c.fat > 0)::int as com_venda
    from cand c where c.n <= 8
    group by 1
  ),
  ult as (    -- última venda antes do dia analisado
    select d.loja_id, max(d.data) as ultima from dia d where d.data < p_dia and d.fat > 0 group by 1
  ),
  origem as (
    select l.loja_id,
           case when exists (select 1 from dashboard.loja_3s m where m.loja_id = l.loja_id and m.vigente_de <= p_dia)
                then '3S' else 'Colibri' end as origem
    from dashboard.vw_lojas l
  ),
  pronto as (
    select
      exists (select 1 from colibri_matuto.periodos p
              where p.relatorio = 'faturamento_diario_loja' and p.inicio = p_dia
                and p.ultimo_sucesso >= ((p_dia + 1)::timestamp at time zone 'America/Sao_Paulo')) as colibri,
      exists (select 1 from "3s_matuto".vendas_diarias v
              where v.data = p_dia and v.carregado_em >= ((p_dia + 1)::timestamp at time zone 'America/Sao_Paulo')) as s3
  )
  select b.loja_id, coalesce(l.nome, b.loja_id), o.origem,
         coalesce(h.fat, 0), round(b.normal::numeric, 2),
         case when b.normal > 0 and coalesce(h.fat, 0) > 0 then round(100 * h.fat / b.normal::numeric, 1) end,
         b.com_venda, u.ultima,
         coalesce(h.fat, 0) <= 0,
         case o.origem when '3S' then pr.s3 else pr.colibri end,
         (select string_agg(fer.nome, ' / ') from fer where fer.loja_id = b.loja_id and fer.data = p_dia)
  from base b
  cross join pronto pr
  left join dia h on h.loja_id = b.loja_id and h.data = p_dia
  left join ult u on u.loja_id = b.loja_id
  left join dashboard.vw_lojas l on l.loja_id = b.loja_id
  left join origem o on o.loja_id = b.loja_id
  where b.com_venda >= 4;   -- loja sem histórico suficiente não é avaliada
$$;
comment on function dashboard.fn_venda_vs_normal(date) is
  'Venda do dia × normal (mediana dos últimos 8 dias de mesmo dia da semana com venda, sem feriados), por loja com pelo menos 4 dias na base.';

-- ---------------------------------------------------------------------------
-- 4. Mensagem: mesma função para a prévia do painel, o n8n e o agente
-- ---------------------------------------------------------------------------
create or replace function dashboard.fn_brl(v numeric)
returns text language sql immutable set search_path = '' as $$
  select case
    when v is null then '–'
    when abs(v) >= 1000000 then 'R$ ' || replace(to_char(v / 1000000, 'FM999990.00'), '.', ',') || ' mi'
    else 'R$ ' || replace(to_char(round(v), 'FM999,999,990'), ',', '.')
  end
$$;

drop function if exists dashboard.fn_alerta_mensagem(date, numeric, numeric, boolean, boolean, boolean, boolean);
create or replace function dashboard.fn_alerta_mensagem(
  p_dia date,
  p_loja_limite numeric default 80, p_rede_limite numeric default 90,
  p_loja_abaixo boolean default true, p_rede_abaixo boolean default true,
  p_sem_venda boolean default true, p_resumo boolean default false
)
returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  dias  text[] := array['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo'];
  rotulo text := dias[extract(isodow from p_dia)::int] || ', ' || to_char(p_dia, 'DD/MM');
  r record;
  v jsonb;   -- resultado de fn_venda_vs_normal, lido uma vez só
  abaixo jsonb; semv jsonb; pend jsonb; fer text;
  acima jsonb;   -- destaques: só no resumo diário, não disparam mensagem sozinhos
  destaque_pct constant numeric := 130;
  rede_venda numeric; rede_normal numeric; rede_pct numeric; rede_total numeric;
  linhas text[] := '{}';
  tem_alerta boolean := false;
begin
  select coalesce(jsonb_agg(to_jsonb(t)), '[]') into v from dashboard.fn_venda_vs_normal(p_dia) t;

  select jsonb_agg(jsonb_build_object('loja', loja, 'venda', venda, 'normal', normal, 'pct', pct) order by pct)
    into abaixo
  from jsonb_to_recordset(v) as t(loja text, origem text, venda numeric, normal numeric, pct numeric, ultima_venda date, sem_venda boolean, dado_pronto boolean, feriado text) where dado_pronto and feriado is null and not sem_venda and pct < p_loja_limite;

  -- Só nos 3 primeiros dias da interrupção: depois disso o aviso viraria ruído diário.
  select jsonb_agg(jsonb_build_object('loja', loja, 'normal', normal, 'ultima_venda', ultima_venda) order by loja)
    into semv
  from jsonb_to_recordset(v) as t(loja text, origem text, venda numeric, normal numeric, pct numeric, ultima_venda date, sem_venda boolean, dado_pronto boolean, feriado text) where dado_pronto and feriado is null and sem_venda and ultima_venda >= p_dia - 3;

  select jsonb_agg(z order by z.pct desc) into acima from (
    select loja, venda, normal, pct
    from jsonb_to_recordset(v) as t(loja text, origem text, venda numeric, normal numeric, pct numeric, ultima_venda date, sem_venda boolean, dado_pronto boolean, feriado text)
    where dado_pronto and feriado is null and not sem_venda and pct >= destaque_pct
    order by pct desc limit 5) z;

  select jsonb_agg(distinct origem) into pend from jsonb_to_recordset(v) as t(loja text, origem text, venda numeric, normal numeric, pct numeric, ultima_venda date, sem_venda boolean, dado_pronto boolean, feriado text) where not dado_pronto;

  select string_agg(f.feriado || ' (' || f.n || case when f.n = 1 then ' loja)' else ' lojas)' end, ', ')
    into fer
  from (select feriado, count(*) as n from jsonb_to_recordset(v) as t(loja text, origem text, venda numeric, normal numeric, pct numeric, ultima_venda date, sem_venda boolean, dado_pronto boolean, feriado text) where dado_pronto and feriado is not null group by 1) f;

  -- Rede: só lojas com dado pronto, com venda e fora de feriado (loja sem venda não entra como zero)
  select sum(venda), sum(normal) into rede_venda, rede_normal
  from jsonb_to_recordset(v) as t(loja text, origem text, venda numeric, normal numeric, pct numeric, ultima_venda date, sem_venda boolean, dado_pronto boolean, feriado text) where dado_pronto and not sem_venda and feriado is null;
  rede_pct := case when rede_normal > 0 then round(100 * rede_venda / rede_normal, 1) end;
  select sum(venda) into rede_total from jsonb_to_recordset(v) as t(loja text, origem text, venda numeric, normal numeric, pct numeric, ultima_venda date, sem_venda boolean, dado_pronto boolean, feriado text) where dado_pronto and not sem_venda;

  linhas := linhas || ('*O Matuto · Vendas de ' || rotulo || '*');

  if p_loja_abaixo and abaixo is not null then
    tem_alerta := true;
    linhas := linhas || ''::text || (jsonb_array_length(abaixo) || case when jsonb_array_length(abaixo) = 1 then ' loja abaixo de ' else ' lojas abaixo de ' end
                               || trim(to_char(p_loja_limite, 'FM990')) || '% do normal:');
    for r in select * from jsonb_to_recordset(abaixo) as x(loja text, venda numeric, normal numeric, pct numeric) loop
      linhas := linhas || ('• ' || r.loja || ': ' || dashboard.fn_brl(r.venda) || ' (' || replace(to_char(r.pct, 'FM990.0'), '.', ',')
                           || '% do normal de ' || dashboard.fn_brl(r.normal) || ')');
    end loop;
  end if;

  if p_sem_venda and semv is not null then
    tem_alerta := true;
    linhas := linhas || ''::text || ('Sem venda registrada: ' || (select string_agg(x->>'loja' || ' (última em ' || to_char((x->>'ultima_venda')::date, 'DD/MM') || ')', ', ') from jsonb_array_elements(semv) x)
                               || '. Pode ser loja fechada ou falha de carga.');
  end if;

  if p_rede_abaixo and rede_pct is not null and rede_pct < p_rede_limite then
    tem_alerta := true;
  end if;

  if rede_pct is not null and (tem_alerta or p_resumo) then
    linhas := linhas || ''::text || ('Rede: ' || dashboard.fn_brl(rede_venda) || ' (' || replace(to_char(rede_pct, 'FM990.0'), '.', ',') || '% do normal de '
                               || dashboard.fn_brl(rede_normal) || ')' || case when p_rede_abaixo and rede_pct < p_rede_limite
                                  then ', abaixo do limite de ' || trim(to_char(p_rede_limite, 'FM990')) || '%' else '' end || '.');
  elsif rede_pct is null and p_resumo and rede_total is not null then
    linhas := linhas || ''::text || ('Rede: ' || dashboard.fn_brl(rede_total) || ' (sem comparação: feriado).');
  end if;

  if p_resumo and acima is not null then
    linhas := linhas || ''::text || ('Destaques (acima de ' || trim(to_char(destaque_pct, 'FM990')) || '% do normal):');
    for r in select * from jsonb_to_recordset(acima) as x(loja text, venda numeric, normal numeric, pct numeric) loop
      linhas := linhas || ('• ' || r.loja || ': ' || dashboard.fn_brl(r.venda) || ' (' || replace(to_char(r.pct, 'FM990.0'), '.', ',')
                           || '% do normal de ' || dashboard.fn_brl(r.normal) || ')');
    end loop;
  end if;

  if fer is not null and (tem_alerta or p_resumo) then
    linhas := linhas || ''::text || ('Não avaliadas por feriado ou dia atípico: ' || fer || '.');
  end if;

  if pend is not null then
    linhas := linhas || ''::text || ('Ainda sem os dados completos do dia: ' || (select string_agg(x #>> '{}', ' e ') from jsonb_array_elements(pend) x)
                               || '. Essas lojas ficaram de fora.');
  end if;

  linhas := linhas || ''::text || ('Normal = mediana dos últimos 8 dias de ' || dias[extract(isodow from p_dia)::int] || ' de cada loja, sem feriados.');

  return jsonb_build_object(
    'referencia', p_dia,
    'tem_alerta', tem_alerta,
    'enviar', tem_alerta or (p_resumo and rede_total is not null),
    'dados_pendentes', coalesce(pend, '[]'),
    'feriados', fer,
    'mensagem', array_to_string(linhas, E'\n'),
    'lojas_abaixo', coalesce(abaixo, '[]'),
    'lojas_sem_venda', coalesce(semv, '[]'),
    'lojas_acima', case when p_resumo then coalesce(acima, '[]') else '[]' end,
    'rede', jsonb_build_object('venda', rede_venda, 'normal', rede_normal, 'pct', rede_pct)
  );
end
$$;

-- ---------------------------------------------------------------------------
-- 5. API para o n8n (public, só service_role executa)
-- ---------------------------------------------------------------------------

-- Quem deve receber agora. O n8n chama a cada 15 min.
-- Devolve o usuário quando: alerta ativo, hoje é dia de envio, já passou do horário, ainda não houve envio
-- para ontem e (o dado de ontem está pronto OU já passou 3h do horário, para não ficar sem aviso).
drop function if exists public.matuto_alertas_a_enviar(timestamptz);
create or replace function public.matuto_alertas_a_enviar(p_agora timestamptz default now())
returns table (usuario_id uuid, nome text, whatsapp text, referencia date, enviar boolean, mensagem text, detalhe jsonb)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  agora_sp timestamp := p_agora at time zone 'America/Sao_Paulo';
  ontem date := agora_sp::date - 1;
  c record; m jsonb;
begin
  for c in
    select a.*, u.nome as unome
    from dashboard.alerta_config a join dashboard.usuarios u on u.id = a.usuario_id and u.ativo
    where a.ativo and a.whatsapp is not null
      and extract(isodow from agora_sp)::smallint = any (a.dias_semana)
      and agora_sp::time >= a.hora_envio
      and not exists (select 1 from dashboard.alerta_envio e
                      where e.usuario_id = a.usuario_id and e.referencia = ontem and e.status in ('enviado', 'sem_alerta'))
  loop
    m := dashboard.fn_alerta_mensagem(ontem, c.loja_limite_pct, c.rede_limite_pct, c.loja_abaixo, c.rede_abaixo, c.loja_sem_venda, c.resumo_diario);
    if jsonb_array_length(m->'dados_pendentes') > 0 and agora_sp::time < c.hora_envio + interval '3 hours' then
      continue;  -- espera a carga terminar
    end if;
    usuario_id := c.usuario_id; nome := c.unome; whatsapp := c.whatsapp; referencia := ontem;
    enviar := (m->>'enviar')::boolean; mensagem := m->>'mensagem'; detalhe := m;
    return next;
  end loop;
end
$$;

create or replace function public.matuto_alerta_registrar(p_usuario_id uuid, p_referencia date, p_status text, p_whatsapp text, p_mensagem text, p_erro text default null)
returns void language sql security definer set search_path = '' as $$
  insert into dashboard.alerta_envio (usuario_id, referencia, status, whatsapp, mensagem, erro)
  values (p_usuario_id, p_referencia, p_status, p_whatsapp, p_mensagem, left(p_erro, 2000))
  on conflict (usuario_id, referencia) where status in ('enviado', 'sem_alerta') do nothing
$$;

-- Agente: só responde a número cadastrado no painel com "perguntas por WhatsApp" ligado.
-- O WhatsApp pode mandar celular brasileiro sem o nono dígito (551998765432): aceita as duas formas.
create or replace function public.matuto_agente_autorizar(p_whatsapp text)
returns table (usuario_id uuid, nome text, perfil text)
language sql stable security definer set search_path = '' as $$
  with n as (select regexp_replace(p_whatsapp, '\D', '', 'g') as d)
  select u.id, u.nome, u.perfil
  from n, dashboard.alerta_config a join dashboard.usuarios u on u.id = a.usuario_id and u.ativo
  where a.agente_ativo
    and (a.whatsapp = n.d or (length(n.d) = 12 and a.whatsapp = left(n.d, 4) || '9' || right(n.d, 8)))
$$;

-- Ferramenta do agente: lista de lojas (para traduzir "Tatuapé" em loja_id)
create or replace function public.matuto_agente_lojas()
returns table (loja_id text, loja text, cidade text, origem text, ultima_venda date)
language sql stable security definer set search_path = '' as $$
  select l.loja_id, l.nome, l.cidade,
         case when exists (select 1 from dashboard.loja_3s m where m.loja_id = l.loja_id and m.vigente_de <= current_date) then '3S' else 'Colibri' end,
         (select max(f.data) from dashboard.vw_fat_diario_loja f where f.loja_id = l.loja_id and f.faturamento > 0)
  from dashboard.vw_lojas l
  where exists (select 1 from dashboard.vw_fat_diario_loja f where f.loja_id = l.loja_id and f.faturamento > 0 and f.data >= current_date - 60)
  order by l.nome
$$;

-- Ferramenta do agente: vendas por dia e loja num período (máx. 400 dias). p_loja_id nulo = todas.
create or replace function public.matuto_agente_vendas(p_inicio date, p_fim date, p_loja_id text default null)
returns table (data date, loja_id text, loja text, faturamento numeric, pessoas numeric, ticket_medio numeric)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if p_fim < p_inicio or p_fim - p_inicio > 400 then
    raise exception 'Período inválido: use no máximo 400 dias.';
  end if;
  return query
    select f.data, f.loja_id, coalesce(l.nome, f.loja_id), sum(f.faturamento), sum(f.pessoas),
           round(sum(f.faturamento) / nullif(sum(f.pessoas), 0), 2)
    from dashboard.vw_fat_diario_loja f left join dashboard.vw_lojas l using (loja_id)
    where f.loja_id is not null and f.data between p_inicio and p_fim and (p_loja_id is null or f.loja_id = p_loja_id)
    group by 1, 2, 3 order by 1, 3;
end
$$;

-- Ferramenta do agente: o mesmo diagnóstico do alerta para qualquer dia já fechado
drop function if exists public.matuto_agente_dia_vs_normal(date);
create or replace function public.matuto_agente_dia_vs_normal(p_dia date)
returns table (loja_id text, loja text, origem text, venda numeric, normal numeric, pct numeric, sem_venda boolean, dado_pronto boolean, feriado text)
language sql stable security definer set search_path = '' as $$
  select loja_id, loja, origem, venda, normal, pct, sem_venda, dado_pronto, feriado
  from dashboard.fn_venda_vs_normal(p_dia) order by pct nulls first
$$;

-- Ferramenta do agente: DRE por competência (linhas principais e calculadas, mesma regra da tela do DRE).
-- Só linhas principais: o detalhe de folha e de pagamentos a pessoas físicas fica no painel, com login.
create or replace function public.matuto_agente_dre(p_competencia date, p_loja_id text default null)
returns table (ordem int, linha text, nome text, tipo text, valor numeric, parcial boolean)
language sql stable security definer set search_path = '' as $$
  with modelo as (
    select l.codigo, l.ordem, l.nome, l.tipo, l.sinal from dashboard.dre_linhas l where l.pai is null
  ),
  lancado as (   -- valor de cada linha principal = ela + subcategorias
    select coalesce(l.pai, l.codigo) as codigo, sum(m.valor) as valor
    from dashboard.vw_dre_mensal m join dashboard.dre_linhas l on l.codigo = m.linha
    where m.competencia = date_trunc('month', p_competencia)::date and (p_loja_id is null or m.loja_id = p_loja_id)
    group by 1
  ),
  base as (
    select md.*, la.valor,
           sum(case when md.tipo = 'valor' then coalesce(la.valor, 0) * md.sinal else 0 end) over (order by md.ordem) as acumulado,
           count(*) filter (where md.tipo = 'calculada') over (order by md.ordem rows between unbounded preceding and 1 preceding) as bloco,
           bool_or(md.tipo = 'sem_dado') over (order by md.ordem) as falta
    from modelo md left join lancado la using (codigo)
  ),
  bloco as (   -- houve lançamento no bloco que antecede cada linha calculada?
    select bloco, bool_or(tipo = 'valor' and valor is not null) as houve from base group by 1
  )
  select b.ordem, b.codigo, b.nome, b.tipo,
         case b.tipo when 'calculada' then case when k.houve then round(b.acumulado, 2) end
                     when 'sem_dado' then null else round(b.valor, 2) end,
         b.tipo = 'calculada' and b.falta
  from base b left join bloco k on k.bloco = b.bloco order by b.ordem
$$;

-- Permissões: só o service_role (credencial do n8n) executa as funções públicas.
do $$
declare f text;
begin
  foreach f in array array[
    'public.matuto_alertas_a_enviar(timestamptz)',
    'public.matuto_alerta_registrar(uuid, date, text, text, text, text)',
    'public.matuto_agente_autorizar(text)',
    'public.matuto_agente_lojas()',
    'public.matuto_agente_vendas(date, date, text)',
    'public.matuto_agente_dia_vs_normal(date)',
    'public.matuto_agente_dre(date, text)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 6. Feriados municipais das cidades com loja (pesquisa de 14/12/2026)
--    Base: edital CSM/TJSP de feriados municipais de 2026, anexos de feriados do TRT-15 e atos das prefeituras.
--    Corpus Christi já está acima como dia atípico nacional; o efeito é o mesmo (loja não avaliada).
--    Fora, por falta de confirmação: Hortolândia 07/10 (padroeira); Campinas 14/07 (projeto de lei em votação).
--    Conferir a cada ano: os decretos de expediente de Guarulhos, Barueri, Americana e Indaiatuba.
-- ---------------------------------------------------------------------------
insert into dashboard.feriado (data, nome, tipo, uf, cidade, fonte)
select make_date(a.ano, m.mes, m.dia), m.nome, 'feriado', 'SP', m.cidade, m.fonte
from generate_series(2025, 2028) as a(ano)
join (values
  ('Campinas',    12,  8, 'Nossa Senhora da Conceição',            2025, 'Lei mun. 3.902/1970; edital TJSP 2026'),
  ('Campinas',     8, 12, 'Dia do Evangélico',                     2026, 'Lei mun. 16.785/2025; TRT-15 2026'),
  ('Hortolândia',  5, 19, 'Aniversário de Hortolândia',            2025, 'TRT-15 2026; edital TJSP 2026'),
  ('Piracicaba',   6, 13, 'Santo Antônio',                         2025, 'Lei mun. 1.925/1972; edital TJSP 2026'),
  ('Piracicaba',  12,  8, 'Imaculada Conceição',                   2025, 'Lei mun. 1.470/1967; edital TJSP 2026 (confiança média)'),
  ('Jundiaí',      8, 15, 'Nossa Senhora do Desterro',             2025, 'Decretos 35.682/2025 e 36.753/2026'),
  ('São Paulo',    1, 25, 'Aniversário de São Paulo',              2025, 'Lei mun. 14.485/2007'),
  ('Guarulhos',   12,  8, 'Aniversário de Guarulhos / N. Sra. da Conceição', 2025, 'Lei mun. 7.470/2016; edital TJSP 2026'),
  ('Barueri',      6, 24, 'São João Batista',                      2025, 'edital TJSP 2026; OAB-SP 2024 (confiança média)'),
  ('Indaiatuba',   2,  2, 'Nossa Senhora da Candelária',           2025, 'Lei mun. 3.045/1993; TRT-15 2026'),
  ('Indaiatuba',  12,  9, 'Aniversário de Indaiatuba',             2026, 'Decreto 15.806/2026; TRT-15 2026 (confiança média)'),
  ('Americana',    6, 13, 'Santo Antônio',                         2025, 'Lei mun. 939/1969; edital TJSP 2026'),
  ('Sorocaba',     8, 15, 'Nossa Senhora da Ponte',                2025, 'Lei mun. 1.453/1967; edital TJSP 2026')
) as m(cidade, mes, dia, nome, desde, fonte) on a.ano >= m.desde
on conflict (data, coalesce(uf, ''), coalesce(cidade, '')) do nothing;

-- ---------------------------------------------------------------------------
-- 7. Catálogo do agente (consulta livre, só leitura)
--
--    O agente pode escrever SELECT, mas só enxerga o schema "agente": views revisadas, com a regra de negócio
--    já aplicada (troca Colibri -> 3S, feriados, pedidos x clientes) e sem dado de pessoa.
--    Para incluir um assunto novo: criar a view aqui, com comment na view e nas colunas, e dar select ao papel.
--
--    Barreiras (todas no banco, não no prompt):
--    - papel agente_leitor, sem login, com select só nas views do schema agente;
--    - a função de consulta roda como esse papel (security definer, dona = agente_leitor);
--    - só um SELECT por vez, embrulhado em subconsulta (não aceita INSERT/UPDATE, nem dentro de WITH);
--    - bloqueio de outros schemas e de funções que executam SQL em texto ou afetam o servidor;
--    - no máximo 200 linhas e 15 s.
-- ---------------------------------------------------------------------------
create schema if not exists agente;
revoke all on schema agente from public;
create schema if not exists agente_priv;   -- views de trabalho; o agente só vê as cópias em "agente"
revoke all on schema agente_priv from public;
comment on schema agente is 'Catálogo de dados que o agente de WhatsApp pode consultar livremente (só leitura).';

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'agente_leitor') then
    create role agente_leitor nologin noinherit;
  end if;
end $$;
-- O usuário que aplica o script precisa poder "virar" o papel para passá-lo como dono da função de consulta.
do $$ begin execute format('grant agente_leitor to %I', current_user); end $$;
grant usage on schema agente to agente_leitor;

-- Origem da venda de uma loja num dia: 3S a partir da vigência da ponte, Colibri antes.
create or replace function agente_priv.fn_sistema(p_loja_id text, p_dia date)
returns text language sql stable security definer set search_path = '' as $$
  select case when exists (select 1 from dashboard.loja_3s m where m.loja_id = p_loja_id and m.vigente_de <= p_dia)
              then '3S' else 'Colibri' end
$$;

create or replace view agente_priv.lojas as
select l.loja_id, l.numero, l.nome as loja, coalesce(c.cidade, l.cidade) as cidade, coalesce(c.uf, l.uf) as uf, l.status,
       agente_priv.fn_sistema(l.loja_id, current_date) as sistema_atual,
       (select max(f.data) from dashboard.vw_fat_diario_loja f where f.loja_id = l.loja_id and f.faturamento > 0) as ultima_venda
from dashboard.vw_lojas l
left join dashboard.loja_cidade c on c.loja_id = l.loja_id;
comment on view agente_priv.lojas is 'Cadastro das lojas. Use loja_id para filtrar as outras tabelas. Loja sem ultima_venda recente está fechada ou sem dado.';
comment on column agente_priv.lojas.loja is 'Nome curto da loja, com o número na frente (ex.: "14 Exp Tatuape").';
comment on column agente_priv.lojas.sistema_atual is 'Sistema de PDV hoje: Colibri ou 3S.';

create or replace view agente_priv.vendas_dia as
select f.data, f.loja_id, l.nome as loja, sum(f.faturamento) as faturamento, sum(f.pessoas) as clientes,
       round(sum(f.faturamento) / nullif(sum(f.pessoas), 0), 2) as ticket_medio,
       agente_priv.fn_sistema(f.loja_id, f.data) as sistema,
       (select string_agg(x.nome, ' / ') from dashboard.vw_loja_feriado x where x.loja_id = f.loja_id and x.data = f.data) as feriado
from dashboard.vw_fat_diario_loja f
left join dashboard.vw_lojas l on l.loja_id = f.loja_id
where f.loja_id is not null
group by f.data, f.loja_id, l.nome;
comment on view agente_priv.vendas_dia is 'Venda por loja e dia: a mesma do painel e dos alertas (já trata a troca Colibri -> 3S). O dia de hoje é parcial.';
comment on column agente_priv.vendas_dia.clientes is 'Clientes (Colibri) ou pedidos (3S).';
comment on column agente_priv.vendas_dia.feriado is 'Nome do feriado ou dia atípico para a loja, se houver.';

create or replace view agente_priv.vendas_canal_dia as
select m.data, m.loja_id, l.nome as loja, m.modo_venda as canal, sum(m.faturamento) as faturamento, sum(m.pessoas) as quantidade,
       case agente_priv.fn_sistema(m.loja_id, m.data) when '3S' then 'pedidos' else 'clientes' end as quantidade_tipo
from dashboard.vw_modo_venda_diario m
left join dashboard.vw_lojas l on l.loja_id = m.loja_id
where m.loja_id is not null
group by m.data, m.loja_id, l.nome, m.modo_venda;
comment on view agente_priv.vendas_canal_dia is 'Venda por canal (Balcão, Mesa, Entrega, Ficha, Totem), por loja e dia. Delivery = canal Entrega (inclui iFood e entrega própria). Para iFood como forma de pagamento, use pagamentos.';

create or replace view agente_priv.pagamentos as
select p.data, p.loja_id, l.nome as loja, p.categoria, p.meio, sum(p.valor) as valor,
       case agente_priv.fn_sistema(p.loja_id, p.data) when '3S' then 'mês' else 'dia' end as periodo
from dashboard.vw_meio_pagamento_diario p
left join dashboard.vw_lojas l on l.loja_id = p.loja_id
where p.loja_id is not null
group by p.data, p.loja_id, l.nome, p.categoria, p.meio;
comment on view agente_priv.pagamentos is 'Venda por forma de pagamento (Crédito, Débito, PIX, iFood, Dinheiro, Voucher/benefício, Outros). Nas lojas 3S o valor é do mês inteiro, lançado no primeiro dia (periodo = mês): não compare dia a dia nessas lojas.';
comment on column agente_priv.pagamentos.categoria is 'Agrupamento da forma de pagamento. meio = nome original no PDV.';

create or replace view agente_priv.dre_mensal as
select d.competencia, d.loja_id, l.nome as loja, d.linha, n.nome as linha_nome, p.nome as grupo, d.valor, d.lancamentos
from dashboard.vw_dre_mensal d
join dashboard.dre_linhas n on n.codigo = d.linha
left join dashboard.dre_linhas p on p.codigo = n.pai
left join dashboard.vw_lojas l on l.loja_id = d.loja_id
where d.linha not in ('pessoas_fisicas', 'folha_acoes');
comment on view agente_priv.dre_mensal is 'Linhas lançadas da DRE gerencial por mês e loja (valores positivos; despesas reduzem o resultado). Não traz linhas calculadas (resultado bruto, EBITDA...): para elas use a ferramenta matuto_dre.';

create or replace view agente_priv.contas_pagar as
select x.loja_id, l.nome as loja, x.competencia, x.d_vencimento as vencimento, x.d_liquidacao as pagamento, x.situacao,
       x.linha, n.nome as linha_nome, x.fornecedor_nome as fornecedor, x.nota, x.valor
from dashboard.vw_dre_lancamentos x
join dashboard.dre_linhas n on n.codigo = x.linha and not n.restrito
left join dashboard.vw_lojas l on l.loja_id = x.loja_id;
comment on view agente_priv.contas_pagar is 'Títulos de despesa por loja, já classificados na linha da DRE. Sem folha, pessoas físicas, cartão corporativo e itens sem classificação.';

create or replace view agente_priv.contas_receber as
select e.loja_id, e.loja_nome as loja, r.fantasia_cliente as cliente, r.forma_recebimento, r.d_competencia as competencia,
       r.d_vencimento as vencimento, r.d_liquidacao as recebimento, r.situacao, r.v_original as valor,
       case when r.d_vencimento >= current_date then r.v_saldo end as a_vencer
from everest_matuto.car_titulos r
join everest_matuto.vw_empresas_ponte e on e.empresa = r.empresa;
comment on view agente_priv.contas_receber is 'Recebíveis por loja: adquirentes (Cielo, Rede), vouchers (Sodexo, Ticket, Alelo, VR) e iFood. Use a_vencer para o que ainda vai entrar. Títulos vencidos com saldo no Everest são, na maioria, baixa não registrada (R$ 53 mi em 12/2026), não inadimplência: não trate como valor a receber.';
comment on column agente_priv.contas_receber.a_vencer is 'Saldo dos títulos que vencem de hoje em diante. Vazio para títulos já vencidos.';

create or replace view agente_priv.compras_itens as
select c.d_lancamento as data, c.loja_id, c.empresa_nome as loja, c.fornecedor_nome as fornecedor, c.nr_danfe as nota,
       c.item, c.descricao_do_item as descricao, c.um, c.entrada_q_item as quantidade,
       c.entrada_v_unitario as valor_unitario, c.entrada_v_total as valor_total, c.situacao
from everest_matuto.vw_adc_compras_itens c;
comment on view agente_priv.compras_itens is 'Itens das notas de compra (Everest), por loja e data de lançamento. Bom para preço de insumo, fornecedor e volume comprado.';

create or replace view agente_priv.folha_loja_mensal as
select f.competencia, f.loja_id, l.nome as loja, f.item, sum(f.valor) as valor, count(distinct f.chapa) as pessoas
from dashboard.vw_dre_folha_rm f
left join dashboard.vw_lojas l on l.loja_id = f.loja_id
where not f.socio and f.item <> 'pensao'
group by f.competencia, f.loja_id, l.nome, f.item
having count(distinct f.chapa) >= 3;
comment on view agente_priv.folha_loja_mensal is 'Folha (TOTVS RM) somada por loja, mês e item (salários, férias, 13º, rescisões). Só grupos com 3 pessoas ou mais; sem sócios e sem valores por pessoa.';

create or replace view agente_priv.feriados as
select f.data, f.nome, f.tipo, coalesce(f.cidade, case when f.uf is not null then 'estado de ' || f.uf else 'Brasil' end) as abrangencia
from dashboard.feriado f;
comment on view agente_priv.feriados is 'Feriados e dias atípicos (vésperas, carnaval) usados na regra dos alertas.';

-- Exposição: as views de origem do painel são security_invoker (checam a permissão de quem consulta).
-- Para o papel do agente não precisar de acesso a elas, cada view de agente_priv é lida por uma função
-- security definer, e o schema "agente" tem uma view com o mesmo nome por cima dessa função.
do $$
declare v record; col record;
begin
  for v in select k.relname as nome, k.oid from pg_class k join pg_namespace s on s.oid = k.relnamespace
           where s.nspname = 'agente_priv' and k.relkind = 'v' loop
    execute format('create or replace function agente_priv.%I() returns setof agente_priv.%I language sql stable security definer set search_path = '''' as %L',
                   'ler_' || v.nome, v.nome, format('select * from agente_priv.%I', v.nome));
    execute format('revoke all on function agente_priv.%I() from public', 'ler_' || v.nome);
    execute format('grant execute on function agente_priv.%I() to agente_leitor', 'ler_' || v.nome);
    execute format('create or replace view agente.%I as select * from agente_priv.%I()', v.nome, 'ler_' || v.nome);
    execute format('revoke all on agente.%I from public, anon, authenticated', v.nome);
    execute format('grant select on agente.%I to agente_leitor', v.nome);
    execute format('comment on view agente.%I is %L', v.nome, obj_description(v.oid, 'pg_class'));
    for col in select a.attname, col_description(v.oid, a.attnum) as d from pg_attribute a
               where a.attrelid = v.oid and a.attnum > 0 and col_description(v.oid, a.attnum) is not null loop
      execute format('comment on column agente.%I.%I is %L', v.nome, col.attname, col.d);
    end loop;
  end loop;
end $$;
revoke all on function agente_priv.fn_sistema(text, date) from public;

-- Consulta livre. Roda como agente_leitor (dono da função).
create or replace function agente.fn_consultar(p_sql text)
returns jsonb
language plpgsql security definer
set search_path = agente, pg_catalog
set statement_timeout = '15s'
as $$
declare
  s text := regexp_replace(btrim(coalesce(p_sql, '')), ';\s*$', '');
  r jsonb; n int;
begin
  if s !~* '^(select|with)\s' then
    raise exception 'Só consultas SELECT.';
  end if;
  if position(';' in s) > 0 then
    raise exception 'Uma consulta por vez, sem ponto e vírgula.';
  end if;
  if s ~* '"?\m(public|dashboard|everest_matuto|colibri_matuto|3s_matuto|rh_matuto|auth|storage|extensions|vault|cron|net|graphql|realtime|information_schema|pg_temp\w*|supabase_\w+)"?\s*\.' then
    raise exception 'Use só as tabelas do catálogo (schema agente).';
  end if;
  if s ~* '\m(pg_sleep\w*|dblink\w*|lo_\w+|pg_read\w*|pg_ls\w*|pg_stat_file|set_config|pg_terminate_backend|pg_cancel_backend|pg_advisory\w*|pg_notify|\w*_to_xml\w*|xpath\w*|pg_reload_conf|pg_rotate\w*|pg_switch\w*|pg_create\w*|pg_drop\w*|nextval|setval)\s*\(' then
    raise exception 'Função não permitida na consulta.';
  end if;

  execute format('select coalesce(jsonb_agg(to_jsonb(q)), ''[]''::jsonb), count(*)::int from (select * from (%s) sub limit 201) q', s)
    into r, n;
  return jsonb_build_object('linhas', least(n, 200), 'truncado', n > 200,
                            'dados', case when n > 200 then r - 200 else r end);
end
$$;
comment on function agente.fn_consultar(text) is 'Executa um SELECT do agente como agente_leitor: só o schema agente, até 200 linhas e 15 s.';
grant create on schema agente to agente_leitor;   -- necessário para trocar o dono; revogado logo abaixo
alter function agente.fn_consultar(text) owner to agente_leitor;
revoke create on schema agente from agente_leitor;
revoke all on function agente.fn_consultar(text) from public;

-- Registro de perguntas (para auditoria e para saber o que falta no catálogo)
create table if not exists dashboard.agente_pergunta (
  id           bigint generated always as identity primary key,
  em           timestamptz not null default now(),
  usuario_id   uuid references dashboard.usuarios(id) on delete set null,
  whatsapp     text,
  pergunta     text not null,
  resposta     text,
  sem_resposta boolean not null default false,
  motivo       text
);
create index if not exists agente_pergunta_sem_resposta_ix on dashboard.agente_pergunta (em desc) where sem_resposta;
alter table dashboard.agente_pergunta enable row level security;
comment on table dashboard.agente_pergunta is
  'Perguntas recebidas pelo agente de WhatsApp. sem_resposta = o agente não achou o dado no catálogo: candidato a nova view em agente.';

-- API para o n8n -------------------------------------------------------------
create or replace function public.matuto_agente_catalogo()
returns table (tabela text, descricao text, colunas text)
language sql stable security definer set search_path = '' as $$
  select c.relname::text, obj_description(c.oid, 'pg_class'),
         string_agg(a.attname || ' ' || format_type(a.atttypid, a.atttypmod)
                    || coalesce(' -- ' || col_description(c.oid, a.attnum), ''), E'\n' order by a.attnum)
  from pg_class c
  join pg_namespace s on s.oid = c.relnamespace and s.nspname = 'agente'
  join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
  where c.relkind = 'v'
  group by c.oid, c.relname
  order by c.relname
$$;

create or replace function public.matuto_agente_consultar(p_sql text)
returns jsonb
language sql security definer set search_path = '' as $$
  select agente.fn_consultar(p_sql)
$$;

create or replace function public.matuto_agente_registrar(p_whatsapp text, p_pergunta text, p_resposta text default null,
                                                          p_sem_resposta boolean default false, p_motivo text default null)
returns void
language sql security definer set search_path = '' as $$
  insert into dashboard.agente_pergunta (usuario_id, whatsapp, pergunta, resposta, sem_resposta, motivo)
  select (select a.usuario_id from public.matuto_agente_autorizar(p_whatsapp) a limit 1), p_whatsapp,
         left(p_pergunta, 2000), left(p_resposta, 4000), coalesce(p_sem_resposta, false), left(p_motivo, 500)
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.matuto_agente_catalogo()',
    'public.matuto_agente_consultar(text)',
    'public.matuto_agente_registrar(text, text, text, boolean, text)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
