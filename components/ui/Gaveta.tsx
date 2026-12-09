"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";
import { IconeFechar, type Icone } from "./icones";

type Props = {
  aberta: boolean;
  aoFechar: () => void;
  titulo: ReactNode;
  icone?: Icone;
  /** Rodapé fixo (botões de ação). */
  rodape?: ReactNode;
  children: ReactNode;
  className?: string;
};

/**
 * Painel lateral sobre a página: à direita no desktop, tela cheia no celular. Rola por conta própria, fecha com Esc, no fundo
 * escuro ou no X, trava a rolagem da página e devolve o foco para onde estava. A página por trás não muda de estado.
 */
export default function Gaveta({ aberta, aoFechar, titulo, icone: I, rodape, children, className }: Props) {
  const id = useId();
  const painel = useRef<HTMLDivElement>(null);
  const [montada, setMontada] = useState(false);
  useEffect(() => setMontada(true), []);
  // Em ref: quem chama pode passar uma função nova a cada render sem reiniciar o foco.
  const fechar = useRef(aoFechar);
  fechar.current = aoFechar;

  useEffect(() => {
    if (!aberta) return;
    const antes = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    painel.current?.focus();
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") fechar.current();
      if (e.key !== "Tab" || !painel.current) return;
      // Mantém o Tab dentro do painel.
      const focaveis = painel.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), select, input, [tabindex]:not([tabindex="-1"])');
      if (!focaveis.length) return;
      const [primeiro, ultimo] = [focaveis[0], focaveis[focaveis.length - 1]];
      if (e.shiftKey && document.activeElement === primeiro) {
        e.preventDefault();
        ultimo.focus();
      } else if (!e.shiftKey && document.activeElement === ultimo) {
        e.preventDefault();
        primeiro.focus();
      }
    };
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("keydown", tecla);
      document.body.style.overflow = overflow;
      antes?.focus();
    };
  }, [aberta]);

  if (!montada || !aberta) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 print:hidden">
      <div className="absolute inset-0 bg-black/45 motion-safe:animate-[gaveta-fundo_.2s_ease-out]" onClick={aoFechar} aria-hidden />
      <div
        ref={painel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        tabIndex={-1}
        className={cn(
          "absolute inset-y-0 right-0 flex w-full flex-col bg-background shadow-2xl outline-none sm:w-[min(36rem,92vw)] sm:rounded-l-2xl dark:shadow-black/60",
          "motion-safe:animate-[gaveta-entrar_.25s_cubic-bezier(.2,.8,.2,1)]",
          className,
        )}
      >
        <header className="flex shrink-0 items-center gap-3 border-b border-border bg-surface px-4 py-3 sm:rounded-tl-2xl sm:px-5">
          {I && (
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-red-500/10 text-brand-red-700 dark:bg-brand-red-500/15 dark:text-brand-red-500">
              <I className="size-5" />
            </span>
          )}
          <h2 id={id} className="m-0 min-w-0 flex-1 truncate font-heading text-xl leading-tight text-brand-red-900 dark:text-white">
            {titulo}
          </h2>
          <button
            type="button"
            onClick={aoFechar}
            aria-label="Fechar"
            className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-full border-0 bg-transparent p-0 text-foreground-suave hover:bg-surface-muted hover:text-foreground"
          >
            <IconeFechar className="size-5" />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5">{children}</div>
        {rodape && <footer className="shrink-0 border-t border-border bg-surface px-4 py-3 sm:rounded-bl-2xl sm:px-5">{rodape}</footer>}
      </div>
    </div>,
    document.body,
  );
}
