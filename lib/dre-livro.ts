/* Livro do DRE: todos os lançamentos na memória do servidor, filtrados e somados aqui. Funções puras, sem banco e sem React
   (testadas em tests/dre-livro.test.mjs). */

export type Lancamento = {
  origem: "nota" | "financeiro" | "taxa";
  competencia: string;
  loja_nome: string | null;
  empresa: number;
  empresa_nome: string | null;
  linha: string;
  fornecedor: string | null;
  fornecedor_nome: string | null;
  titulo: string;
  parcela: string;
  nota: string | null;
  situacao: string;
  vencimento: string | null;
  pagamento: string | null;
  observacao: string | null;
  valor_titulo: number;
  valor: number;
  regra: string;
  justificativa: string | null;
};
export type LancamentoLivro = Lancamento & { mes: string; loja_id: string | null; serie: string };

export type Grupo = { chave: string | null; rotulo: string | null; valor: number; lancamentos: number };
export type DetalheLinha = {
  total: number | null;
  lancamentos: number;
  por_mes: { mes: string; valor: number; lancamentos: number }[];
  por_linha: { linha: string; valor: number; lancamentos: number }[];
  por_loja: Grupo[];
  por_fornecedor: Grupo[];
  fornecedores: number;
  pagina: Lancamento[];
};
export type FiltroDetalhe = {
  de: string;
  ate: string;
  loja?: string;
  linhas: string[];
  /** Linhas cujo fornecedor e observação este usuário não pode ver (nomes de pessoas). */
  ocultar: string[];
  mes?: string;
  fornecedor?: string;
  pagina: number;
};

export const POR_PAGINA = 25;
const MAX_FORNECEDORES = 200;

/** Meses iguais, lojas iguais e nomes iguais apontam para o mesmo texto: o livro ocupa bem menos memória. */
export function compactar(linhas: LancamentoLivro[]): LancamentoLivro[] {
  const textos = new Map<string, string>();
  const campos = Object.keys(linhas[0] ?? {}).filter((c) => !["observacao", "titulo", "nota"].includes(c)) as (keyof LancamentoLivro)[];
  for (const l of linhas) {
    const o = l as Record<string, unknown>;
    for (const c of campos) {
      const v = o[c];
      if (typeof v !== "string") continue;
      const t = textos.get(v);
      if (t === undefined) textos.set(v, v);
      else o[c] = t;
    }
  }
  return linhas;
}

const noPeriodo = (l: LancamentoLivro, de: string, ate: string, loja?: string) => l.mes >= de && l.mes <= ate && (!loja || l.loja_id === loja);

/** Despesa por mês e linha: o que a tabela do DRE mostra. */
export function somarPorMesELinha(livro: LancamentoLivro[], de: string, ate: string, loja?: string) {
  const m = new Map<string, { mes: string; linha: string; valor: number }>();
  for (const l of livro) {
    if (!noPeriodo(l, de, ate, loja)) continue;
    const chave = `${l.mes}|${l.linha}`;
    const s = m.get(chave);
    if (s) s.valor += l.valor;
    else m.set(chave, { mes: l.mes, linha: l.linha, valor: l.valor });
  }
  return [...m.values()];
}

/** Texto na ordem do Postgres: nulo por último. */
const texto = (a: string | null, b: string | null) => (a === b ? 0 : a === null ? 1 : b === null ? -1 : a < b ? -1 : 1);
const maiorPrimeiro = (a: { valor: number }, b: { valor: number }) => b.valor - a.valor;

/**
 * Tudo que forma uma linha do DRE no período. Totais e página saem do mesmo conjunto, então a soma dos lançamentos é sempre o
 * valor da linha. A máscara dos nomes restritos é feita aqui, no servidor, antes de filtrar, agrupar ou devolver qualquer linha.
 */
export function detalhar(livro: LancamentoLivro[], p: FiltroDetalhe): DetalheLinha {
  const linhas = new Set(p.linhas);
  const ocultar = new Set(p.ocultar);
  const base: LancamentoLivro[] = [];
  for (const l of livro) {
    if (!linhas.has(l.linha) || !noPeriodo(l, p.de, p.ate, p.loja) || (p.mes && l.mes !== p.mes)) continue;
    const v = ocultar.has(l.linha) ? { ...l, fornecedor: null, fornecedor_nome: null, observacao: null, justificativa: null } : l;
    if (!p.fornecedor || v.fornecedor === p.fornecedor) base.push(v);
  }

  const agrupar = (chave: (l: LancamentoLivro) => string | null, rotulo: (l: LancamentoLivro) => string | null): Grupo[] => {
    const m = new Map<string | null, Grupo>();
    for (const l of base) {
      const k = chave(l);
      let g = m.get(k);
      if (!g) m.set(k, (g = { chave: k, rotulo: null, valor: 0, lancamentos: 0 }));
      g.valor += l.valor;
      g.lancamentos++;
      const r = rotulo(l);
      if (r !== null && (g.rotulo === null || r > g.rotulo)) g.rotulo = r;
    }
    return [...m.values()];
  };
  const fornecedores = agrupar((l) => l.fornecedor, (l) => l.fornecedor_nome).sort(maiorPrimeiro);
  const ordenada = base.sort(
    (a, b) =>
      b.valor - a.valor ||
      texto(a.competencia, b.competencia) ||
      a.empresa - b.empresa ||
      texto(a.serie, b.serie) ||
      texto(a.titulo, b.titulo) ||
      texto(a.parcela, b.parcela) ||
      texto(a.linha, b.linha),
  );
  const inicio = (p.pagina - 1) * POR_PAGINA;
  return {
    total: base.length ? base.reduce((s, l) => s + l.valor, 0) : null,
    lancamentos: base.length,
    por_mes: agrupar((l) => l.mes, () => null)
      .sort((a, b) => texto(a.chave, b.chave))
      .map((g) => ({ mes: g.chave!, valor: g.valor, lancamentos: g.lancamentos })),
    por_linha: agrupar((l) => l.linha, () => null)
      .sort(maiorPrimeiro)
      .map((g) => ({ linha: g.chave!, valor: g.valor, lancamentos: g.lancamentos })),
    por_loja: agrupar((l) => l.loja_id, (l) => l.loja_nome).sort(maiorPrimeiro),
    por_fornecedor: fornecedores.slice(0, MAX_FORNECEDORES),
    fornecedores: fornecedores.filter((f) => f.chave !== null).length,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- campos internos do livro não vão para a tela
    pagina: ordenada.slice(inicio, inicio + POR_PAGINA).map(({ mes, loja_id, serie, ...l }) => l),
  };
}
