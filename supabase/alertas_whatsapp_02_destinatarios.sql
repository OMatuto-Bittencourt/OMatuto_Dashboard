-- =============================================================================
-- Alertas por WhatsApp, parte 2: regras únicas da rede + lista de quem recebe
--
-- Aplicar DEPOIS de alertas_whatsapp.sql. Troca a configuração "uma por usuário do painel" por:
--   dashboard.alerta_regra         uma linha só: dias, horário, limites e tipos de aviso (vale para todos)
--   dashboard.alerta_destinatario  quem recebe: nome + WhatsApp, cada um com "recebe alertas" e "pode perguntar"
-- O destinatário não precisa ter login no painel. Só admin/master editam (regra no painel).
--
-- Migra o que existir em dashboard.alerta_config e depois a remove. Idempotente.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Tabelas
-- ---------------------------------------------------------------------------
create table if not exists dashboard.alerta_regra (
  id               boolean primary key default true check (id),   -- uma linha só
  ativo            boolean not null default false,
  dias_semana      smallint[] not null default '{1,2,3,4,5,6,7}', -- dias de ENVIO, ISO: 1 = segunda ... 7 = domingo
  hora_envio       time not null default '10:30',
  loja_abaixo      boolean not null default true,
  loja_limite_pct  numeric(5,2) not null default 80,
  rede_abaixo      boolean not null default true,
  rede_limite_pct  numeric(5,2) not null default 90,
  loja_sem_venda   boolean not null default true,
  resumo_diario    boolean not null default false,
  atualizado_em    timestamptz not null default now(),
  atualizado_por   uuid references dashboard.usuarios(id) on delete set null,
  constraint alerta_regra_dias_ck check (dias_semana <@ '{1,2,3,4,5,6,7}'::smallint[] and cardinality(dias_semana) between 1 and 7),
  constraint alerta_regra_hora_ck check (hora_envio between '08:00' and '20:00'),
  constraint alerta_regra_limites_ck check (loja_limite_pct between 30 and 100 and rede_limite_pct between 30 and 100)
);
alter table dashboard.alerta_regra enable row level security;
comment on table dashboard.alerta_regra is
  'Regras dos alertas por WhatsApp, iguais para todos os destinatários. Limites em % do normal (mediana dos últimos 8 dias de mesmo dia da semana).';
insert into dashboard.alerta_regra (id) values (true) on conflict (id) do nothing;

create table if not exists dashboard.alerta_destinatario (
  id              bigint generated always as identity primary key,
  nome            text not null check (btrim(nome) <> ''),
  whatsapp        text not null check (whatsapp ~ '^55[1-9][0-9][0-9]{8,9}$'),  -- só dígitos, com DDI: 5519999999999
  recebe_alertas  boolean not null default true,
  agente_ativo    boolean not null default false,                            -- pode perguntar ao agente
  criado_em       timestamptz not null default now(),
  atualizado_em   timestamptz not null default now(),
  atualizado_por  uuid references dashboard.usuarios(id) on delete set null,
  -- adiável: permite trocar números entre duas pessoas no mesmo salvar
  constraint alerta_destinatario_whatsapp_uk unique (whatsapp) deferrable initially deferred
);
alter table dashboard.alerta_destinatario enable row level security;
comment on table dashboard.alerta_destinatario is
  'Quem recebe os alertas por WhatsApp e quem pode perguntar ao agente. Não precisa ter login no painel.';

-- ---------------------------------------------------------------------------
-- 2. Migração da configuração por usuário (se existir)
-- ---------------------------------------------------------------------------
do $$
begin
  if to_regclass('dashboard.alerta_config') is null then return; end if;

  -- Regras: as da configuração ligada mais recente
  update dashboard.alerta_regra r set
    ativo = c.ativo, dias_semana = c.dias_semana, hora_envio = c.hora_envio, loja_abaixo = c.loja_abaixo,
    loja_limite_pct = c.loja_limite_pct, rede_abaixo = c.rede_abaixo, rede_limite_pct = c.rede_limite_pct,
    loja_sem_venda = c.loja_sem_venda, resumo_diario = c.resumo_diario, atualizado_em = now()
  from (select * from dashboard.alerta_config order by ativo desc, atualizado_em desc limit 1) c
  where r.id;

  insert into dashboard.alerta_destinatario (nome, whatsapp, recebe_alertas, agente_ativo)
  select coalesce(nullif(btrim(u.nome), ''), u.email), a.whatsapp, a.ativo, a.agente_ativo
  from dashboard.alerta_config a join dashboard.usuarios u on u.id = a.usuario_id
  where a.whatsapp is not null
    and not exists (select 1 from dashboard.alerta_destinatario d where d.whatsapp = a.whatsapp);
end $$;

-- Envios e perguntas passam a apontar para o destinatário. As colunas antigas só saem se estiverem vazias.
alter table dashboard.alerta_envio add column if not exists destinatario_id bigint
  references dashboard.alerta_destinatario(id) on delete cascade;
alter table dashboard.agente_pergunta add column if not exists destinatario_id bigint
  references dashboard.alerta_destinatario(id) on delete set null;
do $$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'dashboard' and table_name = 'alerta_envio' and column_name = 'usuario_id') then
    if exists (select 1 from dashboard.alerta_envio) then
      raise exception 'dashboard.alerta_envio já tem envios: migrar usuario_id -> destinatario_id antes de remover a coluna.';
    end if;
    alter table dashboard.alerta_envio drop column usuario_id;   -- leva junto os índices antigos
  end if;
  if exists (select 1 from information_schema.columns where table_schema = 'dashboard' and table_name = 'agente_pergunta' and column_name = 'usuario_id') then
    if exists (select 1 from dashboard.agente_pergunta) then
      raise exception 'dashboard.agente_pergunta já tem perguntas: migrar usuario_id -> destinatario_id antes de remover a coluna.';
    end if;
    alter table dashboard.agente_pergunta drop column usuario_id;
  end if;
end $$;
alter table dashboard.alerta_envio alter column destinatario_id set not null;
create unique index if not exists alerta_envio_destinatario_uk on dashboard.alerta_envio (destinatario_id, referencia)
  where status in ('enviado', 'sem_alerta');
create index if not exists alerta_envio_destinatario_idx on dashboard.alerta_envio (destinatario_id, em desc);
comment on table dashboard.alerta_envio is 'Envios de alerta por WhatsApp (n8n). Um envio por destinatário e dia analisado; erro pode repetir.';

-- ---------------------------------------------------------------------------
-- 3. API para o n8n (mesmos nomes; usuario_id vira destinatario_id)
-- ---------------------------------------------------------------------------
-- Quem deve receber agora. O n8n chama a cada 15 min.
-- Regra ligada, hoje é dia de envio, já passou do horário, e (dado de ontem pronto OU já passou 3h do horário).
-- A mensagem é a mesma para todos; sai uma linha por destinatário que ainda não recebeu o dia.
drop function if exists public.matuto_alertas_a_enviar(timestamptz);
create function public.matuto_alertas_a_enviar(p_agora timestamptz default now())
returns table (destinatario_id bigint, nome text, whatsapp text, referencia date, enviar boolean, mensagem text, detalhe jsonb)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  agora_sp timestamp := p_agora at time zone 'America/Sao_Paulo';
  ontem date := agora_sp::date - 1;
  r dashboard.alerta_regra;
  m jsonb;
begin
  select * into r from dashboard.alerta_regra limit 1;
  if r is null or not r.ativo
     or not (extract(isodow from agora_sp)::smallint = any (r.dias_semana))
     or agora_sp::time < r.hora_envio
     or not exists (select 1 from dashboard.alerta_destinatario d
                    where d.recebe_alertas
                      and not exists (select 1 from dashboard.alerta_envio e
                                      where e.destinatario_id = d.id and e.referencia = ontem and e.status in ('enviado', 'sem_alerta'))) then
    return;
  end if;

  m := dashboard.fn_alerta_mensagem(ontem, r.loja_limite_pct, r.rede_limite_pct, r.loja_abaixo, r.rede_abaixo, r.loja_sem_venda, r.resumo_diario);
  if jsonb_array_length(m->'dados_pendentes') > 0 and agora_sp::time < r.hora_envio + interval '3 hours' then
    return;  -- espera a carga terminar
  end if;

  return query
  select d.id, d.nome, d.whatsapp, ontem, (m->>'enviar')::boolean, m->>'mensagem', m
  from dashboard.alerta_destinatario d
  where d.recebe_alertas
    and not exists (select 1 from dashboard.alerta_envio e
                    where e.destinatario_id = d.id and e.referencia = ontem and e.status in ('enviado', 'sem_alerta'))
  order by d.id;
end
$$;

drop function if exists public.matuto_alerta_registrar(uuid, date, text, text, text, text);
create function public.matuto_alerta_registrar(p_destinatario_id bigint, p_referencia date, p_status text, p_whatsapp text,
                                               p_mensagem text, p_erro text default null)
returns void language sql security definer set search_path = '' as $$
  insert into dashboard.alerta_envio (destinatario_id, referencia, status, whatsapp, mensagem, erro)
  values (p_destinatario_id, p_referencia, p_status, p_whatsapp, p_mensagem, left(p_erro, 2000))
  on conflict (destinatario_id, referencia) where status in ('enviado', 'sem_alerta') do nothing
$$;

-- Agente: só responde a número da lista com "pode perguntar" ligado.
-- O WhatsApp pode mandar celular brasileiro sem o nono dígito (551998765432): aceita as duas formas.
drop function if exists public.matuto_agente_autorizar(text);
create function public.matuto_agente_autorizar(p_whatsapp text)
returns table (destinatario_id bigint, nome text)
language sql stable security definer set search_path = '' as $$
  with n as (select regexp_replace(coalesce(p_whatsapp, ''), '\D', '', 'g') as d)
  select a.id, a.nome
  from n, dashboard.alerta_destinatario a
  where a.agente_ativo
    and (a.whatsapp = n.d or (length(n.d) = 12 and a.whatsapp = left(n.d, 4) || '9' || right(n.d, 8)))
$$;

create or replace function public.matuto_agente_registrar(p_whatsapp text, p_pergunta text, p_resposta text default null,
                                                          p_sem_resposta boolean default false, p_motivo text default null)
returns void
language sql security definer set search_path = '' as $$
  insert into dashboard.agente_pergunta (destinatario_id, whatsapp, pergunta, resposta, sem_resposta, motivo)
  select (select a.destinatario_id from public.matuto_agente_autorizar(p_whatsapp) a limit 1), p_whatsapp,
         left(p_pergunta, 2000), left(p_resposta, 4000), coalesce(p_sem_resposta, false), left(p_motivo, 500)
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.matuto_alertas_a_enviar(timestamptz)',
    'public.matuto_alerta_registrar(bigint, date, text, text, text, text)',
    'public.matuto_agente_autorizar(text)',
    'public.matuto_agente_registrar(text, text, text, boolean, text)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 4. Remove a configuração por usuário e o usuário de teste criado só para ligar um número
-- ---------------------------------------------------------------------------
drop table if exists dashboard.alerta_config;
delete from dashboard.usuarios u
where u.email = 'teste.whatsapp@omatuto.invalid' and u.ultimo_login is null;

notify pgrst, 'reload schema';
