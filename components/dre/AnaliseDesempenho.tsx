"use client";

import { useEffect, useId, useState } from "react";
import { IconeChevronBaixo, IconeGraficoBarras } from "@/components/ui/icones";
import { cn } from "@/lib/cn";
import type { FatiaReceita } from "@/lib/dre-calculo";
import ComposicaoReceita from "./ComposicaoReceita";
import GraficoEbitda, { type PontoEbitda } from "./GraficoEbitda";

const CHAVE = "dre:analise-recolhida";

/** Seção recolhível entre os cartões e a tabela (DrePerformanceAnalysis). Lembra neste navegador se ficou recolhida. */
export default function AnaliseDesempenho({
  composicao,
  semComposicao,
  serie,
  notaSerie,
}: {
  composicao: FatiaReceita[] | null;
  /** Por que a composição não aparece (mês incompleto, prejuízo...). */
  semComposicao: string;
  serie: PontoEbitda[];
  notaSerie?: string;
}) {
  const id = useId();
  const [aberta, setAberta] = useState(true);
  useEffect(() => {
    try {
      if (localStorage.getItem(CHAVE) === "1") setAberta(false);
    } catch {
      /* sem storage: começa aberta */
    }
  }, []);
  const alternar = () => {
    setAberta((a) => {
      try {
        localStorage.setItem(CHAVE, a ? "1" : "0");
      } catch {
        /* vale só nesta visita */
      }
      return !a;
    });
  };

  return (
    <section className="rounded-2xl border border-border bg-surface shadow-sm dark:shadow-black/30 print:break-inside-avoid">
      <h2 className="m-0">
        <button
          type="button"
          onClick={alternar}
          aria-expanded={aberta}
          aria-controls={id}
          className="flex w-full cursor-pointer items-center gap-2.5 rounded-2xl border-0 bg-transparent px-4 py-3.5 text-left font-heading text-xl leading-tight text-brand-red-900 hover:bg-surface-muted/50 sm:px-5 sm:text-[1.375rem] dark:text-white"
        >
          <IconeGraficoBarras className="size-6 shrink-0 text-brand-red-700 dark:text-brand-red-500" />
          <span className="flex-1">Análise de desempenho</span>
          <IconeChevronBaixo className={cn("size-5 shrink-0 text-foreground-suave transition-transform duration-200", aberta && "rotate-180")} />
        </button>
      </h2>
      {aberta && (
        <div id={id} className="grid gap-4 px-4 pb-4 sm:px-5 sm:pb-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] motion-safe:animate-[surgir_.2s_ease-out]">
          <div className="grid content-start gap-3 rounded-xl border border-border p-4">
            <h3 className="m-0 text-sm font-semibold text-foreground">
              Composição da venda <span className="font-normal text-foreground-suave">(% sobre a receita do período)</span>
            </h3>
            <ComposicaoReceita fatias={composicao} semDados={semComposicao} />
          </div>
          <div className="grid content-start gap-3 rounded-xl border border-border p-4">
            <h3 className="m-0 text-sm font-semibold text-foreground">
              Evolução do EBITDA <span className="font-normal text-foreground-suave">(% da venda)</span>
            </h3>
            <GraficoEbitda serie={serie} />
            {notaSerie && <p className="m-0 text-xs text-muted-foreground">{notaSerie}</p>}
          </div>
        </div>
      )}
    </section>
  );
}
