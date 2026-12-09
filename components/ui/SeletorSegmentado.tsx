"use client";

import { cn } from "@/lib/cn";

export type OpcaoSegmento<T extends string> = { valor: T; rotulo: string; titulo?: string; desabilitado?: boolean };

/** Botões lado a lado em que só um fica ativo (modo de visualização, unidade etc.). */
export default function SeletorSegmentado<T extends string>({
  opcoes,
  valor,
  aoMudar,
  rotulo,
  tamanho = "md",
  className,
}: {
  opcoes: OpcaoSegmento<T>[];
  valor: T;
  aoMudar: (v: T) => void;
  /** Nome acessível do grupo. */
  rotulo: string;
  tamanho?: "sm" | "md";
  className?: string;
}) {
  return (
    <div role="group" aria-label={rotulo} className={cn("inline-flex shrink-0 rounded-full border border-border bg-surface p-0.5 shadow-xs", className)}>
      {opcoes.map((o) => (
        <button
          key={o.valor}
          type="button"
          title={o.titulo}
          aria-pressed={valor === o.valor}
          disabled={o.desabilitado}
          onClick={() => aoMudar(o.valor)}
          className={cn(
            "cursor-pointer whitespace-nowrap rounded-full border-0 font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50",
            tamanho === "sm" ? "px-2.5 py-1 text-xs" : "px-3 py-1.5 text-[13px]",
            valor === o.valor ? "bg-brand-red-700 text-white shadow-xs" : "bg-transparent text-foreground hover:bg-surface-muted",
          )}
        >
          {o.rotulo}
        </button>
      ))}
    </div>
  );
}
