-- =============================================================================
-- Agente de WhatsApp, parte 3: ajustes depois da bateria de testes de 17/12/2026
-- (alertas_whatsapp/testes_agente/RELATORIO.md). Aplicar depois de alertas_whatsapp_02_destinatarios.sql.
--
-- 1. matuto_agente_vendas: total pronto (p_agrupar = rede | dia | loja | loja_dia), só lojas com venda,
--    valores arredondados e linha TOTAL. O agente não precisa mais somar centenas de linhas de cabeça.
-- 2. matuto_agente_dia_vs_normal: loja sem venda vem com venda nula (sem dado, não R$ 0), com a última venda,
--    e uma linha REDE com a mesma conta do alerta. dado_pronto vira carga_do_sistema_ok (é por sistema, não por loja).
-- 3. matuto_agente_lojas: cidade do cadastro corrigido (dashboard.loja_cidade) e UF.
-- Não muda a regra nem a mensagem dos alertas (dashboard.fn_venda_vs_normal e fn_alerta_mensagem ficam iguais).
-- =============================================================================

-- 1. Vendas
drop function if exists public.matuto_agente_vendas(date, date, text);
drop function if exists public.matuto_agente_vendas(date, date, text, text);
create function public.matuto_agente_vendas(p_inicio date, p_fim date, p_loja_id text default null, p_agrupar text default 'rede')
returns table (data date, loja_id text, loja text, faturamento numeric, pessoas numeric, ticket_medio numeric,
               lojas_com_venda int, dias_com_venda int)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  g text := lower(coalesce(nullif(btrim(p_agrupar), ''), 'rede'));
begin
  if p_inicio is null or p_fim is null or p_fim < p_inicio or p_fim - p_inicio > 400 then
    raise exception 'Período inválido: informe início e fim, com no máximo 400 dias.';
  end if;
  if g not in ('rede', 'dia', 'loja', 'loja_dia') then
    raise exception 'p_agrupar deve ser rede, dia, loja ou loja_dia.';
  end if;
  if g = 'loja_dia' and p_loja_id is null and p_fim - p_inicio > 31 then
    raise exception 'loja_dia com todas as lojas aceita no máximo 31 dias: use dia ou loja.';
  end if;
  return query
  with b as (   -- só loja-dia com venda: loja sem linha = sem venda registrada (não é R$ 0)
    select f.data, f.loja_id, coalesce(l.nome, f.loja_id) as loja, sum(f.faturamento) as fat, sum(f.pessoas) as pes
    from dashboard.vw_fat_diario_loja f
    left join dashboard.vw_lojas l on l.loja_id = f.loja_id
    where f.loja_id is not null and f.data between p_inicio and p_fim and (p_loja_id is null or f.loja_id = p_loja_id)
    group by f.data, f.loja_id, l.nome
    having sum(f.faturamento) > 0
  ),
  x as (
    select b.data, b.loja_id, b.loja, b.fat, b.pes, 1 as nl, 1 as nd, 1 as ordem from b where g = 'loja_dia'
    union all
    select b.data, null, 'Rede', sum(b.fat), sum(b.pes), count(*)::int, 1, 1 from b where g = 'dia' group by b.data
    union all
    select null, b.loja_id, b.loja, sum(b.fat), sum(b.pes), 1, count(*)::int, 1 from b where g = 'loja' group by b.loja_id, b.loja
    union all
    select null, 'TOTAL', 'Total do período', sum(b.fat), sum(b.pes), count(distinct b.loja_id)::int, count(distinct b.data)::int, 2
    from b having count(*) > 0
  )
  select x.data, x.loja_id, x.loja, round(x.fat, 2), round(x.pes), round(x.fat / nullif(x.pes, 0), 2), x.nl, x.nd
  from x
  order by x.ordem, x.data nulls last, x.fat desc;
end
$$;
comment on function public.matuto_agente_vendas(date, date, text, text) is
  'Agente: vendas oficiais do painel. p_agrupar: rede (só o total), dia (rede por dia), loja (por loja, maior primeiro) ou loja_dia (detalhe). Sempre traz a linha TOTAL. Sem linhas = sem venda registrada.';

-- 2. Dia × normal
drop function if exists public.matuto_agente_dia_vs_normal(date);
create function public.matuto_agente_dia_vs_normal(p_dia date)
returns table (loja_id text, loja text, origem text, venda numeric, normal numeric, pct numeric, sem_venda boolean,
               ultima_venda date, carga_do_sistema_ok boolean, feriado text)
language sql stable security definer set search_path = '' as $$
  with v as (select * from dashboard.fn_venda_vs_normal(p_dia)),
  u as (
    -- Rede: mesma conta do alerta (lojas com venda, carga pronta e fora de feriado; loja sem venda não entra como zero)
    select 0 as ordem, 'REDE' as loja_id, 'Rede (lojas com venda, fora de feriado)' as loja, null::text as origem,
           round(sum(v.venda), 2) as venda, round(sum(v.normal), 2) as normal,
           round(100 * sum(v.venda) / nullif(sum(v.normal), 0), 1) as pct, false as sem_venda, null::date as ultima_venda,
           bool_and(v.dado_pronto) as carga, null::text as feriado
    from v where v.dado_pronto and v.feriado is null and not v.sem_venda
    union all
    select 1, v.loja_id, v.loja, v.origem, case when v.sem_venda then null else round(v.venda, 2) end, v.normal, v.pct,
           v.sem_venda, v.ultima_venda, v.dado_pronto, v.feriado
    from v
  )
  select u.loja_id, u.loja, u.origem, u.venda, u.normal, u.pct, u.sem_venda, u.ultima_venda, u.carga, u.feriado
  from u order by u.ordem, u.pct nulls first, u.loja
$$;
comment on function public.matuto_agente_dia_vs_normal(date) is
  'Agente: venda do dia × normal por loja, mais a linha REDE. venda nula = sem venda registrada (sem dado), nunca R$ 0.';

-- 3. Lojas
drop function if exists public.matuto_agente_lojas();
create function public.matuto_agente_lojas()
returns table (loja_id text, loja text, cidade text, uf text, origem text, ultima_venda date)
language sql stable security definer set search_path = '' as $$
  select l.loja_id, l.nome, coalesce(c.cidade, l.cidade), coalesce(c.uf, l.uf),
         case when exists (select 1 from dashboard.loja_3s m where m.loja_id = l.loja_id and m.vigente_de <= current_date) then '3S' else 'Colibri' end,
         (select max(f.data) from dashboard.vw_fat_diario_loja f where f.loja_id = l.loja_id and f.faturamento > 0)
  from dashboard.vw_lojas l
  left join dashboard.loja_cidade c on c.loja_id = l.loja_id
  where exists (select 1 from dashboard.vw_fat_diario_loja f where f.loja_id = l.loja_id and f.faturamento > 0 and f.data >= current_date - 60)
  order by l.nome
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.matuto_agente_vendas(date, date, text, text)',
    'public.matuto_agente_dia_vs_normal(date)',
    'public.matuto_agente_lojas()'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
