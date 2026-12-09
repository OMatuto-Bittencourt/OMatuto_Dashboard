"use server";

import { ehAdmin, exigirUsuario } from "@/lib/auth";
import { detalheLinha, vendasDre } from "@/lib/dre";
import type { Grupo, Lancamento } from "@/lib/dre-livro";
import { contextoDre } from "@/lib/dre-pagina";

/** O que o painel lateral da conta busca no servidor. Evolução e subcontas já estão na tabela do navegador. */
export type ResumoConta = {
  /** Quantos lançamentos formam a conta na competência escolhida. */
  lancamentos: number;
  /** Os maiores lançamentos (até 5). Nomes de linhas restritas chegam mascarados. */
  maiores: Lancamento[];
  /** Por fornecedor (contas sem subconta) ou por loja (contas que vêm do PDV), do maior para o menor. */
  composicao: { titulo: string; itens: Grupo[] } | null;
};

const MAX_COMPOSICAO = 6;
const DO_PDV = { vendas: "vendas", taxa_servico: "servico" } as const;

/**
 * Resumo de uma conta para o painel lateral do DRE. Os filtros passam pela mesma validação da tela (mês, loja e linha que
 * não existem são descartados), e a máscara dos nomes restritos é aplicada aqui, antes de qualquer dado sair do servidor.
 */
export async function resumoConta(p: { codigo: string; de: string; ate: string; loja?: string; mes?: string }): Promise<ResumoConta | null> {
  const usuario = await exigirUsuario();
  const ctx = await contextoDre({ de: p.de, ate: p.ate, loja: p.loja });
  if (ctx.situacao !== "ok") return null;
  const { modelo, periodo, filtros } = ctx;
  const linha = modelo.find((l) => l.codigo === p.codigo);
  if (!linha || linha.tipo === "calculada" || linha.tipo === "sem_dado") return null;
  const mes = periodo.some((m) => m.mes === p.mes) ? p.mes : undefined;

  if (linha.codigo in DO_PDV) {
    const campo = DO_PDV[linha.codigo as keyof typeof DO_PDV];
    const porLoja = new Map<string, Grupo>();
    for (const v of await vendasDre(mes ?? filtros.de, mes ?? filtros.ate, filtros.loja)) {
      const g = porLoja.get(v.loja_id) ?? { chave: v.loja_id, rotulo: v.loja_nome, valor: 0, lancamentos: 0 };
      g.valor += v[campo];
      porLoja.set(v.loja_id, g);
    }
    const itens = [...porLoja.values()].filter((g) => g.valor !== 0).sort((a, b) => b.valor - a.valor);
    return { lancamentos: 0, maiores: [], composicao: filtros.loja ? null : { titulo: "Por loja", itens: itens.slice(0, MAX_COMPOSICAO) } };
  }

  const filhos = modelo.filter((l) => l.pai === linha.codigo).map((l) => l.codigo);
  const ocultar = ehAdmin(usuario) ? [] : modelo.filter((l) => l.restrito).map((l) => l.codigo);
  const d = await detalheLinha({ de: filtros.de, ate: filtros.ate, loja: filtros.loja, linhas: [linha.codigo, ...filhos], ocultar, mes, pagina: 1 });
  const fornecedores = d.por_fornecedor.filter((f) => f.chave !== null);
  return {
    lancamentos: d.lancamentos,
    maiores: d.pagina.slice(0, 5),
    // Com subcontas, a composição sai da própria tabela; sem elas, pelos fornecedores identificados (sem os sem nome ou restritos).
    composicao: filhos.length || !fornecedores.length ? null : { titulo: "Por fornecedor", itens: fornecedores.slice(0, MAX_COMPOSICAO) },
  };
}
