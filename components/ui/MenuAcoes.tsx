"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";
import { IconeMaisVertical, type Icone } from "./icones";

/** Item do menu: navega (`href`) ou executa (`aoClicar`). `descricao` aparece em cinza abaixo do rótulo. */
export type Acao = { rotulo: string; icone?: Icone; descricao?: string } & ({ href: string; aoClicar?: never } | { aoClicar: () => void; href?: never });

type Props = {
  acoes: Acao[];
  /** Nome acessível do botão. */
  rotulo?: string;
  /** Conteúdo do botão. Sem ele, o botão é o "⋮". */
  gatilho?: ReactNode;
  classeGatilho?: string;
};

/**
 * Botão com menu de ações. O menu é desenhado em <body> com posição fixa, para não ser
 * cortado por containers com rolagem (ex.: a tabela com scroll horizontal).
 */
export default function MenuAcoes({ acoes, rotulo = "Ações", gatilho, classeGatilho }: Props) {
  const botao = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top?: number; bottom?: number; right: number } | null>(null);

  const abrir = () => {
    const r = botao.current!.getBoundingClientRect();
    // Botão na metade de baixo da tela (ex.: rodapé de um painel): o menu abre para cima, para não sair da janela.
    const paraCima = r.bottom > window.innerHeight * 0.6;
    setPos(paraCima ? { bottom: window.innerHeight - r.top + 6, right: window.innerWidth - r.right } : { top: r.bottom + 6, right: window.innerWidth - r.right });
  };
  const fechar = () => setPos(null);

  useEffect(() => {
    if (!pos) return;
    const fora = (e: MouseEvent) => {
      if (!menu.current?.contains(e.target as Node) && !botao.current?.contains(e.target as Node)) fechar();
    };
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // Fecha só o menu, não o painel em que ele estiver.
        e.stopPropagation();
        fechar();
        botao.current?.focus();
      }
    };
    menu.current?.querySelector<HTMLElement>("a, button")?.focus();
    document.addEventListener("mousedown", fora);
    window.addEventListener("keydown", tecla, true);
    window.addEventListener("scroll", fechar, true);
    window.addEventListener("resize", fechar);
    return () => {
      document.removeEventListener("mousedown", fora);
      window.removeEventListener("keydown", tecla, true);
      window.removeEventListener("scroll", fechar, true);
      window.removeEventListener("resize", fechar);
    };
  }, [pos]);

  const item = "flex w-full cursor-pointer items-start gap-2 rounded-lg border-0 bg-transparent px-3 py-2 text-left text-sm text-foreground no-underline hover:bg-surface-muted hover:no-underline focus:bg-surface-muted focus:outline-none";

  return (
    <>
      <button
        ref={botao}
        type="button"
        onClick={() => (pos ? fechar() : abrir())}
        aria-haspopup="menu"
        aria-expanded={!!pos}
        aria-label={gatilho ? undefined : rotulo}
        className={cn(
          gatilho
            ? classeGatilho
            : "grid size-8 cursor-pointer place-items-center rounded-lg border-0 bg-transparent p-0 text-foreground-suave hover:bg-surface-muted hover:text-foreground",
        )}
      >
        {gatilho ?? <IconeMaisVertical className="size-4.5" />}
      </button>
      {pos &&
        createPortal(
          <div
            ref={menu}
            role="menu"
            aria-label={rotulo}
            style={{ top: pos.top, bottom: pos.bottom, right: pos.right }}
            className="fixed z-50 grid min-w-52 gap-0.5 rounded-xl border border-border bg-surface p-1.5 text-sm shadow-lg dark:shadow-black/50"
          >
            {acoes.map(({ rotulo: r, href, aoClicar, icone: I, descricao }) => {
              const conteudo = (
                <>
                  {I && <I className="mt-0.5 size-4 shrink-0 text-foreground-suave" />}
                  <span className="grid">
                    <span className="font-medium">{r}</span>
                    {descricao && <span className="text-xs text-muted-foreground">{descricao}</span>}
                  </span>
                </>
              );
              return href ? (
                <Link key={r} href={href} role="menuitem" onClick={fechar} className={item}>
                  {conteudo}
                </Link>
              ) : (
                <button
                  key={r}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    fechar();
                    aoClicar!();
                  }}
                  className={item}
                >
                  {conteudo}
                </button>
              );
            })}
          </div>,
          document.body,
        )}
    </>
  );
}
