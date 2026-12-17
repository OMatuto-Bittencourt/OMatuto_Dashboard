/* Alertas por WhatsApp: tipos e validação, sem banco (usado no servidor, no navegador e em tests/alertas.test.mjs). */

/** Regras dos alertas, iguais para todos os destinatários (tabela dashboard.alerta_regra, uma linha só). */
export type RegraAlertas = {
  ativo: boolean;
  /** Dias de envio, ISO: 1 = segunda ... 7 = domingo. */
  dias_semana: number[];
  /** "HH:MM" */
  hora_envio: string;
  loja_abaixo: boolean;
  loja_limite_pct: number;
  rede_abaixo: boolean;
  rede_limite_pct: number;
  loja_sem_venda: boolean;
  resumo_diario: boolean;
};

/** Quem recebe (tabela dashboard.alerta_destinatario). Não precisa ter login no painel. */
export type Destinatario = {
  /** null = pessoa nova, ainda não gravada. */
  id: number | null;
  nome: string;
  /** Só dígitos, com DDI: 5519999999999 */
  whatsapp: string;
  recebe_alertas: boolean;
  /** Pode perguntar ao agente pelo WhatsApp. */
  agente_ativo: boolean;
};

export const REGRA_PADRAO: RegraAlertas = {
  ativo: false,
  dias_semana: [1, 2, 3, 4, 5, 6, 7],
  hora_envio: "10:30",
  loja_abaixo: true,
  loja_limite_pct: 80,
  rede_abaixo: true,
  rede_limite_pct: 90,
  loja_sem_venda: true,
  resumo_diario: false,
};

export const MAX_DESTINATARIOS = 20;

export const HORARIOS = Array.from({ length: 25 }, (_, i) => {
  const min = 8 * 60 + i * 30; // 08:00 a 20:00, de 30 em 30 min
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
});

/** Normaliza o número para só dígitos com DDI 55. Aceita "(19) 99999-9999", "+55 19 99999-9999" etc. */
export function normalizarWhatsapp(bruto: string): string | null {
  let d = bruto.replace(/\D/g, "");
  if (!d) return null;
  if (d.length === 10 || d.length === 11) d = "55" + d;
  return /^55[1-9][0-9][0-9]{8,9}$/.test(d) ? d : "";
}

/** "5519999999999" -> "(19) 99999-9999" */
export function mostrarWhatsapp(n: string | null): string {
  if (!n) return "";
  const d = n.replace(/^55/, "");
  return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
}

/** Lê do formulário as regras (campos simples) e os destinatários (campos dest_* repetidos, um por linha da lista). */
export function validarAlertas(form: FormData): { regra?: RegraAlertas; destinatarios?: Destinatario[]; erro?: string } {
  const sim = (k: string) => form.get(k) === "on";
  const num = (k: string) => Number(String(form.get(k) ?? "").replace(",", "."));
  const dias = form.getAll("dias").map(Number).filter((d) => d >= 1 && d <= 7);
  const regra: RegraAlertas = {
    ativo: sim("ativo"),
    dias_semana: [...new Set(dias)].sort(),
    hora_envio: String(form.get("hora_envio") ?? ""),
    loja_abaixo: sim("loja_abaixo"),
    loja_limite_pct: num("loja_limite_pct"),
    rede_abaixo: sim("rede_abaixo"),
    rede_limite_pct: num("rede_limite_pct"),
    loja_sem_venda: sim("loja_sem_venda"),
    resumo_diario: sim("resumo_diario"),
  };

  const col = (k: string) => form.getAll(k).map(String);
  const [ids, nomes, numeros, alertas, agente] = ["dest_id", "dest_nome", "dest_whatsapp", "dest_alertas", "dest_agente"].map(col);
  const destinatarios: Destinatario[] = [];
  for (let i = 0; i < nomes.length; i++) {
    const nome = (nomes[i] ?? "").trim();
    const bruto = (numeros[i] ?? "").trim();
    if (!nome && !bruto) continue; // linha em branco
    const whatsapp = normalizarWhatsapp(bruto);
    if (!nome) return { erro: `Informe o nome de quem recebe no número ${bruto}.` };
    if (!whatsapp) return { erro: `Número de WhatsApp inválido para ${nome}. Use DDD + número, por exemplo (19) 99999-9999.` };
    const id = Number(ids[i]);
    destinatarios.push({
      id: Number.isInteger(id) && id > 0 ? id : null,
      nome: nome.slice(0, 80),
      whatsapp,
      recebe_alertas: alertas[i] === "1",
      agente_ativo: agente[i] === "1",
    });
  }

  const repetido = destinatarios.find((d, i) => destinatarios.findIndex((x) => x.whatsapp === d.whatsapp) !== i);
  if (repetido) return { erro: `O número ${mostrarWhatsapp(repetido.whatsapp)} aparece duas vezes na lista.` };
  if (destinatarios.length > MAX_DESTINATARIOS) return { erro: `No máximo ${MAX_DESTINATARIOS} pessoas na lista.` };
  if (!regra.dias_semana.length) return { erro: "Escolha pelo menos um dia de envio." };
  if (!HORARIOS.includes(regra.hora_envio)) return { erro: "Escolha um horário entre 08:00 e 20:00." };
  for (const [k, v] of [["da loja", regra.loja_limite_pct], ["da rede", regra.rede_limite_pct]] as const) {
    if (!Number.isFinite(v) || v < 30 || v > 100) return { erro: `O limite ${k} deve ficar entre 30% e 100%.` };
  }
  if (regra.ativo && !regra.loja_abaixo && !regra.rede_abaixo && !regra.loja_sem_venda && !regra.resumo_diario) {
    return { erro: "Marque pelo menos um tipo de alerta." };
  }
  if (regra.ativo && !destinatarios.some((d) => d.recebe_alertas)) {
    return { erro: "Os alertas estão ligados, mas ninguém da lista está marcado para receber." };
  }
  return { regra, destinatarios };
}
