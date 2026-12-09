/* Regras de exibição do DRE usadas pela tabela, pela lista do celular e pelo painel da conta. */
import { classeLinha, META_CMV, participacao, variacao, type Analise, type LinhaDre } from "@/lib/dre-calculo";
import { fmtMes, fmtPct } from "@/lib/format";

export const TOTAL = "total";
/** Coluna/competência: um mês "AAAA-MM" ou o total do período. */
export type Competencia = string;

export const nomeCompetencia = (c: Competencia) => (c === TOTAL ? "Total do período" : fmtMes(c));

export const ehForte = (l: LinhaDre) => l.tipo === "calculada" || l.codigo === "vendas";

export const SINAL = (l: LinhaDre) => (l.tipo === "calculada" || l.codigo === "vendas" ? "=" : l.tipo === "informativo" ? "" : l.sinal > 0 ? "+" : "−");

/** Valor da linha numa competência (índice do mês ou total). */
export const valorEm = (l: LinhaDre, i: number | typeof TOTAL) => (i === TOTAL ? l.total : (l.valores[i] ?? null));

/** Tinta da linha (degradê do Tailwind sobre fundo opaco): receita em verde, subtotais em vermelho da marca, EBITDA em âmbar. */
export function tintaLinha(l: LinhaDre): string | undefined {
  if (l.codigo === "ebitda") return "from-brand-earth-400/16 to-brand-earth-400/16";
  if (l.codigo === "resultado_liquido") return "from-brand-red-500/12 to-brand-red-500/12";
  if (l.tipo === "calculada") return "from-brand-red-500/6 to-brand-red-500/6";
  if (l.pai === null && classeLinha(l) === "receita") return "from-emerald-500/9 to-emerald-500/9";
  return undefined;
}

/** Cor do nome da conta, alinhada à tinta. */
export function corNome(l: LinhaDre): string | undefined {
  if (l.codigo === "ebitda") return "text-brand-earth-800 dark:text-brand-earth-400";
  if (l.codigo === "resultado_liquido") return "text-brand-red-900 dark:text-red-200";
  if (l.pai === null && classeLinha(l) === "receita") return "text-emerald-800 dark:text-emerald-300";
  return undefined;
}

const sinalPct = new Intl.NumberFormat("pt-BR", { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: "exceptZero" });

/**
 * Texto da coluna de análise. Verde/vermelho só com critério: na variação, subir é bom para receita e resultado e ruim para despesa;
 * no % da venda, só o CMV tem referência (35%).
 */
export function analiseEm(
  l: LinhaDre,
  i: number | typeof TOTAL,
  analise: Exclude<Analise, "valores">,
  vendas: LinhaDre,
): { texto: string; tom?: "bom" | "ruim"; titulo?: string } {
  const valor = valorEm(l, i);
  if (analise === "horizontal") {
    if (i === TOTAL) return { texto: fmtPct(participacao(valor, vendas.total)), titulo: "Total do período: % da venda" };
    const v = i > 0 ? variacao(valor, l.valores[i - 1]) : null;
    if (v === null) return { texto: "–", titulo: i === 0 ? "Primeiro mês do período: sem mês anterior para comparar" : "Sem base para comparar" };
    const c = classeLinha(l);
    const subiu = v > 0;
    const tom = c === "informativo" || Math.abs(v) < 0.0005 ? undefined : (c === "despesa") === subiu ? "ruim" : "bom";
    return { texto: sinalPct.format(v), tom };
  }
  const pct = participacao(valor, i === TOTAL ? vendas.total : vendas.valores[i]);
  const acima = l.codigo === "cmv" && pct !== null && pct > META_CMV;
  return { texto: fmtPct(pct), tom: acima ? "ruim" : undefined, titulo: acima ? `Acima da referência de ${fmtPct(META_CMV)}` : undefined };
}

export const COR_TOM = { bom: "font-semibold text-emerald-700 dark:text-emerald-400", ruim: "font-semibold text-brand-red-700 dark:text-red-400" } as const;
