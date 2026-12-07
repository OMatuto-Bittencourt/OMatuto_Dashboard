"use client";

import DataTable, { type Coluna } from "@/components/ui/DataTable";
import type { ItemNota } from "@/lib/dre";
import { fmtBRL2 } from "@/lib/format";

type Item = ItemNota & { linha_nome: string };
const qtd = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });
const quantidade = (i: Item) => (i.quantidade === null ? "–" : `${qtd.format(i.quantidade)} ${i.um ?? ""}`.trim());

export default function TabelaItensNota({ itens }: { itens: Item[] }) {
  const colunas: Coluna<Item>[] = [
    { id: "item", titulo: "Código", ordenar: (i) => i.item, celula: (i) => i.item },
    { id: "desc", titulo: "Item", ordenar: (i) => i.descricao, celula: (i) => <span className="font-medium">{i.descricao}</span> },
    { id: "qtd", titulo: "Quantidade", alinhar: "direita", celula: quantidade, classe: "whitespace-nowrap" },
    { id: "linha", titulo: "Linha do DRE", ordenar: (i) => i.linha_nome, celula: (i) => i.linha_nome },
    { id: "regra", titulo: "Regra", celula: (i) => <span className="text-foreground-suave">{i.regra}</span> },
    { id: "valor", titulo: "Valor", alinhar: "direita", ordenar: (i) => i.valor, celula: (i) => fmtBRL2(i.valor), classe: "whitespace-nowrap" },
  ];
  return (
    <DataTable
      semCard
      paginacao={itens.length > 25}
      porPagina={25}
      linhas={itens}
      colunas={colunas}
      chave={(i) => String(i.seq)}
      nomeItens={["item", "itens"]}
      cartaoMobile={(i) => ({
        cabecalho: (
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 font-semibold">{i.descricao}</span>
            <b className="shrink-0 tabular-nums">{fmtBRL2(i.valor)}</b>
          </div>
        ),
        corpo: (
          <span className="text-sm text-foreground-suave">
            {quantidade(i)} · {i.linha_nome} ({i.regra})
          </span>
        ),
      })}
    />
  );
}
