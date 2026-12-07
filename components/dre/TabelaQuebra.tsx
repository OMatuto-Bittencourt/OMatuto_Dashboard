"use client";

import Link from "next/link";
import BarraPercentual from "@/components/ui/BarraPercentual";
import DataTable, { type Coluna } from "@/components/ui/DataTable";
import { fmtBRL, fmtInt, fmtPct } from "@/lib/format";

/** Uma fatia do total da linha (subcategoria, loja ou fornecedor). `pctVenda` só quando há venda da mesma base. */
export type Quebra = { id: string; rotulo: string; valor: number; lancamentos?: number; pctVenda?: number | null; href?: string };

type Props = { itens: Quebra[]; total: number; rotulo: string; nomeItens: [string, string]; nota?: string };

export default function TabelaQuebra({ itens, total, rotulo, nomeItens, nota }: Props) {
  const max = Math.max(1, ...itens.map((i) => i.valor));
  const comLanc = itens.some((i) => i.lancamentos !== undefined);
  const comVenda = itens.some((i) => i.pctVenda != null);
  const nome = (i: Quebra) =>
    i.href ? (
      <Link prefetch={false} href={i.href} className="font-medium text-foreground underline decoration-muted-foreground/50 underline-offset-3 hover:decoration-current">
        {i.rotulo}
      </Link>
    ) : (
      <span className="font-medium">{i.rotulo}</span>
    );
  const colunas: Coluna<Quebra>[] = [
    { id: "rotulo", titulo: rotulo, ordenar: (i) => i.rotulo, celula: nome },
    { id: "valor", titulo: "Valor", alinhar: "direita", ordenar: (i) => i.valor, celula: (i) => fmtBRL(i.valor), classe: "whitespace-nowrap" },
    {
      id: "part",
      titulo: "Participação",
      alinhar: "direita",
      ordenar: (i) => i.valor,
      celula: (i) => <BarraPercentual texto={total > 0 ? fmtPct(i.valor / total) : "–"} fracao={i.valor / max} />,
    },
    ...(comVenda
      ? [{ id: "venda", titulo: "% da venda", alinhar: "direita", ordenar: (i) => i.pctVenda, celula: (i) => fmtPct(i.pctVenda) } satisfies Coluna<Quebra>]
      : []),
    ...(comLanc
      ? [{ id: "lanc", titulo: "Lançamentos", alinhar: "direita", ordenar: (i) => i.lancamentos, celula: (i) => fmtInt(i.lancamentos) } satisfies Coluna<Quebra>]
      : []),
  ];
  return (
    <DataTable
      semCard
      linhas={itens}
      colunas={colunas}
      chave={(i) => i.id}
      ordemInicial={{ coluna: "valor", direcao: "desc" }}
      porPagina={10}
      paginacao={itens.length > 10}
      nomeItens={nomeItens}
      busca={itens.length > 10 ? { placeholder: `Buscar ${nomeItens[0]}…`, texto: (i) => i.rotulo } : undefined}
      vazio="Sem lançamentos no período."
      rodape={nota}
      cartaoMobile={(i) => ({
        cabecalho: (
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0">{nome(i)}</span>
            <b className="shrink-0 tabular-nums">{fmtBRL(i.valor)}</b>
          </div>
        ),
        corpo: <BarraPercentual larga texto={total > 0 ? fmtPct(i.valor / total) : "–"} fracao={i.valor / max} />,
      })}
    />
  );
}
