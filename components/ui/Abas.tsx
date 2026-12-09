"use client";

import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/lib/cn";

export type Aba = {
  id: string;
  rotulo: string;
  /** Ícone já renderizado (`<IconeLink />`): funções não atravessam de Server para Client Component. Herda cor e tamanho. */
  icone?: ReactNode;
  /** Número ao lado do rótulo (quantos itens a aba tem). */
  contagem?: number;
  /** "alerta" pinta a contagem de vermelho (pendências). */
  tom?: "neutro" | "alerta";
  conteudo: ReactNode;
};

type Props = {
  abas: Aba[];
  /** Aba aberta na primeira renderização (ex.: lida da URL pela página). Sem ela, a primeira. */
  inicial?: string;
  /** Guarda a aba na URL com este parâmetro (link e recarregar voltam na mesma aba). */
  parametro?: string;
  /** Nome acessível do conjunto de abas. */
  rotulo: string;
  className?: string;
};

/**
 * Abas dentro de um card: a barra no topo e o painel da aba aberta abaixo. Setas ←/→, Home e End trocam de aba pelo teclado.
 * Só o painel aberto é renderizado; o estado das tabelas de outras abas (busca, página) volta ao padrão ao trocar.
 */
export default function Abas({ abas, inicial, parametro, rotulo, className }: Props) {
  const base = useId();
  const [atual, setAtual] = useState(abas.some((a) => a.id === inicial) ? inicial! : abas[0]?.id);
  const botoes = useRef<(HTMLButtonElement | null)[]>([]);

  const abrir = (id: string) => {
    setAtual(id);
    if (!parametro) return;
    const url = new URL(window.location.href);
    if (id === abas[0].id) url.searchParams.delete(parametro);
    else url.searchParams.set(parametro, id);
    window.history.replaceState(null, "", url);
  };

  const tecla = (e: KeyboardEvent, i: number) => {
    const destino = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: abas.length - 1 }[e.key];
    if (destino === undefined) return;
    e.preventDefault();
    const j = (destino + abas.length) % abas.length;
    abrir(abas[j].id);
    botoes.current[j]?.focus();
  };

  const aba = abas.find((a) => a.id === atual) ?? abas[0];
  if (!aba) return null;

  return (
    <section className={cn("min-w-0 overflow-hidden rounded-2xl border border-border bg-surface shadow-sm dark:shadow-black/30", className)}>
      <div role="tablist" aria-label={rotulo} className="flex overflow-x-auto border-b border-border bg-surface-muted/40 px-2 sm:px-4">
        {abas.map((a, i) => {
          const ativa = a.id === aba.id;
          return (
            <button
              key={a.id}
              ref={(el) => {
                botoes.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`${base}-aba-${a.id}`}
              aria-selected={ativa}
              aria-controls={`${base}-painel-${a.id}`}
              tabIndex={ativa ? 0 : -1}
              onClick={() => abrir(a.id)}
              onKeyDown={(e) => tecla(e, i)}
              className={cn(
                "relative -mb-px inline-flex shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap border-0 border-b-[3px] bg-transparent px-3 py-3.5 text-[15px] font-bold transition-colors sm:px-5",
                ativa
                  ? "border-b-brand-red-700 text-brand-red-900 dark:border-b-brand-red-500 dark:text-white"
                  : "border-b-transparent text-foreground-suave hover:border-b-border hover:text-foreground",
              )}
            >
              {a.icone && (
                <span aria-hidden className={cn("grid shrink-0 [&>svg]:size-5", ativa ? "text-brand-red-700 dark:text-brand-red-500" : "text-muted-foreground")}>
                  {a.icone}
                </span>
              )}
              {a.rotulo}
              {a.contagem !== undefined && (
                <span
                  className={cn(
                    "min-w-6 rounded-full px-1.5 py-px text-center font-interface text-xs font-bold tabular-nums",
                    a.tom === "alerta" ? "bg-brand-red-700 text-white" : "bg-brand-red-500/12 text-brand-red-700 dark:text-red-300",
                  )}
                >
                  {a.contagem}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div role="tabpanel" id={`${base}-painel-${aba.id}`} aria-labelledby={`${base}-aba-${aba.id}`} className="p-4 sm:p-5">
        {aba.conteudo}
      </div>
    </section>
  );
}
