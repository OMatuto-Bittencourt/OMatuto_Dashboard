"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import DataTable, { type Coluna } from "@/components/ui/DataTable";
import Paginacao from "@/components/ui/Paginacao";
import { cn } from "@/lib/cn";
import type { Lancamento } from "@/lib/dre-livro";
import { fmtBRL2, fmtData, fmtInt } from "@/lib/format";

export type LancamentoTela = Lancamento & { linha_nome: string; oculto: boolean; hrefNota?: string };

type Props = {
  linhas: LancamentoTela[];
  total: number;
  pagina: number;
  porPagina: number;
  /** URL da tela sem `pagina` (já com todos os filtros). */
  url: string;
};

const ORIGEM = { nota: "Nota de compra", financeiro: "Financeiro", taxa: "Taxa retida" } as const;

function Documento({ l }: { l: LancamentoTela }) {
  const texto = l.origem === "nota" ? `Nota ${l.nota}` : `Título ${l.titulo}`;
  return (
    <span className="grid">
      {l.hrefNota ? (
        <Link prefetch={false} href={l.hrefNota} className="font-medium text-foreground underline decoration-muted-foreground/50 underline-offset-3 hover:decoration-current">
          {texto}
        </Link>
      ) : (
        <span className="font-medium">{texto}</span>
      )}
      <span className="text-xs text-foreground-suave">
        {ORIGEM[l.origem]} · parcela {l.parcela}
      </span>
    </span>
  );
}

const Valor = ({ l }: { l: LancamentoTela }) => (
  <span className="grid justify-items-end">
    <b className="whitespace-nowrap font-semibold">{fmtBRL2(l.valor)}</b>
    {Math.abs(l.valor - l.valor_titulo) >= 0.01 && <span className="whitespace-nowrap text-xs text-foreground-suave">de {fmtBRL2(l.valor_titulo)}</span>}
  </span>
);

const fornecedor = (l: LancamentoTela) => (l.oculto ? <i className="text-muted-foreground">restrito a administradores</i> : (l.fornecedor_nome ?? "–"));

export default function TabelaLancamentos({ linhas, total, pagina, porPagina, url }: Props) {
  const router = useRouter();
  const [carregando, iniciar] = useTransition();
  const colunas: Coluna<LancamentoTela>[] = [
    { id: "comp", titulo: "Competência", celula: (l) => fmtData(l.competencia), classe: "whitespace-nowrap" },
    {
      id: "loja",
      titulo: "Loja",
      celula: (l) => (
        <span className="grid">
          <span>{l.loja_nome ?? "Sem loja"}</span>
          <span className="text-xs text-foreground-suave">{l.empresa_nome ?? `empresa ${l.empresa}`}</span>
        </span>
      ),
    },
    { id: "forn", titulo: "Fornecedor", celula: fornecedor, classe: "max-w-56" },
    { id: "doc", titulo: "Documento", celula: (l) => <Documento l={l} />, classe: "whitespace-nowrap" },
    {
      id: "linha",
      titulo: "Classificação",
      celula: (l) => (
        <span className="grid" title={l.justificativa ?? undefined}>
          <span>{l.linha_nome}</span>
          <span className="line-clamp-2 max-w-52 text-xs text-foreground-suave">regra: {l.regra}</span>
        </span>
      ),
    },
    {
      id: "obs",
      titulo: "Observação e situação",
      celula: (l) => (
        <span className="grid max-w-64">
          {l.observacao && <span className="line-clamp-2 break-words" title={l.observacao}>{l.observacao}</span>}
          <span className="text-xs text-foreground-suave">
            {l.situacao.toLowerCase()}
            {l.pagamento ? ` em ${fmtData(l.pagamento)}` : l.vencimento ? ` · vence ${fmtData(l.vencimento)}` : ""}
          </span>
        </span>
      ),
    },
    { id: "valor", titulo: "Valor", alinhar: "direita", celula: (l) => <Valor l={l} /> },
  ];
  const paginas = Math.max(1, Math.ceil(total / porPagina));
  return (
    <div className={cn("transition-opacity", carregando && "opacity-50")} aria-busy={carregando}>
      <DataTable
        semCard
        paginacao={false}
        porPagina={porPagina}
        linhas={linhas}
        colunas={colunas}
        chave={(l) => [l.origem, l.empresa, l.fornecedor, l.titulo, l.parcela, l.linha, linhas.indexOf(l)].join("|")}
        vazio="Sem lançamentos no período."
        cartaoMobile={(l) => ({
          cabecalho: (
            <div className="flex items-start justify-between gap-3 text-sm">
              <span className="min-w-0 font-semibold">{fornecedor(l)}</span>
              <Valor l={l} />
            </div>
          ),
          corpo: (
            <div className="grid gap-1.5 text-sm">
              <span className="text-foreground-suave">
                {fmtData(l.competencia)} · {l.loja_nome ?? "Sem loja"}
              </span>
              <Documento l={l} />
              <span>{l.linha_nome}</span>
              {l.observacao && <span className="break-words text-xs text-foreground-suave">{l.observacao}</span>}
            </div>
          ),
        })}
      />
      {total > 0 && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 text-sm text-foreground-suave">
          <span>
            Mostrando {fmtInt((pagina - 1) * porPagina + 1)}–{fmtInt(Math.min(pagina * porPagina, total))} de {fmtInt(total)} {total === 1 ? "lançamento" : "lançamentos, do maior para o menor"}
          </span>
          <Paginacao pagina={pagina} total={paginas} aoMudar={(n) => iniciar(() => router.push(`${url}&pagina=${n}`, { scroll: false }))} />
        </div>
      )}
    </div>
  );
}
