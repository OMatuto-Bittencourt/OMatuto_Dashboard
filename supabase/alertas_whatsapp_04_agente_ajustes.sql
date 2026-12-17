-- =============================================================================
-- Agente de WhatsApp, parte 4: ajustes da 2ª rodada de testes (17/12/2026). Aplicar depois da parte 3.
--
-- 1. matuto_agente_vendas: a linha TOTAL traz sem_venda_recente, as lojas que venderam nos 30 dias antes do
--    fim do período e pararam antes dele ("13 Exp Itaquera (últ. 14/12)"). Assim o total da rede avisa quando
--    está incompleto.
-- 2. Catálogo, feriados: coluna "lojas" com as lojas afetadas por cada data ("todas" no feriado nacional).
-- =============================================================================

-- 1. Vendas
drop function if exists public.matuto_agente_vendas(date, date, text, text);
create function public.matuto_agente_vendas(p_inicio date, p_fim date, p_loja_id text default null, p_agrupar text default 'rede')
returns table (data date, loja_id text, loja text, faturamento numeric, pessoas numeric, ticket_medio numeric,
               lojas_com_venda int, dias_com_venda int, sem_venda_recente text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  g text := lower(coalesce(nullif(btrim(p_agrupar), ''), 'rede'));
  paradas text;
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

  -- Lojas que venderam nos 30 dias antes do fim do período e não venderam no último dia dele
  select string_agg(u.loja || ' (últ. ' || to_char(u.ultima, 'DD/MM') || ')', ', ' order by u.ultima desc, u.loja)
  into paradas
  from (
    select coalesce(l.nome, f.loja_id) as loja, max(f.data) as ultima
    from dashboard.vw_fat_diario_loja f
    left join dashboard.vw_lojas l on l.loja_id = f.loja_id
    where f.loja_id is not null and f.faturamento > 0 and f.data between p_fim - 30 and p_fim
      and (p_loja_id is null or f.loja_id = p_loja_id)
    group by f.loja_id, l.nome
    having max(f.data) < p_fim
  ) u;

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
    select b.data, b.loja_id, b.loja, b.fat, b.pes, 1 as nl, 1 as nd, 1 as ordem, null::text as sv from b where g = 'loja_dia'
    union all
    select b.data, null, 'Rede', sum(b.fat), sum(b.pes), count(*)::int, 1, 1, null from b where g = 'dia' group by b.data
    union all
    select null, b.loja_id, b.loja, sum(b.fat), sum(b.pes), 1, count(*)::int, 1, null from b where g = 'loja' group by b.loja_id, b.loja
    union all
    select null, 'TOTAL', 'Total do período', sum(b.fat), sum(b.pes), count(distinct b.loja_id)::int, count(distinct b.data)::int, 2, paradas
    from b having count(*) > 0
  )
  select x.data, x.loja_id, x.loja, round(x.fat, 2), round(x.pes), round(x.fat / nullif(x.pes, 0), 2), x.nl, x.nd, x.sv
  from x
  order by x.ordem, x.data nulls last, x.fat desc;
end
$$;
comment on function public.matuto_agente_vendas(date, date, text, text) is
  'Agente: vendas oficiais do painel. p_agrupar: rede, dia, loja ou loja_dia. Linha TOTAL com sem_venda_recente (lojas que pararam antes do fim do período). Sem linhas = sem venda registrada.';
revoke all on function public.matuto_agente_vendas(date, date, text, text) from public, anon, authenticated;
grant execute on function public.matuto_agente_vendas(date, date, text, text) to service_role;

-- 2. Feriados no catálogo: quais lojas cada data afeta
create or replace view agente_priv.feriados as
select f.data, f.nome, f.tipo, coalesce(f.cidade, case when f.uf is not null then 'estado de ' || f.uf else 'Brasil' end) as abrangencia,
       case when f.cidade is null and f.uf is null then 'todas'
            else (select string_agg(distinct coalesce(l.nome, x.loja_id), ', ')
                  from dashboard.vw_loja_feriado x left join dashboard.vw_lojas l on l.loja_id = x.loja_id
                  where x.data = f.data and x.nome = f.nome)
       end as lojas
from dashboard.feriado f;
comment on column agente_priv.feriados.lojas is 'Lojas afetadas pela data ("todas" no feriado nacional; vazio = nenhuma loja da rede na cidade/estado).';

create or replace function agente_priv.ler_feriados() returns setof agente_priv.feriados
language sql stable security definer set search_path = '' as 'select * from agente_priv.feriados';
revoke all on function agente_priv.ler_feriados() from public;
grant execute on function agente_priv.ler_feriados() to agente_leitor;
create or replace view agente.feriados as select * from agente_priv.ler_feriados();
revoke all on agente.feriados from public, anon, authenticated;
grant select on agente.feriados to agente_leitor;
comment on view agente.feriados is 'Feriados e dias atípicos (vésperas, carnaval) usados na regra dos alertas, com as lojas afetadas.';
comment on column agente.feriados.lojas is 'Lojas afetadas pela data ("todas" no feriado nacional; vazio = nenhuma loja da rede na cidade/estado).';

notify pgrst, 'reload schema';
