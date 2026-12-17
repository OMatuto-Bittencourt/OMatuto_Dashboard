import "server-only";
import type { Destinatario, RegraAlertas } from "./alertas-regras";
import { REGRA_PADRAO } from "./alertas-regras";
import { executar, query } from "./db";

export type Previa = { referencia: string; enviar: boolean; mensagem: string };

/** Destinatário como está gravado, com o último envio do alerta para ele. */
export type DestinatarioGravado = Destinatario & { id: number; ultimo_envio: string | null };

export type EstadoAlertas = {
  /** false = os scripts supabase/alertas_whatsapp*.sql ainda não foram aplicados no banco. */
  instalado: boolean;
  regra: RegraAlertas;
  destinatarios: DestinatarioGravado[];
  /** Feriados e dias atípicos dos próximos 60 dias (dashboard.feriado): nesses dias a loja não é avaliada. */
  feriados: Feriado[];
};

export type Feriado = { data: string; nome: string; tipo: "feriado" | "atipico"; onde: string };

/** Erro do Postgres para tabela/função inexistente: o script ainda não foi aplicado. */
const naoInstalado = (e: unknown) => ["42P01", "42883", "3F000", "42703"].includes((e as { code?: string })?.code ?? "");

export async function lerAlertas(): Promise<EstadoAlertas> {
  try {
    const [regra] = await query<RegraAlertas>(
      `select ativo, dias_semana::int[] as dias_semana, to_char(hora_envio, 'HH24:MI') as hora_envio,
              loja_abaixo, loja_limite_pct::float8 as loja_limite_pct, rede_abaixo, rede_limite_pct::float8 as rede_limite_pct,
              loja_sem_venda, resumo_diario
       from dashboard.alerta_regra limit 1`,
    );
    const destinatarios = await query<DestinatarioGravado>(
      `select d.id::int as id, d.nome, d.whatsapp, d.recebe_alertas, d.agente_ativo,
              (select to_char(e.em at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI')
                      || case e.status when 'enviado' then ', enviado' when 'sem_alerta' then ', sem alerta no dia' else ', falhou' end
               from dashboard.alerta_envio e where e.destinatario_id = d.id order by e.em desc limit 1) as ultimo_envio
       from dashboard.alerta_destinatario d
       order by d.nome, d.id`,
    );
    const feriados = await query<Feriado>(
      `select to_char(data, 'DD/MM') || ' ' || (array['seg','ter','qua','qui','sex','sáb','dom'])[extract(isodow from data)::int] as data,
              nome, tipo,
              case when cidade is not null then cidade when uf is not null then 'estado de ' || uf else 'Brasil' end as onde
       from dashboard.feriado
       where data between (now() at time zone 'America/Sao_Paulo')::date and (now() at time zone 'America/Sao_Paulo')::date + 60
       order by feriado.data, nome`,
    );
    return { instalado: true, regra: regra ?? REGRA_PADRAO, destinatarios, feriados };
  } catch (e) {
    if (naoInstalado(e)) return { instalado: false, regra: REGRA_PADRAO, destinatarios: [], feriados: [] };
    throw e;
  }
}

/**
 * Grava regras e lista numa instrução só (tudo ou nada): atualiza a regra, apaga quem saiu da lista,
 * atualiza quem ficou e inclui os novos. O WhatsApp único é checado no fim (constraint adiável).
 */
export async function gravarAlertas(usuarioId: string, r: RegraAlertas, lista: Destinatario[]): Promise<void> {
  await executar(
    `with regra as (
       update dashboard.alerta_regra set ativo = $2, dias_semana = $3::smallint[], hora_envio = $4::time, loja_abaixo = $5,
              loja_limite_pct = $6, rede_abaixo = $7, rede_limite_pct = $8, loja_sem_venda = $9, resumo_diario = $10,
              atualizado_em = now(), atualizado_por = $1
       where id
       returning 1
     ),
     d as (select * from jsonb_to_recordset($11::jsonb) as x(id bigint, nome text, whatsapp text, recebe_alertas boolean, agente_ativo boolean)),
     saiu as (
       delete from dashboard.alerta_destinatario t
       where not exists (select 1 from d where d.id = t.id)
       returning 1
     ),
     mudou as (
       update dashboard.alerta_destinatario t
       set nome = d.nome, whatsapp = d.whatsapp, recebe_alertas = d.recebe_alertas, agente_ativo = d.agente_ativo,
           atualizado_em = now(), atualizado_por = $1
       from d
       where d.id = t.id
         and (t.nome, t.whatsapp, t.recebe_alertas, t.agente_ativo) is distinct from (d.nome, d.whatsapp, d.recebe_alertas, d.agente_ativo)
       returning 1
     ),
     novo as (
       insert into dashboard.alerta_destinatario (nome, whatsapp, recebe_alertas, agente_ativo, atualizado_por)
       select d.nome, d.whatsapp, d.recebe_alertas, d.agente_ativo, $1 from d where d.id is null
       returning 1
     )
     select (select count(*) from regra) as regra, (select count(*) from saiu) as saiu,
            (select count(*) from mudou) as mudou, (select count(*) from novo) as novo`,
    [
      usuarioId, r.ativo, r.dias_semana, r.hora_envio, r.loja_abaixo, r.loja_limite_pct,
      r.rede_abaixo, r.rede_limite_pct, r.loja_sem_venda, r.resumo_diario, JSON.stringify(lista),
    ],
  );
}

/** Mensagem que seria enviada hoje (dia analisado = ontem), com a mesma função que o n8n usa. */
export async function previaAlertas(r: RegraAlertas): Promise<Previa | null> {
  try {
    const [x] = await query<{ m: { referencia: string; enviar: boolean; mensagem: string } }>(
      `select dashboard.fn_alerta_mensagem((now() at time zone 'America/Sao_Paulo')::date - 1, $1, $2, $3, $4, $5, $6) as m`,
      [r.loja_limite_pct, r.rede_limite_pct, r.loja_abaixo, r.rede_abaixo, r.loja_sem_venda, r.resumo_diario],
    );
    return x ? { referencia: x.m.referencia, enviar: x.m.enviar, mensagem: x.m.mensagem } : null;
  } catch (e) {
    if (naoInstalado(e)) return null;
    throw e;
  }
}
