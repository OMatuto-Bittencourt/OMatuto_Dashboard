"use server";

import { ehAdmin, exigirUsuario } from "@/lib/auth";
import { gravarAlertas, lerAlertas, previaAlertas, type EstadoAlertas, type Previa } from "@/lib/alertas";
import { validarAlertas } from "@/lib/alertas-regras";

export type DadosAlertas = EstadoAlertas & { previa: Previa | null; podeEditar: boolean };
export type ResultadoSalvar = { erro?: string; ok?: string; previa?: Previa | null; dados?: DadosAlertas } | undefined;

/** Abre a gaveta: regras, lista de quem recebe e a prévia da mensagem de hoje. */
export async function carregarAlertas(): Promise<DadosAlertas> {
  const u = await exigirUsuario();
  const estado = await lerAlertas();
  return { ...estado, previa: estado.instalado ? await previaAlertas(estado.regra) : null, podeEditar: ehAdmin(u) };
}

/** Recalcula a prévia com o que está no formulário, sem gravar. */
export async function previaDoFormulario(form: FormData): Promise<Previa | null> {
  await exigirUsuario();
  const { regra } = validarAlertas(form);
  return regra ? previaAlertas(regra) : null;
}

export async function salvarAlertas(_: ResultadoSalvar, form: FormData): Promise<ResultadoSalvar> {
  const u = await exigirUsuario();
  // Quem recebe e quem pode perguntar ao agente define quem vê dados da rede pelo WhatsApp: só admin/master.
  if (!ehAdmin(u)) return { erro: "Só administradores podem alterar os alertas e a lista de quem recebe." };
  const { regra, destinatarios, erro } = validarAlertas(form);
  if (!regra || !destinatarios) return { erro };
  try {
    await gravarAlertas(u.id, regra, destinatarios);
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code === "23505") return { erro: "Um dos números já está na lista." };
    if (code === "42P01") return { erro: "Os alertas ainda não foram instalados no banco (scripts supabase/alertas_whatsapp*.sql)." };
    throw e;
  }
  const dados = await carregarAlertas();
  const recebem = destinatarios.filter((d) => d.recebe_alertas).length;
  return {
    ok: regra.ativo
      ? `Salvo. ${recebem} ${recebem === 1 ? "pessoa recebe" : "pessoas recebem"} os alertas nos dias e no horário escolhidos.`
      : "Salvo. Os alertas estão desligados; a lista fica guardada.",
    previa: dados.previa,
    dados,
  };
}
