/* Cálculo do DRE: funções puras, sem banco e sem React (testadas em tests/dre-calculo.test.mjs). */

export type TipoLinha = "valor" | "calculada" | "sem_dado" | "informativo";

export type LinhaModelo = {
  codigo: string;
  pai: string | null;
  ordem: number;
  nome: string;
  tipo: TipoLinha;
  sinal: -1 | 0 | 1;
  restrito: boolean;
  descricao: string | null;
};

export type ValorMes = { mes: string; linha: string; valor: number };

/** Valores de uma linha, na ordem dos meses pedidos. `null` = sem lançamento (nunca vira zero na tela). */
export type LinhaDre = LinhaModelo & {
  valores: (number | null)[];
  total: number | null;
  filhos: LinhaDre[];
  /** Linha calculada que ainda depende de linha sem dado: o resultado é parcial. */
  parcial: boolean;
};

const somar = (vs: (number | null)[]): number | null => {
  const com = vs.filter((v): v is number => v !== null);
  return com.length ? com.reduce((s, v) => s + v, 0) : null;
};

/**
 * Monta o DRE na ordem do modelo.
 * - Linha com subcategorias = soma delas (mais o que estiver lançado direto nela).
 * - Linha calculada = soma de (valor × sinal) das linhas principais acima dela.
 * - Se nada foi lançado entre uma linha calculada e a anterior, ela não é apurada (`null`): repetir o número
 *   de cima daria, por exemplo, um "Resultado líquido" igual ao EBITDA só porque faltam IRPJ e depreciação.
 */
export function montarDre(modelo: LinhaModelo[], valores: ValorMes[], meses: string[]): LinhaDre[] {
  const porChave = new Map<string, number>();
  for (const v of valores) porChave.set(`${v.linha}|${v.mes}`, (porChave.get(`${v.linha}|${v.mes}`) ?? 0) + v.valor);

  const ordenado = [...modelo].sort((a, b) => a.ordem - b.ordem);
  const montar = (l: LinhaModelo): LinhaDre => {
    const filhos = ordenado.filter((f) => f.pai === l.codigo).map(montar);
    const doMes = meses.map((m, i) => somar([porChave.get(`${l.codigo}|${m}`) ?? null, ...filhos.map((f) => f.valores[i])]));
    return { ...l, filhos, valores: doMes, total: somar(doMes), parcial: false };
  };
  const linhas = ordenado.filter((l) => l.pai === null).map(montar);

  const acumulado: number[] = meses.map(() => 0);
  const houve: boolean[] = meses.map(() => false); // algo lançado desde a última linha calculada
  let falta = false;
  for (const l of linhas) {
    if (l.tipo === "sem_dado") falta = true;
    if (l.tipo === "calculada") {
      l.valores = meses.map((_, i) => (houve[i] ? acumulado[i] : null));
      l.total = somar(l.valores);
      l.parcial = falta;
      houve.fill(false);
    } else if (l.tipo === "valor") {
      l.valores.forEach((v, i) => {
        if (v === null) return;
        acumulado[i] += v * l.sinal;
        houve[i] = true;
      });
    }
  }
  return linhas;
}

export const acharLinha = (linhas: LinhaDre[], codigo: string): LinhaDre | undefined => {
  for (const l of linhas) {
    if (l.codigo === codigo) return l;
    const f = acharLinha(l.filhos, codigo);
    if (f) return f;
  }
  return undefined;
};

/** Análise vertical: linha ÷ vendas do mesmo período. Sem venda, não há percentual. */
export const participacao = (valor: number | null, vendas: number | null): number | null =>
  valor === null || !vendas || vendas <= 0 ? null : valor / vendas;

/** Análise horizontal: variação contra o mês anterior. Sem base (ou base zero), não há variação. */
export const variacao = (atual: number | null, anterior: number | null): number | null =>
  atual === null || anterior === null || anterior === 0 ? null : (atual - anterior) / Math.abs(anterior);

/* ---------- Período e filtros da URL ---------- */

export type Analise = "vertical" | "horizontal";
export type FiltrosDre = { de: string; ate: string; loja?: string; abertas: string[]; analise: Analise };
export type ParamsDre = Partial<Record<"de" | "ate" | "loja" | "abertas" | "analise", string | string[]>>;

const RE_MES = /^\d{4}-(0[1-9]|1[0-2])$/;
const texto = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/** Período padrão: os últimos 4 meses completos; sem nenhum completo, o último mês com venda. */
export function periodoPadrao(meses: { mes: string; completo: boolean }[]): { de: string; ate: string } | null {
  if (!meses.length) return null;
  const completos = meses.filter((m) => m.completo).slice(-4);
  const base = completos.length ? completos : meses.slice(-1);
  return { de: base[0].mes, ate: base[base.length - 1].mes };
}

/** Lê os filtros da URL e descarta o que não existir (mês sem venda, loja desconhecida, linha que não é do modelo). */
export function lerFiltros(
  sp: ParamsDre,
  meses: { mes: string; completo: boolean }[],
  lojas: string[],
  linhas: string[],
): FiltrosDre | null {
  const padrao = periodoPadrao(meses);
  if (!padrao) return null;
  const existe = (m: string) => RE_MES.test(m) && meses.some((x) => x.mes === m);
  let de = existe(texto(sp.de)) ? texto(sp.de) : "";
  let ate = existe(texto(sp.ate)) ? texto(sp.ate) : "";
  if (!de && !ate) ({ de, ate } = padrao);
  else if (!de) de = padrao.de <= ate ? padrao.de : ate;
  else if (!ate) ate = padrao.ate >= de ? padrao.ate : de;
  if (de > ate) [de, ate] = [ate, de];
  const loja = texto(sp.loja);
  return {
    de,
    ate,
    loja: lojas.includes(loja) ? loja : undefined,
    abertas: [...new Set(texto(sp.abertas).split(","))].filter((c) => linhas.includes(c)),
    analise: texto(sp.analise) === "horizontal" ? "horizontal" : "vertical",
  };
}

/** Monta o link mantendo os filtros. `extra` acrescenta parâmetros próprios da tela de detalhe. */
export function urlDre(base: string, f: FiltrosDre, extra: Record<string, string | number | undefined> = {}): string {
  const q = new URLSearchParams({ de: f.de, ate: f.ate });
  if (f.loja) q.set("loja", f.loja);
  if (f.abertas.length) q.set("abertas", f.abertas.join(","));
  if (f.analise !== "vertical") q.set("analise", f.analise);
  for (const [k, v] of Object.entries(extra)) if (v !== undefined && v !== "") q.set(k, String(v));
  return `${base}?${q.toString()}`;
}

/** Referência do cliente (reunião): CMV até 35% das vendas. */
export const META_CMV = 0.35;

/* ---------- Folha: Everest x TOTVS ---------- */

/** Itens da folha que existem nos dois sistemas e em qual linha do DRE cada um está. */
export const ITENS_FOLHA = [
  { item: "salarios", nome: "Salários e adiantamentos", linha: "folha_salarios" },
  { item: "pensao", nome: "Pensão alimentícia", linha: "folha_salarios" },
  { item: "ferias", nome: "Férias", linha: "folha_rescisoes" },
  { item: "rescisoes", nome: "Rescisões", linha: "folha_rescisoes" },
  { item: "decimo", nome: "13º salário", linha: "folha_rescisoes" },
] as const;
export type ItemFolha = (typeof ITENS_FOLHA)[number]["item"];

/** Itens que a tela de uma linha compara: todos na Folha, só os da própria linha nas subcategorias. */
export const itensDaLinha = (codigo: string): ItemFolha[] => ITENS_FOLHA.filter((i) => codigo === "folha" || i.linha === codigo).map((i) => i.item);

/** Arredondamento de centavos entre os sistemas não é diferença. */
export const TOLERANCIA_FOLHA = 1;
export const folhaBate = (everest: number, totvs: number) => Math.abs(everest - totvs) < TOLERANCIA_FOLHA;

export type ParFolha = { mes: string; loja_id: string; loja_nome: string; item: ItemFolha; everest: number; totvs: number };
export type SomaFolha = { chave: string; nome: string; everest: number; totvs: number; iguais: number; comparacoes: number };

/**
 * Soma a comparação por item ou por loja. `iguais` conta cada mês, loja e item em separado: uma diferença para mais numa loja
 * não esconde a diferença para menos em outra.
 */
export function somarFolha(pares: ParFolha[], por: "item" | "loja_id"): SomaFolha[] {
  const m = new Map<string, SomaFolha>();
  for (const p of pares) {
    const chave = p[por];
    const s = m.get(chave) ?? {
      chave,
      nome: por === "item" ? ITENS_FOLHA.find((i) => i.item === p.item)!.nome : p.loja_nome,
      everest: 0,
      totvs: 0,
      iguais: 0,
      comparacoes: 0,
    };
    s.everest += p.everest;
    s.totvs += p.totvs;
    s.comparacoes++;
    if (folhaBate(p.everest, p.totvs)) s.iguais++;
    m.set(chave, s);
  }
  return [...m.values()];
}

/* ---------- Folha da Visão geral ---------- */

/** Folha do Everest de uma loja no mês (a linha "Folha de pagamento" do DRE) e o faturamento do PDV da mesma loja. */
export type FolhaLoja = { mes: string; loja_id: string; folha: number; faturamento: number };

/** Folha por loja de um mês já fechado no Everest. `null` = mês sem Everest completo: vale a folha parcial do TOTVS. */
export function folhaDoMes(everest: FolhaLoja[], mes: string): Map<string, number> | null {
  const m = new Map(everest.filter((f) => f.mes === mes).map((f) => [f.loja_id, f.folha]));
  return m.size ? m : null;
}

type SerieFolha = { mes: string; custo_folha: number; fat_com_folha: number };

/**
 * Troca a folha parcial do TOTVS pela do Everest nos meses fechados e diz de onde veio cada mês.
 * `fat_equipe` continua sendo o faturamento das lojas com funcionários no TOTVS: é a base do faturamento por funcionário.
 */
export function serieComFolha<T extends SerieFolha>(serie: T[], everest: FolhaLoja[]): (T & { fonte: "everest" | "totvs"; fat_equipe: number })[] {
  return serie.map((s) => {
    const doMes = everest.filter((f) => f.mes === s.mes);
    if (!doMes.length) return { ...s, fat_equipe: s.fat_com_folha, fonte: "totvs" as const };
    const comVenda = doMes.filter((f) => f.faturamento > 0);
    return {
      ...s,
      fat_equipe: s.fat_com_folha,
      custo_folha: comVenda.reduce((t, f) => t + f.folha, 0),
      fat_com_folha: comVenda.reduce((t, f) => t + f.faturamento, 0),
      fonte: "everest" as const,
    };
  });
}

/* ---------- Vendas por canal ---------- */

export type VendaCanal = { mes: string; loja_id: string; canal: string; valor: number };
export type TaxaIfood = { mes: string; loja_id: string | null; valor: number };

/** Nome do canal no PDV (Colibri e 3S) para o delivery. */
export const CANAL_DELIVERY = "Entrega";
export const SEM_CANAL = "sem-canal";

/**
 * Total de cada canal, do maior para o menor. O que a venda do mês tem e os canais não explicam vira a fatia `SEM_CANAL`, para a soma
 * ser sempre igual à linha Vendas. Pode ser negativa.
 */
export function somarCanais(canais: VendaCanal[], vendas: number): { canal: string; valor: number }[] {
  const m = new Map<string, number>();
  for (const c of canais) m.set(c.canal, (m.get(c.canal) ?? 0) + c.valor);
  const fatias = [...m].filter(([, v]) => Math.abs(v) >= 0.005).map(([canal, valor]) => ({ canal, valor })).sort((a, b) => b.valor - a.valor);
  const resto = vendas - fatias.reduce((s, f) => s + f.valor, 0);
  return Math.abs(resto) >= 0.01 ? [...fatias, { canal: SEM_CANAL, valor: resto }] : fatias;
}

/** `taxa` é null quando nada foi lançado: falta de dado, não taxa zero. */
export type DeliveryTaxa = { chave: string; delivery: number; taxa: number | null };

/** Venda do delivery ao lado da taxa do iFood, por mês ou por loja. */
export function deliveryComTaxa(canais: VendaCanal[], taxas: TaxaIfood[], por: "mes" | "loja_id"): DeliveryTaxa[] {
  const m = new Map<string, DeliveryTaxa>();
  const linha = (chave: string) => m.get(chave) ?? m.set(chave, { chave, delivery: 0, taxa: null }).get(chave)!;
  for (const c of canais) if (c.canal === CANAL_DELIVERY && c.valor !== 0) linha(c[por]).delivery += c.valor;
  for (const t of taxas) {
    const l = linha(t[por] ?? "");
    l.taxa = (l.taxa ?? 0) + t.valor;
  }
  return [...m.values()].sort((a, b) => (por === "mes" ? a.chave.localeCompare(b.chave) : b.delivery - a.delivery));
}
