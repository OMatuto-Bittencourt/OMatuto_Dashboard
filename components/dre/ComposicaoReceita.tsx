import type { FatiaReceita } from "@/lib/dre-calculo";
import { fmtPct } from "@/lib/format";

// Cores semânticas: CMV e folha em tons da marca, o que sobra (EBITDA) em verde, o resto neutro.
const COR: Record<FatiaReceita["id"], string> = {
  cmv: "bg-brand-red-700",
  folha: "bg-brand-earth-400",
  ebitda: "bg-emerald-600",
  outras: "bg-stone-400/60 dark:bg-stone-500/60",
};

/** Quanto da venda vai para cada grande grupo (DreFinancialComposition): barra empilhada de 100% e legenda. */
export default function ComposicaoReceita({ fatias, semDados }: { fatias: FatiaReceita[] | null; semDados: string }) {
  if (!fatias) return <p className="m-0 rounded-xl bg-surface-muted px-4 py-6 text-center text-sm text-foreground-suave">{semDados}</p>;
  return (
    <figure className="m-0 grid gap-4">
      <div className="flex h-9 overflow-hidden rounded-lg ring-1 ring-border" role="img" aria-label={fatias.map((f) => `${f.nome}: ${fmtPct(f.pct)}`).join("; ")}>
        {fatias.map((f) => (
          <div
            key={f.id}
            title={`${f.nome}: ${fmtPct(f.pct)} da venda`}
            className={`${COR[f.id]} grid min-w-0 place-items-center text-xs font-bold tabular-nums ${f.id === "outras" || f.id === "folha" ? "text-stone-900" : "text-white"}`}
            style={{ width: `${f.pct * 100}%` }}
          >
            {f.pct >= 0.09 && fmtPct(f.pct)}
          </div>
        ))}
      </div>
      <figcaption>
        <ul className="m-0 grid list-none gap-1.5 p-0 text-[13px] sm:grid-cols-2 sm:gap-x-6">
          {fatias.map((f) => (
            <li key={f.id} className="flex items-center gap-2">
              <span className={`size-3 shrink-0 rounded-sm ${COR[f.id]}`} aria-hidden />
              <span className="flex-1 text-foreground-suave">{f.nome}</span>
              <b className="tabular-nums text-foreground">{fmtPct(f.pct)}</b>
            </li>
          ))}
        </ul>
      </figcaption>
    </figure>
  );
}
