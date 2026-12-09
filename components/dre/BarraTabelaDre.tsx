"use client";

import MenuAcoes from "@/components/ui/MenuAcoes";
import SeletorSegmentado from "@/components/ui/SeletorSegmentado";
import { IconeBusca, IconeChevronBaixo, IconeDownload, IconeExpandir, IconeFechar, IconeImpressora, IconePlanilha, IconeRecolher } from "@/components/ui/icones";
import type { Analise } from "@/lib/dre-calculo";

type Props = {
  busca: string;
  aoBuscar: (t: string) => void;
  aoExpandir: () => void;
  aoRecolher: () => void;
  analise: Analise;
  aoMudarAnalise: (a: Analise) => void;
  /** Mais de um mês no período (a variação precisa de mês anterior). */
  varios: boolean;
  aoExportarExcel: () => void;
  aoExportarPdf: () => void;
};

const botao =
  "inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-[13px] font-semibold text-foreground shadow-xs transition-colors hover:border-brand-red-500/40 hover:bg-brand-red-500/6 hover:text-brand-red-700 dark:hover:text-red-300";

/** Barra de ferramentas da tabela do DRE (DreTableToolbar). */
export default function BarraTabelaDre({ busca, aoBuscar, aoExpandir, aoRecolher, analise, aoMudarAnalise, varios, aoExportarExcel, aoExportarPdf }: Props) {
  return (
    <div className="flex w-full flex-wrap items-center gap-2 print:hidden lg:w-auto">
      <label className="relative block w-full sm:w-60 xl:w-64">
        <span className="sr-only">Buscar conta ou subconta</span>
        <IconeBusca className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          type="search"
          value={busca}
          onChange={(e) => aoBuscar(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && aoBuscar("")}
          placeholder="Buscar conta (ex.: royalties, CMV, folha)"
          className="h-9 w-full rounded-full border border-border bg-surface pl-9 pr-9 text-[13px] text-foreground shadow-xs placeholder:text-muted-foreground focus:border-brand-red-700 focus:outline-none focus:ring-3 focus:ring-brand-red-500/15 [&::-webkit-search-cancel-button]:hidden"
        />
        {busca && (
          <button
            type="button"
            onClick={() => aoBuscar("")}
            aria-label="Limpar busca"
            className="absolute right-1.5 top-1/2 grid size-6 -translate-y-1/2 cursor-pointer place-items-center rounded-full border-0 bg-transparent p-0 text-muted-foreground hover:bg-surface-muted hover:text-foreground"
          >
            <IconeFechar className="size-3.5" />
          </button>
        )}
      </label>
      <div className="flex gap-2">
        <button type="button" onClick={aoExpandir} className={botao} title="Abrir todos os grupos">
          <IconeExpandir className="size-4" /> Expandir tudo
        </button>
        <button type="button" onClick={aoRecolher} className={botao} title="Fechar todos os grupos">
          <IconeRecolher className="size-4" /> Recolher tudo
        </button>
      </div>
      <SeletorSegmentado<Analise>
        rotulo="Coluna de análise"
        valor={analise}
        aoMudar={aoMudarAnalise}
        opcoes={[
          { valor: "vertical", rotulo: "% da venda", titulo: "Análise vertical: cada linha dividida pelas vendas do mesmo mês" },
          { valor: "horizontal", rotulo: "Variação", titulo: varios ? "Análise horizontal: cada linha contra o mês anterior" : "Escolha mais de um mês para comparar", desabilitado: !varios },
          { valor: "valores", rotulo: "Valores", titulo: "Só os valores, sem coluna de análise" },
        ]}
      />
      <MenuAcoes
        rotulo="Exportar"
        classeGatilho={botao}
        gatilho={
          <>
            <IconeDownload className="size-4" /> Exportar <IconeChevronBaixo className="size-3.5" />
          </>
        }
        acoes={[
          { rotulo: "Excel (.xlsx)", descricao: "Todas as contas e subcontas, com valor e % da venda", icone: IconePlanilha, aoClicar: aoExportarExcel },
          { rotulo: "PDF", descricao: "Abre a impressão: escolha “Salvar como PDF”", icone: IconeImpressora, aoClicar: aoExportarPdf },
        ]}
      />
    </div>
  );
}
