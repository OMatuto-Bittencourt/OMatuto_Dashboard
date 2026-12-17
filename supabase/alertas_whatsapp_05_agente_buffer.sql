-- =============================================================================
-- Agente de WhatsApp, parte 5: juntar mensagens seguidas do mesmo número antes de responder.
--
-- Problema: "Oi" / "Me manda o relatorio" / "Dre de outubro" em 3 mensagens viravam 3 execuções em paralelo,
-- cada uma respondendo sozinha. Agora o n8n guarda cada mensagem, espera alguns segundos (ESPERA_SEGUNDOS no
-- Config) e só a execução da ÚLTIMA mensagem segue, com todas as mensagens pendentes juntas, uma por linha.
-- Aplicar depois da parte 4.
-- =============================================================================

create table if not exists dashboard.agente_buffer (
  id             bigint generated always as identity primary key,
  whatsapp       text not null,
  msg_id         text,                    -- id da mensagem no WhatsApp: a Evolution pode reenviar o mesmo evento
  texto          text not null,
  em             timestamptz not null default now(),
  processado_em  timestamptz
);
create unique index if not exists agente_buffer_msg_uk on dashboard.agente_buffer (whatsapp, msg_id) where msg_id is not null;
create index if not exists agente_buffer_pendente_idx on dashboard.agente_buffer (whatsapp, id) where processado_em is null;
alter table dashboard.agente_buffer enable row level security;
comment on table dashboard.agente_buffer is
  'Mensagens recebidas pelo agente de WhatsApp, guardadas por alguns segundos para juntar mensagens seguidas. Apagadas após 7 dias.';

-- Guarda a mensagem. buffer_id nulo = evento repetido (mesma mensagem já recebida): o n8n para aí.
create or replace function public.matuto_agente_buffer_guardar(p_whatsapp text, p_texto text, p_msg_id text default null)
returns table (buffer_id bigint, repetida boolean)
language plpgsql security definer set search_path = '' as $$
declare novo bigint;
begin
  delete from dashboard.agente_buffer b where b.em < now() - interval '7 days';
  insert into dashboard.agente_buffer (whatsapp, msg_id, texto)
  values (p_whatsapp, nullif(p_msg_id, ''), left(coalesce(p_texto, ''), 1000))
  on conflict (whatsapp, msg_id) where msg_id is not null do nothing
  returning id into novo;
  return query select novo, novo is null;
end
$$;

-- Depois da espera: se chegou mensagem mais nova do mesmo número, esta execução para (seguir = false)
-- e a mais nova responde. Senão, marca as pendentes (até 10 min) como processadas e devolve o texto junto.
create or replace function public.matuto_agente_buffer_juntar(p_whatsapp text, p_buffer_id bigint)
returns table (seguir boolean, texto text, mensagens int)
language plpgsql security definer set search_path = '' as $$
declare t text; n int;
begin
  -- uma execução por número de cada vez: duas execuções acordando juntas não pegam as mesmas mensagens
  perform pg_advisory_xact_lock(hashtext('matuto_agente_buffer:' || p_whatsapp));

  if exists (select 1 from dashboard.agente_buffer b
             where b.whatsapp = p_whatsapp and b.processado_em is null and b.id > p_buffer_id)
     or not exists (select 1 from dashboard.agente_buffer b
                    where b.id = p_buffer_id and b.whatsapp = p_whatsapp and b.processado_em is null) then
    return query select false, null::text, 0;
    return;
  end if;

  with marcadas as (
    update dashboard.agente_buffer b set processado_em = now()
    where b.whatsapp = p_whatsapp and b.processado_em is null and b.id <= p_buffer_id
    returning b.id, b.texto, b.em
  )
  select string_agg(m.texto, E'\n' order by m.id) filter (where m.em >= now() - interval '10 minutes'),
         (count(*) filter (where m.em >= now() - interval '10 minutes'))::int
  into t, n
  from marcadas m;

  return query select coalesce(n, 0) > 0, t, coalesce(n, 0);
end
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.matuto_agente_buffer_guardar(text, text, text)',
    'public.matuto_agente_buffer_juntar(text, bigint)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
