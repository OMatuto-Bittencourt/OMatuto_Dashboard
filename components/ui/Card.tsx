import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import type { Icone } from "./icones";

type Props = {
  titulo?: ReactNode;
  icone?: Icone;
  /** Linha de apoio abaixo do título. */
  descricao?: ReactNode;
  /** Controles à direita do título (filtros, botões). Quebram para baixo em telas estreitas. */
  acoes?: ReactNode;
  rodape?: ReactNode;
  /** Detalhe amarelo curvo no canto superior direito (usado nos cards de gráfico). */
  cantoDestaque?: boolean;
  className?: string;
  children: ReactNode;
};

/** Ícone + título (+ descrição abaixo, alinhada ao texto). Usado pelo Card e por quem monta o próprio cabeçalho. */
export function TituloCard({ titulo, icone: I, descricao }: { titulo: ReactNode; icone?: Icone; descricao?: ReactNode }) {
  return (
    <div className="flex min-w-0 items-start gap-2.5">
      {I && <I className="mt-0.5 size-6 shrink-0 text-brand-red-700 dark:text-brand-red-500" />}
      <div className="min-w-0">
        <h2 className="m-0 font-heading text-xl leading-tight text-brand-red-900 sm:text-[1.375rem] dark:text-white">{titulo}</h2>
        {descricao && <p className="m-0 mt-0.5 text-[13px] text-foreground-suave">{descricao}</p>}
      </div>
    </div>
  );
}

/** Caixa padrão do painel, com título opcional (ícone + texto) e área de ações. */
export default function Card({ titulo, icone: I, descricao, acoes, rodape, cantoDestaque, className, children }: Props) {
  return (
    <section
      className={cn(
        "relative min-w-0 overflow-hidden rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-5 dark:shadow-black/30",
        className,
      )}
    >
      {cantoDestaque && (
        <svg className="pointer-events-none absolute right-0 top-0 h-14 w-28 sm:h-16 sm:w-36" viewBox="0 0 144 64" preserveAspectRatio="none" aria-hidden>
          <path d="M44 0H144V64C128 30 96 8 44 0Z" fill="var(--color-brand-earth-400)" />
        </svg>
      )}
      {(titulo || acoes) && (
        <header className="relative mb-4 flex flex-wrap items-center justify-between gap-3">
          {titulo && <TituloCard titulo={titulo} icone={I} descricao={descricao} />}
          {acoes && <div className="flex flex-wrap items-center gap-2 max-md:w-full">{acoes}</div>}
        </header>
      )}
      {children}
      {rodape && <div className="mt-3 text-[13px] italic text-muted-foreground">{rodape}</div>}
    </section>
  );
}
