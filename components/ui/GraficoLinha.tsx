"use client";

import { useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/cn";

export type PontoLinha = {
  rotulo: string;
  rotuloCurto?: string;
  /** null = sem valor no ponto: a linha é interrompida. */
  valor: number | null;
  /** Linhas extras do tooltip. */
  detalhe?: string[];
  /** false = ponto vazado e tracejado (ex.: mês incompleto). */
  confiavel?: boolean;
};

type Props = {
  dados: PontoLinha[];
  /** Texto do valor (rótulos, tooltip e eixo). */
  formatar: (v: number) => string;
  formatarEixo?: (v: number) => string;
  /** Descrição acessível do gráfico. */
  titulo: string;
  altura?: number;
  /** Índice do ponto em destaque (ex.: a competência escolhida). */
  destaque?: number | null;
  /** Mostra o valor sobre cada ponto. */
  rotulos?: boolean;
  /** Linha tracejada de referência (ex.: meta). */
  referencia?: { valor: number; rotulo: string };
};

function escala(min: number, max: number): number[] {
  if (min === max) [min, max] = [min - Math.abs(min || 1) * 0.1, max + Math.abs(max || 1) * 0.1];
  const bruto = (max - min) / 4;
  const pot = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * pot).find((p) => p >= bruto) ?? bruto;
  const ini = Math.floor(min / passo) * passo;
  const ticks: number[] = [];
  for (let v = ini; v <= max + passo * 0.999; v += passo) ticks.push(Number(v.toPrecision(12)));
  return ticks.length >= 2 ? ticks : [ini, ini + passo];
}

/** Gráfico de linha com marcadores, rótulos e tooltip (mouse, teclado e toque). Desenha na largura real do container. */
export default function GraficoLinha({ dados, formatar, formatarEixo = formatar, titulo, altura = 220, destaque = null, rotulos = true, referencia }: Props) {
  const [ativo, setAtivo] = useState<number | null>(null);
  const grad = `area-${useId().replace(/:/g, "")}`;
  const caixa = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(560);
  useEffect(() => {
    const el = caixa.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const valores = dados.map((d) => d.valor).filter((v): v is number => v !== null);
  if (!valores.length) return <p className="m-0 py-8 text-center text-sm text-muted-foreground">Sem valores para mostrar.</p>;

  const estreito = W < 420;
  const H = altura;
  const m = { top: rotulos ? 26 : 12, right: 16, bottom: 26, left: 48 };
  const iw = W - m.left - m.right;
  const ih = H - m.top - m.bottom;
  const extremos = referencia ? [...valores, referencia.valor] : valores;
  const ticks = escala(Math.min(...extremos), Math.max(...extremos));
  const [lo, hi] = [ticks[0], ticks[ticks.length - 1]];
  const x = (i: number) => m.left + (dados.length === 1 ? iw / 2 : (i / (dados.length - 1)) * iw);
  const y = (v: number) => m.top + ih - ((v - lo) / (hi - lo || 1)) * ih;

  // Trechos contínuos (sem null) da linha.
  const trechos: number[][] = [];
  dados.forEach((d, i) => {
    if (d.valor === null) return;
    const ultimo = trechos[trechos.length - 1];
    if (ultimo && ultimo[ultimo.length - 1] === i - 1) ultimo.push(i);
    else trechos.push([i]);
  });
  const caminho = (t: number[]) => t.map((i, k) => `${k ? "L" : "M"}${x(i)},${y(dados[i].valor!)}`).join(" ");
  const area = (t: number[]) => `${caminho(t)} L${x(t[t.length - 1])},${m.top + ih} L${x(t[0])},${m.top + ih} Z`;

  const p = ativo !== null ? dados[ativo] : null;
  const banda = iw / Math.max(dados.length - 1, 1);
  const cada = Math.max(1, Math.ceil(dados.length / Math.max(1, Math.floor(iw / (estreito ? 44 : 64)))));

  return (
    <div className="relative" ref={caixa}>
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full overflow-visible" role="img" aria-label={titulo} onMouseLeave={() => setAtivo(null)}>
        <defs>
          <linearGradient id={grad} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--color-brand-red-500)" stopOpacity="0.18" />
            <stop offset="1" stopColor="var(--color-brand-red-500)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={m.left} x2={W - m.right} y1={y(t)} y2={y(t)} stroke="var(--grid)" />
            <text x={m.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-[11px]">
              {formatarEixo(t)}
            </text>
          </g>
        ))}
        {referencia && (
          <g>
            <line x1={m.left} x2={W - m.right} y1={y(referencia.valor)} y2={y(referencia.valor)} stroke="var(--color-brand-earth-500)" strokeDasharray="5 4" strokeWidth="1.5" />
            <text x={W - m.right} y={y(referencia.valor) - 5} textAnchor="end" className="fill-brand-earth-700 text-[11px] font-semibold dark:fill-brand-earth-400">
              {referencia.rotulo}
            </text>
          </g>
        )}
        {dados.map((d, i) =>
          i % cada === 0 || i === dados.length - 1 ? (
            <text key={d.rotulo} x={x(i)} y={H - 6} textAnchor="middle" className={cn("text-[11px]", destaque === i ? "fill-foreground font-semibold" : "fill-muted-foreground")}>
              {estreito && d.rotuloCurto ? d.rotuloCurto : d.rotulo}
            </text>
          ) : null,
        )}
        {trechos.map((t) => (
          <g key={t[0]}>
            {t.length > 1 && <path d={area(t)} fill={`url(#${grad})`} />}
            {t.slice(1).map((i) => (
              <line
                key={i}
                x1={x(i - 1)}
                y1={y(dados[i - 1].valor!)}
                x2={x(i)}
                y2={y(dados[i].valor!)}
                stroke="var(--color-brand-red-700)"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeDasharray={dados[i].confiavel === false || dados[i - 1].confiavel === false ? "6 5" : undefined}
              />
            ))}
          </g>
        ))}
        {dados.map((d, i) => {
          if (d.valor === null) return null;
          const forte = destaque === i || ativo === i;
          return (
            <g key={d.rotulo}>
              <circle
                cx={x(i)}
                cy={y(d.valor)}
                r={forte ? 6 : 4.5}
                fill={d.confiavel === false ? "var(--ds-surface)" : forte ? "var(--color-brand-red-700)" : "var(--ds-surface)"}
                stroke="var(--color-brand-red-700)"
                strokeWidth="2.5"
              />
              {rotulos && (
                <text
                  x={x(i)}
                  y={y(d.valor) - 11}
                  textAnchor="middle"
                  className={cn("text-[12px] font-bold", d.confiavel === false ? "fill-muted-foreground" : "fill-brand-red-800 dark:fill-red-300")}
                >
                  {formatar(d.valor)}
                </text>
              )}
            </g>
          );
        })}
        {dados.map((d, i) => (
          <rect
            key={d.rotulo}
            x={x(i) - banda / 2}
            y={m.top}
            width={dados.length === 1 ? iw : banda}
            height={ih}
            fill="transparent"
            tabIndex={d.valor === null ? -1 : 0}
            className="cursor-pointer outline-none"
            aria-label={`${d.rotulo}: ${d.valor === null ? "sem valor" : formatar(d.valor)}`}
            onMouseEnter={() => setAtivo(i)}
            onClick={() => setAtivo((a) => (a === i ? null : i))}
            onFocus={() => setAtivo(i)}
            onBlur={() => setAtivo(null)}
          />
        ))}
      </svg>
      {p && p.valor !== null && (
        <div
          role="status"
          className="pointer-events-none absolute z-10 min-w-36 -translate-x-1/2 -translate-y-full rounded-lg border border-border bg-surface px-3 py-2 text-xs shadow-md motion-safe:animate-[surgir_.12s_ease-out] dark:shadow-black/40"
          style={{ left: `${(Math.min(Math.max(x(ativo!), 70), W - 70) / W) * 100}%`, top: `${((y(p.valor) - 14) / H) * 100}%` }}
        >
          <div className="text-muted-foreground">{p.rotulo}</div>
          <b className="text-sm tabular-nums text-foreground">{formatar(p.valor)}</b>
          {p.detalhe?.map((l) => (
            <div key={l} className="whitespace-nowrap text-foreground-suave">
              {l}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
