"use client";

import { PilulaVariacao } from "@/components/ui/KpiCard";
import GraficoLinha from "@/components/ui/GraficoLinha";
import { fmtBRL, fmtMes, fmtPct } from "@/lib/format";

export type PontoEbitda = { mes: string; pct: number | null; valor: number | null; completo: boolean };

const pp = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: "exceptZero" });
const fmtPP = (d: number) => `${pp.format(d * 100)} p.p.`;
const eixo = (v: number) => `${(v * 100).toLocaleString("pt-BR", { maximumFractionDigits: 0 })}%`;

/** Evolução do EBITDA em % da venda (DreEbitdaChart), com variação em pontos percentuais entre competências. */
export default function GraficoEbitda({ serie }: { serie: PontoEbitda[] }) {
  const comValor = serie.filter((p) => p.pct !== null);
  if (!comValor.length) return <p className="m-0 rounded-xl bg-surface-muted px-4 py-6 text-center text-sm text-foreground-suave">EBITDA não apurado no período.</p>;

  const dados = serie.map((p, i) => {
    const ant = i > 0 ? serie[i - 1].pct : null;
    return {
      rotulo: fmtMes(p.mes),
      rotuloCurto: fmtMes(p.mes).slice(0, 3),
      valor: p.pct,
      confiavel: p.completo,
      detalhe: [
        `EBITDA de ${fmtBRL(p.valor)}`,
        ...(p.pct !== null && ant !== null ? [`${fmtPP(p.pct - ant)} vs. ${fmtMes(serie[i - 1].mes)}`] : []),
        ...(p.completo ? [] : ["Mês incompleto: despesas ainda faltando"]),
      ],
    };
  });
  const [penultimo, ultimo] = comValor.slice(-2);
  const primeiro = comValor[0];

  return (
    <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
      <GraficoLinha dados={dados} formatar={(v) => fmtPct(v)} formatarEixo={eixo} titulo="Evolução do EBITDA em % da venda" altura={200} />
      {comValor.length > 1 && (
        <dl className="m-0 grid gap-3 rounded-xl border border-border bg-surface-muted/60 p-3 text-xs sm:w-44">
          <div className="grid gap-1">
            <dt className="text-foreground-suave">Último mês</dt>
            <dd className="m-0">
              <PilulaVariacao valor={ultimo.pct! - (penultimo ?? ultimo).pct!} tipo="pontos" melhor="alta" titulo={`${fmtMes(ultimo.mes)} contra ${fmtMes(penultimo.mes)}`} />
              <span className="mt-1 block text-muted-foreground">vs. {fmtMes(penultimo.mes)}</span>
            </dd>
          </div>
          {comValor.length > 2 && (
            <div className="grid gap-1">
              <dt className="text-foreground-suave">No período</dt>
              <dd className="m-0">
                <PilulaVariacao valor={ultimo.pct! - primeiro.pct!} tipo="pontos" melhor="alta" titulo={`${fmtMes(ultimo.mes)} contra ${fmtMes(primeiro.mes)}`} />
                <span className="mt-1 block text-muted-foreground">desde {fmtMes(primeiro.mes)}</span>
              </dd>
            </div>
          )}
        </dl>
      )}
    </div>
  );
}
