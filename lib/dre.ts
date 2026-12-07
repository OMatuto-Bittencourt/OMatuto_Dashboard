import "server-only";
import type { QueryResultRow } from "pg";
import { query as consultar } from "./db";
import { compactar, detalhar, somarPorMesELinha, type DetalheLinha, type FiltroDetalhe, type LancamentoLivro } from "./dre-livro";
import { ITENS_FOLHA, type FolhaLoja, type ItemFolha, type LinhaModelo, type ParFolha, type TaxaIfood, type ValorMes, type VendaCanal } from "./dre-calculo";
import { SCHEMA_PAINEL as S } from "./queries";

/* Consultas do DRE. Regime de competência; as regras estão nas views de supabase/dre.sql (ver docs/DRE.md). */

const VALIDADE_MS = 5 * 60_000;
/** Depois de vencida, a resposta ainda serve por este tempo, enquanto a nova é buscada em segundo plano. */
const TOLERANCIA_MS = 55 * 60_000;
const MAX_GUARDADAS = 200;

type Guardada = { em: number; dados: Promise<unknown>; renovando?: boolean };
type Livro = { assinatura: string; dados: Promise<unknown>; proximo?: string };
declare global {
  // No globalThis para ser uma só entre as telas e sobreviver à recompilação do `next dev` (mesmo motivo do pool em lib/db.ts).
  // eslint-disable-next-line no-var
  var __dreMemoria: { consultas: Map<string, Guardada>; livros: Map<string, Livro> } | undefined;
}
const memoria = () => (globalThis.__dreMemoria ??= { consultas: new Map(), livros: new Map() });

/**
 * Consulta guardada na memória do servidor. Por 5 minutos responde direto; até 1 hora responde com a última e renova em segundo
 * plano, sem ninguém esperar. A chave tem o SQL e todos os parâmetros. Erro não fica guardado.
 */
function query<T extends QueryResultRow>(sql: string, params: unknown[] = [], validade = VALIDADE_MS, tolerancia = TOLERANCIA_MS): Promise<T[]> {
  const { consultas } = memoria();
  const chave = JSON.stringify([sql, params]);
  const buscar = () => {
    if (!consultas.has(chave) && consultas.size >= MAX_GUARDADAS) consultas.delete(consultas.keys().next().value!);
    const nova: Guardada = { em: Date.now(), dados: consultar<T>(sql, params) };
    return nova;
  };
  const g = consultas.get(chave);
  const idade = g ? Date.now() - g.em : Infinity;
  if (g && idade < validade + tolerancia) {
    if (idade >= validade && !g.renovando) {
      g.renovando = true;
      const nova = buscar();
      nova.dados.then(
        () => consultas.set(chave, nova),
        () => (g.renovando = false),
      );
    }
    return g.dados as Promise<T[]>;
  }
  const nova = buscar();
  consultas.set(chave, nova);
  nova.dados.catch(() => consultas.get(chave) === nova && consultas.delete(chave));
  return nova.dados as Promise<T[]>;
}

/* ---------- Livro: todos os lançamentos, lidos uma vez por carga ---------- */

/** Muda quando há carga nova do Everest ou alteração no de-para ou nas lojas das empresas. Consulta leve, conferida a cada minuto. */
async function assinaturaLivro(): Promise<string> {
  const [r] = await query<{ a: string }>(
    `select concat_ws('|',
       (select concat(count(*), '/', max(id), '/', max(concluido_em)) from everest_matuto.ingestoes),
       (select md5(string_agg(concat_ws(':', tipo_regra, chave, linha, justificativa, vigente_de, vigente_ate), ';' order by tipo_regra, chave, vigente_de)) from ${S}.dre_depara),
       (select md5(string_agg(concat_ws(':', empresa, loja_id, fantasia), ';' order by empresa)) from everest_matuto.empresas),
       (select md5(string_agg(concat_ws(':', loja_id, nome), ';' order by loja_id)) from ${S}.vw_lojas)) as a`,
    [],
    60_000,
    0,
  );
  return r.a;
}

/**
 * Resultado que só depende das cargas do Everest e do de-para: fica guardado até a assinatura mudar. Quando muda, quem está na tela
 * recebe o anterior e o novo é lido em segundo plano.
 */
async function porCarga<T>(nome: string, ler: () => Promise<T>): Promise<T> {
  const livros = memoria().livros as Map<string, Livro & { dados: Promise<T> }>;
  const assinatura = await assinaturaLivro();
  const atual = livros.get(nome);
  if (atual?.assinatura === assinatura) return atual.dados;
  if (atual) {
    if (atual.proximo !== assinatura) {
      atual.proximo = assinatura;
      const dados = ler();
      dados.then(
        () => livros.set(nome, { assinatura, dados }),
        () => (atual.proximo = undefined),
      );
    }
    return atual.dados;
  }
  const novo = { assinatura, dados: ler() };
  livros.set(nome, novo);
  novo.dados.catch(() => livros.get(nome) === novo && livros.delete(nome));
  return novo.dados;
}

const SQL_LIVRO = `
  select v.origem, to_char(v.d_competencia, 'YYYY-MM-DD') as competencia, to_char(v.competencia, 'YYYY-MM') as mes,
         v.loja_id, l.nome as loja_nome, v.empresa, v.empresa_nome, v.linha, v.fornecedor, v.fornecedor_nome,
         v.serie, v.titulo, v.parcela, v.nota, v.situacao,
         to_char(v.d_vencimento, 'YYYY-MM-DD') as vencimento, to_char(v.d_liquidacao, 'YYYY-MM-DD') as pagamento,
         nullif(btrim(v.observacao), '') as observacao, v.valor_titulo::float8 as valor_titulo, v.valor::float8 as valor, v.regra, v.justificativa
  from ${S}.vw_dre_lancamentos v left join ${S}.vw_lojas l on l.loja_id = v.loja_id`;

/** Todos os lançamentos do DRE. Trocar mês, loja ou linha só filtra o que já está aqui. */
export const livroDre = (): Promise<LancamentoLivro[]> => porCarga(SQL_LIVRO, () => consultar<LancamentoLivro>(SQL_LIVRO).then(compactar));

/** true quando as tabelas/views do DRE ainda não existem no banco (falta rodar supabase/dre.sql). */
export const faltaScript = (e: unknown) => ["42P01", "3F000"].includes((e as { code?: string })?.code ?? "");

const PERIODO = `competencia between to_date($1, 'YYYY-MM') and to_date($2, 'YYYY-MM') and ($3::text is null or loja_id = $3)`;

export type MesDre = { mes: string; completo: boolean; lancado_ate: string | null };

/** Meses com venda, do mais antigo ao mais recente, e se o contas a pagar de cada um já está completo. */
export async function mesesDre(): Promise<MesDre[]> {
  return query<MesDre>(`
    select to_char(competencia, 'YYYY-MM') as mes, coalesce(completo, false) as completo, to_char(lancado_ate, 'YYYY-MM-DD') as lancado_ate
    from ${S}.vw_dre_cobertura order by competencia`);
}

export async function linhasDre(): Promise<LinhaModelo[]> {
  return query<LinhaModelo>(`select codigo, pai, ordem, nome, tipo, sinal::int as sinal, restrito, descricao from ${S}.dre_linhas order by ordem`);
}

/** Valor por mês e linha: as despesas do livro mais as vendas e a taxa de serviço do PDV. */
export async function valoresDre(de: string, ate: string, loja?: string): Promise<ValorMes[]> {
  const [livro, vendas] = await Promise.all([livroDre(), vendasDre(de, ate, loja)]);
  const pdv = new Map<string, ValorMes>();
  for (const v of vendas)
    for (const [linha, valor] of [["vendas", v.vendas], ["taxa_servico", v.servico]] as const) {
      if (valor === 0) continue;
      const s = pdv.get(`${v.mes}|${linha}`);
      if (s) s.valor += valor;
      else pdv.set(`${v.mes}|${linha}`, { mes: v.mes, linha, valor });
    }
  return [...somarPorMesELinha(livro, de, ate, loja), ...pdv.values()];
}

export type VendaMesLoja = { mes: string; loja_id: string; loja_nome: string; vendas: number; servico: number };

/** Vendas por mês e loja: base dos percentuais e detalhe das linhas que vêm do PDV. */
export async function vendasDre(de: string, ate: string, loja?: string): Promise<VendaMesLoja[]> {
  const todas = await query<VendaMesLoja>(`
    select to_char(f.competencia, 'YYYY-MM') as mes, f.loja_id, l.nome as loja_nome,
           coalesce(f.total_real, 0)::float8 as vendas, coalesce(f.servico, 0)::float8 as servico
    from ${S}.vw_fat_mensal_loja f join ${S}.vw_lojas l using (loja_id)`);
  return todas.filter((v) => v.mes >= de && v.mes <= ate && (!loja || v.loja_id === loja));
}

/**
 * Vendas do DRE por canal, sem a taxa de serviço. O Colibri informa o canal com o serviço junto, por isso ele é descontado aqui
 * (a soma por canal é igual ao serviço do mês). No 3S o canal já vem sem a gorjeta.
 */
export async function canaisDre(de: string, ate: string, loja?: string): Promise<VendaCanal[]> {
  const todos = await query<VendaCanal>(`
    select to_char(c.data, 'YYYY-MM') as mes, c.loja_id, c.canal, sum(c.valor)::float8 as valor
    from (
      select data, loja_id, modo_venda as canal, faturamento as valor from ${S}.vw_modo_venda_diario
      union all
      select r.inicio, k.loja_id, r.dados->>'nomeModoVenda', -coalesce((r.dados->>'servico')::numeric, 0)
      from colibri_matuto.relatorio_linhas r join ${S}.vw_loja_chaves k on k.chave = r.dados->>'lojaNome'
      where r.relatorio = 'faturamento_modo_venda'
    ) c
    where c.loja_id is not null
    group by 1, 2, 3`);
  return todos.filter((c) => c.mes >= de && c.mes <= ate && (!loja || c.loja_id === loja));
}

/** Taxa do iFood lançada no DRE, por mês e loja. */
export async function taxaIfoodDre(de: string, ate: string, loja?: string): Promise<TaxaIfood[]> {
  const m = new Map<string, TaxaIfood>();
  for (const l of await livroDre()) {
    if (l.linha !== "fin_ifood" || l.mes < de || l.mes > ate || (loja && l.loja_id !== loja)) continue;
    const chave = `${l.mes}|${l.loja_id}`;
    const t = m.get(chave);
    if (t) t.valor += l.valor;
    else m.set(chave, { mes: l.mes, loja_id: l.loja_id, valor: l.valor });
  }
  return [...m.values()];
}

/* ---------- Detalhe de uma linha ---------- */

export const detalheLinha = async (p: FiltroDetalhe): Promise<DetalheLinha> => detalhar(await livroDre(), p);

/* ---------- Nota de compra aberta nos itens ---------- */

export type ItemNota = {
  seq: number;
  item: string;
  descricao: string;
  um: string | null;
  quantidade: number | null;
  valor: number;
  linha: string;
  regra: string;
};
export type ParteNota = LancamentoLivro;

export async function notaDre(empresa: number, fornecedor: string, nota: string): Promise<{ itens: ItemNota[]; partes: ParteNota[] }> {
  const [itens, partes] = await Promise.all([
    query<ItemNota>(
      `select seq, item, descricao, um, quantidade::float8 as quantidade, valor::float8 as valor, linha, regra
       from ${S}.vw_dre_itens_nota where empresa = $1 and fornecedor = $2 and nota = $3 order by valor desc, seq`,
      [empresa, fornecedor, nota],
    ),
    livroDre().then((livro) =>
      livro
        .filter((l) => l.origem === "nota" && l.empresa === empresa && l.fornecedor === fornecedor && l.nota === nota)
        .sort((a, b) => (a.parcela < b.parcela ? -1 : a.parcela > b.parcela ? 1 : b.valor - a.valor)),
    ),
  ]);
  return { itens, partes };
}

/* ---------- Folha: Everest x TOTVS ---------- */

/** Comparação por mês, loja e item, só nos meses fechados no Everest e com a folha do TOTVS carregada. */
export async function conciliacaoFolha(de: string, ate: string, loja: string | undefined, itens: ItemFolha[]): Promise<ParFolha[]> {
  const todos = await query<ParFolha>(`
    select to_char(c.competencia, 'YYYY-MM') as mes, c.loja_id, l.nome as loja_nome, c.item, c.everest::float8 as everest, c.totvs::float8 as totvs
    from ${S}.vw_dre_folha_conciliacao c
    join ${S}.vw_dre_cobertura m on m.competencia = c.competencia and m.completo
    join ${S}.vw_lojas l on l.loja_id = c.loja_id
    order by 1, 3, 4`);
  return todos.filter((p) => p.mes >= de && p.mes <= ate && (!loja || p.loja_id === loja) && itens.includes(p.item));
}

/** Lê antes da hora o que demora no DRE. Falha aqui não afeta ninguém: a tela tenta de novo quando for aberta. */
export async function aquecerDre(): Promise<void> {
  await Promise.allSettled([livroDre(), conciliacaoFolha("", "", undefined, [])]);
}

/** Folha completa por loja (a mesma linha "Folha de pagamento" do DRE) nos meses já fechados no Everest. */
export async function folhaEverest(): Promise<FolhaLoja[]> {
  return query<FolhaLoja>(`
    select to_char(x.competencia, 'YYYY-MM') as mes, x.loja_id, x.folha::float8 as folha, coalesce(f.faturamento, 0)::float8 as faturamento
    from (select v.competencia, v.loja_id, sum(v.valor) as folha
          from ${S}.vw_dre_lancamentos v
          join ${S}.vw_dre_cobertura m on m.competencia = v.competencia and m.completo
          where v.origem in ('nota', 'financeiro') and v.loja_id is not null
            and v.linha in (select codigo from ${S}.dre_linhas where codigo = 'folha' or pai = 'folha')
          group by 1, 2) x
    left join ${S}.vw_loja_fat_folha_mensal f on f.competencia = x.competencia and f.loja_id = x.loja_id`);
}

export type Funcionario = {
  loja_nome: string | null;
  codcoligada: number;
  chapa: string;
  nome: string | null;
  funcao: string | null;
  socio: boolean;
  meses: string[];
  total: number;
} & Record<ItemFolha, number>;

/** Folha do TOTVS por pessoa das lojas. Dado pessoal: consulta direta, nada fica guardado na memória. Só o perfil master chama. */
export async function funcionariosDre(de: string, ate: string, loja: string | undefined, itens: ItemFolha[]): Promise<Funcionario[]> {
  return consultar<Funcionario>(
    `select l.nome as loja_nome, f.codcoligada, f.chapa, max(f.nome) as nome, max(f.funcao) as funcao, f.socio,
            array_agg(distinct to_char(f.competencia, 'YYYY-MM')) as meses,
            ${ITENS_FOLHA.map((i) => `coalesce(sum(f.valor) filter (where f.item = '${i.item}'), 0)::float8 as ${i.item}`).join(", ")},
            sum(f.valor)::float8 as total
     from ${S}.vw_dre_folha_rm f join ${S}.vw_lojas l on l.loja_id = f.loja_id
     where ${PERIODO.replace("competencia between", "f.competencia between").replace("loja_id = $3", "f.loja_id = $3")} and f.item = any($4::text[])
     group by l.nome, f.codcoligada, f.chapa, f.socio order by total desc`,
    [de, ate, loja ?? null, itens],
  );
}
