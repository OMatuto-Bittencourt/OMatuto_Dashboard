"use client";

import { Fragment, type ReactNode } from "react";
import Select from "@/components/ui/Select";
import { IconeCalendario, IconeChevronDireita } from "@/components/ui/icones";
import { cn } from "@/lib/cn";
import type { Analise, LinhaDre } from "@/lib/dre-calculo";
import { fmtBRL, fmtMes } from "@/lib/format";
import { COR_TOM, SINAL, TOTAL, analiseEm, corNome, ehForte, tintaLinha, valorEm, type Competencia } from "./formatoDre";
import StatusDre from "./StatusDre";

type Props = {
  secoes: { id: string; titulo?: string; linhas: LinhaDre[] }[];
  filhos: (l: LinhaDre) => LinhaDre[];
  abertas: string[];
  aoMudarAbertas: (a: string[]) => void;
  meses: { mes: string; completo: boolean }[];
  competencia: Competencia;
  aoMudarCompetencia: (c: Competencia) => void;
  analise: Analise;
  vendas: LinhaDre;
  aoAbrirConta: (codigo: string, c: Competencia) => void;
  semLinhas: ReactNode;
  className?: string;
};

/**
 * DRE no celular (DreMobileList): uma competência por vez, em lista de contas que abrem, sem rolagem horizontal.
 * Cada conta mostra nome, valor, % (ou variação) e status.
 */
export default function ListaDreMobile({ secoes, filhos, abertas, aoMudarAbertas, meses, competencia, aoMudarCompetencia, analise, vendas, aoAbrirConta, semLinhas, className }: Props) {
  const i = competencia === TOTAL ? TOTAL : Math.max(0, meses.findIndex((m) => m.mes === competencia));
  const abertasSet = new Set(abertas);
  const alternar = (codigo: string) => aoMudarAbertas(abertasSet.has(codigo) ? abertas.filter((c) => c !== codigo) : [...abertas, codigo]);
  const parcial = i !== TOTAL && !meses[i].completo;

  return (
    <div className={cn("grid gap-3", className)}>
      <label className="flex items-center gap-2 text-sm text-foreground-suave">
        Competência
        <Select value={competencia} onChange={(e) => aoMudarCompetencia(e.target.value)} icone={IconeCalendario} classeCaixa="flex-1">
          {meses.map((m) => (
            <option key={m.mes} value={m.mes}>
              {fmtMes(m.mes)}
              {m.completo ? "" : " (parcial)"}
            </option>
          ))}
          {meses.length > 1 && <option value={TOTAL}>Total do período</option>}
        </Select>
      </label>
      {parcial && <p className="m-0 text-xs text-amber-800 dark:text-amber-300">Mês incompleto: ainda faltam despesas, o resultado aparece maior do que é.</p>}

      {secoes.every((s) => !s.linhas.length) && <p className="m-0 rounded-xl bg-surface-muted px-4 py-8 text-center text-sm text-muted-foreground">{semLinhas}</p>}
      {secoes.map(
        (s) =>
          s.linhas.length > 0 && (
            <Fragment key={s.id}>
              {s.titulo && <h3 className="m-0 mt-2 text-xs font-semibold uppercase tracking-wide text-foreground-suave">{s.titulo}</h3>}
              <ul className="m-0 grid list-none gap-2 p-0">
                {s.linhas.map((l) => (
                  <LinhaMobile
                    key={l.codigo}
                    l={l}
                    nivel={0}
                    i={i}
                    filhos={filhos}
                    abertas={abertasSet}
                    alternar={alternar}
                    analise={analise}
                    vendas={vendas}
                    aoAbrir={() => aoAbrirConta(l.codigo, competencia)}
                    aoAbrirFilho={(c) => aoAbrirConta(c, competencia)}
                  />
                ))}
              </ul>
            </Fragment>
          ),
      )}
    </div>
  );
}

/** Uma conta da lista do celular (DreMobileAccountRow), com as subcontas abaixo quando aberta. */
function LinhaMobile({
  l,
  nivel,
  i,
  filhos,
  abertas,
  alternar,
  analise,
  vendas,
  aoAbrir,
  aoAbrirFilho,
}: {
  l: LinhaDre;
  nivel: number;
  i: number | typeof TOTAL;
  filhos: (l: LinhaDre) => LinhaDre[];
  abertas: Set<string>;
  alternar: (c: string) => void;
  analise: Analise;
  vendas: LinhaDre;
  aoAbrir: () => void;
  aoAbrirFilho: (codigo: string) => void;
}) {
  const fs = filhos(l);
  const aberta = fs.length > 0 && abertas.has(l.codigo);
  const valor = valorEm(l, i);
  const forte = ehForte(l);
  const a = analise === "valores" || valor === null ? null : analiseEm(l, i, analise, vendas);
  const tinta = tintaLinha(l);

  const linha = (
    <div className={cn("flex min-h-12 items-center gap-1 px-2 py-1.5", nivel > 0 && "pl-9")}>
      {nivel === 0 &&
        (fs.length ? (
          <button
            type="button"
            onClick={() => alternar(l.codigo)}
            aria-expanded={aberta}
            aria-label={`${aberta ? "Recolher" : "Abrir"} ${l.nome}`}
            className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg border-0 bg-transparent p-0 text-foreground-suave active:bg-surface-muted"
          >
            <IconeChevronDireita className={cn("size-4.5 transition-transform duration-200", aberta && "rotate-90")} />
          </button>
        ) : (
          <span className="grid size-9 shrink-0 place-items-center text-sm font-bold text-muted-foreground" aria-hidden>
            {SINAL(l)}
          </span>
        ))}
      <button
        type="button"
        onClick={aoAbrir}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 border-0 bg-transparent p-0 py-1 text-left font-[inherit] text-inherit"
      >
        <span className="min-w-0 flex-1">
          <span className={cn("block text-[14px] leading-tight", forte ? "font-bold" : nivel ? "text-foreground-suave" : "font-semibold", corNome(l))}>{l.nome}</span>
          {(l.parcial && l.total !== null) || (valor === null && l.tipo === "calculada") ? (
            <span className="mt-1 flex gap-1">
              {l.parcial && l.total !== null && <StatusDre status="parcial" />}
              {valor === null && l.tipo === "calculada" && <StatusDre status="nao_apurado" />}
            </span>
          ) : null}
        </span>
        <span className="grid shrink-0 justify-items-end gap-0.5 text-right">
          {valor === null ? (
            l.tipo === "sem_dado" ? (
              <StatusDre status="sem_dado" />
            ) : (
              <span className="text-sm text-muted-foreground">–</span>
            )
          ) : (
            <span className={cn("text-[14px] tabular-nums", forte && "font-bold", valor < 0 && "text-brand-red-700 dark:text-red-400")}>{fmtBRL(valor)}</span>
          )}
          {a && (
            <span className={cn("rounded-full bg-surface-muted px-1.5 text-[11px] tabular-nums text-foreground-suave", a.tom && COR_TOM[a.tom])} title={a.titulo}>
              {a.texto}
            </span>
          )}
        </span>
      </button>
    </div>
  );

  if (nivel > 0) return <li className="relative border-t border-border/70 before:absolute before:inset-y-0 before:left-[1.4rem] before:border-l before:border-border">{linha}</li>;
  return (
    <li className={cn("overflow-hidden rounded-xl border border-border bg-surface shadow-xs", tinta && "bg-linear-to-r", tinta)}>
      {linha}
      {aberta && (
        <ul className="m-0 list-none p-0 motion-safe:animate-[linha-aparecer_.18s_ease-out]">
          {fs.map((f) => (
            <LinhaMobile
              key={f.codigo}
              l={f}
              nivel={1}
              i={i}
              filhos={() => []}
              abertas={abertas}
              alternar={alternar}
              analise={analise}
              vendas={vendas}
              aoAbrir={() => aoAbrirFilho(f.codigo)}
              aoAbrirFilho={aoAbrirFilho}
            />
          ))}
        </ul>
      )}
    </li>
  );
}
