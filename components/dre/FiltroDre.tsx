"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useTransition, type ReactNode } from "react";
import Select from "@/components/ui/Select";
import { IconeCalendario, IconeLoja, type Icone } from "@/components/ui/icones";
import { fmtMes } from "@/lib/format";

type Props = {
  base: string;
  meses: { mes: string; completo: boolean }[];
  lojas: { loja_id: string; nome: string }[];
  de: string;
  ate: string;
  loja?: string;
};

function Campo({ icone: I, rotulo, children }: { icone: Icone; rotulo: string; children: ReactNode }) {
  return (
    <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-full border border-border bg-surface pl-3.5 pr-1 shadow-xs sm:flex-none">
      <I className="size-5 shrink-0 text-foreground-suave max-sm:hidden" />
      <span className="shrink-0 text-sm text-foreground-suave">{rotulo}</span>
      {children}
    </label>
  );
}

/** Mês inicial, mês final e loja do DRE. Troca a URL e mantém as linhas abertas e o tipo de análise. */
export default function FiltroDre({ base, meses, lojas, de, ate, loja }: Props) {
  const router = useRouter();
  const atual = useSearchParams();
  const [carregando, iniciar] = useTransition();

  const ir = (novo: { de?: string; ate?: string; loja?: string }) => {
    const p = { de, ate, loja: loja ?? "", ...novo };
    // Mês inicial depois do final (ou o contrário): o outro acompanha, em vez de dar um período vazio.
    if (novo.de && p.de > p.ate) p.ate = p.de;
    if (novo.ate && p.ate < p.de) p.de = p.ate;
    const q = new URLSearchParams({ de: p.de, ate: p.ate });
    if (p.loja) q.set("loja", p.loja);
    for (const k of ["abertas", "analise"]) if (atual.get(k)) q.set(k, atual.get(k)!);
    iniciar(() => router.push(`${base}?${q.toString()}`, { scroll: false }));
  };

  const opcoes = meses.map((m) => (
    <option key={m.mes} value={m.mes}>
      {fmtMes(m.mes)}
      {m.completo ? "" : " (parcial)"}
    </option>
  ));

  return (
    <div className="flex w-full flex-wrap items-center gap-3" aria-busy={carregando}>
      <Campo icone={IconeCalendario} rotulo="De">
        <Select value={de} onChange={(e) => ir({ de: e.target.value })} classeCaixa="min-w-0 flex-1 sm:w-44" className="h-9 shadow-none">
          {opcoes}
        </Select>
      </Campo>
      <Campo icone={IconeCalendario} rotulo="Até">
        <Select value={ate} onChange={(e) => ir({ ate: e.target.value })} classeCaixa="min-w-0 flex-1 sm:w-44" className="h-9 shadow-none">
          {opcoes}
        </Select>
      </Campo>
      <div className="flex min-w-0 max-sm:w-full">
        <Campo icone={IconeLoja} rotulo="Loja">
          <Select value={loja ?? ""} onChange={(e) => ir({ loja: e.target.value })} classeCaixa="min-w-0 flex-1 sm:w-52" className="h-9 shadow-none">
            <option value="">Todas as lojas</option>
            {lojas.map((l) => (
              <option key={l.loja_id} value={l.loja_id}>
                {l.nome}
              </option>
            ))}
          </Select>
        </Campo>
      </div>
      {carregando && (
        <span role="status" className="inline-flex items-center gap-2 text-sm text-foreground-suave">
          <span className="size-4 animate-spin rounded-full border-2 border-border border-t-brand-red-600" aria-hidden />
          Atualizando…
        </span>
      )}
    </div>
  );
}
