/* Planilhas do DRE para exportação. Funções puras (testadas em tests/dre-exportar.test.mjs).
   Só imports de tipo: o teste roda o .ts direto no Node, que não resolve import sem extensão. */
import type { LinhaDre } from "./dre-calculo";
import type { Aba, Celula } from "./xlsx";

// Igual a `participacao` de dre-calculo.ts.
const participacao = (v: number | null, vendas: number | null) => (v === null || !vendas || vendas <= 0 ? null : v / vendas);

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const mesTexto = (m: string) => `${MESES[Number(m.slice(5, 7)) - 1]}/${m.slice(0, 4)}`;
const vazioTexto = (l: LinhaDre) => (l.tipo === "sem_dado" ? "sem dado" : l.tipo === "calculada" ? "não apurado" : "");

/**
 * O DRE inteiro numa aba: todas as contas e subcontas (abertas ou não na tela), valor e % da venda por mês e o total do período.
 * Subcontas recuadas; subtotais em negrito. Uma segunda aba diz de onde veio (loja, período, data).
 */
export function abasDre(
  linhas: LinhaDre[],
  meses: { mes: string; completo: boolean }[],
  info: { loja: string; periodo: string; geradoEm: string },
): Aba[] {
  const vendas = linhas.find((l) => l.codigo === "vendas");
  const varios = meses.length > 1;
  const cab: Celula[] = [{ v: "Conta", negrito: true }];
  for (const m of meses) cab.push({ v: `${mesTexto(m.mes)}${m.completo ? "" : " (parcial)"}`, negrito: true }, { v: "% venda", negrito: true });
  if (varios) cab.push({ v: "Total do período", negrito: true }, { v: "% venda", negrito: true });

  const corpo: Celula[][] = [];
  const linha = (l: LinhaDre, nivel: number) => {
    const forte = l.tipo === "calculada" || l.codigo === "vendas";
    const nome = `${"    ".repeat(nivel)}${l.nome}${l.parcial && l.total !== null ? " (parcial)" : ""}`;
    const r: Celula[] = [{ v: nome, negrito: forte }];
    const par = (v: number | null, base: number | null) => {
      if (v === null) r.push(vazioTexto(l), null);
      else r.push({ v: Math.round(v * 100) / 100, formato: "brl", negrito: forte }, { v: participacao(v, base), formato: "pct" });
    };
    meses.forEach((_, i) => par(l.valores[i], vendas?.valores[i] ?? null));
    if (varios) par(l.total, vendas?.total ?? null);
    corpo.push(r);
    for (const f of l.filhos) if (f.total !== null) linha(f, nivel + 1);
  };
  const principais = linhas.filter((l) => l.tipo !== "informativo");
  const informativas = linhas.filter((l) => l.tipo === "informativo" && l.total !== null);
  principais.forEach((l) => linha(l, 0));
  if (informativas.length) {
    corpo.push([], [{ v: "Fora do resultado (informativo)", negrito: true }]);
    informativas.forEach((l) => linha(l, 0));
  }

  return [
    { nome: "DRE", linhas: [cab, ...corpo], larguras: [38, ...cab.slice(1).map((_, i) => (i % 2 ? 9 : 16))] },
    {
      nome: "Sobre",
      larguras: [22, 70],
      linhas: [
        [{ v: "Demonstrativo do resultado", negrito: true }],
        ["Loja", info.loja],
        ["Período", info.periodo],
        ["Regime", "Competência (o mês em que o custo aconteceu, não o do pagamento)"],
        ["Gerado em", info.geradoEm],
        ["Observação", "Valores em reais. \"sem dado\" = sem fonte no banco (não é zero). \"não apurado\" = subtotal sem lançamentos que o formem."],
      ],
    },
  ];
}

/** Nome de arquivo sem acento nem espaço: dre_todas-as-lojas_2026-07_a_2026-10. */
export const nomeArquivo = (partes: string[]) =>
  partes
    .join("_")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/-+/g, "-");
