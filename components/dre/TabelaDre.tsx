"use client";

import Link from "next/link";
import { Fragment, useState } from "react";
import Card from "@/components/ui/Card";
import { IconeChevronDireita, IconeGraficoBarras } from "@/components/ui/icones";
import { cn } from "@/lib/cn";
import { META_CMV, participacao, urlDre, variacao, type Analise, type FiltrosDre, type LinhaDre } from "@/lib/dre-calculo";
import { fmtInt, fmtMes, fmtPct } from "@/lib/format";

type Props = {
  linhas: LinhaDre[];
  meses: { mes: string; completo: boolean }[];
  filtros: FiltrosDre;
};

const sinalPct = new Intl.NumberFormat("pt-BR", { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: "exceptZero" });
const SINAL = (l: LinhaDre) => (l.tipo === "calculada" || l.codigo === "vendas" ? "(=)" : l.tipo === "informativo" ? "" : l.sinal > 0 ? "(+)" : "(−)");

const ANALISES: { id: Analise; rotulo: string; titulo: string }[] = [
  { id: "vertical", rotulo: "% da venda", titulo: "Análise vertical: cada linha dividida pelas vendas do mesmo mês" },
  { id: "horizontal", rotulo: "Variação", titulo: "Análise horizontal: cada linha contra o mês anterior" },
];

export default function TabelaDre({ linhas, meses, filtros }: Props) {
  const [abertas, setAbertas] = useState(() => new Set(filtros.abertas));
  const [analise, setAnalise] = useState<Analise>(filtros.analise);
  const atuais: FiltrosDre = { ...filtros, abertas: [...abertas], analise };

  // Guarda na URL para o link de volta (e o favorito do navegador) reabrir a tabela como estava, sem nova consulta.
  const guardar = (a: Set<string>, an: Analise) => window.history.replaceState(null, "", urlDre("/dre", { ...filtros, abertas: [...a], analise: an }));
  const mudarAbertas = (nova: Set<string>) => {
    setAbertas(nova);
    guardar(nova, analise);
  };
  const alternar = (codigo: string) => {
    const nova = new Set(abertas);
    if (!nova.delete(codigo)) nova.add(codigo);
    mudarAbertas(nova);
  };

  const comFilhos = linhas.filter((l) => l.filhos.length).map((l) => l.codigo);
  const todasAbertas = comFilhos.every((c) => abertas.has(c));
  const vendas = linhas.find((l) => l.codigo === "vendas")!;
  const varios = meses.length > 1;

  const textoVazio = (l: LinhaDre) => (l.tipo === "sem_dado" ? "sem dado" : l.tipo === "calculada" ? "não apurado" : "–");

  const celulas = (l: LinhaDre, i: number | "total") => {
    const total = i === "total";
    const valor = total ? l.total : l.valores[i];
    const pct = participacao(valor, total ? vendas.total : vendas.valores[i]);
    const acimaMeta = l.codigo === "cmv" && pct !== null && pct > META_CMV;
    const forte = l.tipo === "calculada" || l.codigo === "vendas";
    const borda = total ? "border-l-2 border-l-border" : "border-l border-l-border/60";
    if (valor === null)
      return (
        <td colSpan={2} className={cn("border-y-0 border-r-0 bg-transparent px-2.5 py-2 text-right align-middle text-xs italic text-muted-foreground", borda)}>
          {textoVazio(l)}
        </td>
      );
    const mostraVar = analise === "horizontal" && !total;
    const v = mostraVar && i > 0 ? variacao(valor, l.valores[(i as number) - 1]) : null;
    const texto = <span className={cn(valor < 0 && "text-brand-red-700 dark:text-red-400")}>{fmtInt(valor)}</span>;
    return (
      <>
        <td className={cn("whitespace-nowrap border-y-0 border-r-0 bg-transparent py-2 pl-2.5 pr-1 text-right align-middle text-[13px]", borda, forte && "font-bold")}>
          {l.tipo === "calculada" ? (
            texto
          ) : (
            <Link
              prefetch={false}
              href={urlDre(`/dre/${l.codigo}`, atuais, { mes: total ? undefined : meses[i].mes })}
              title={`Ver o que forma ${l.nome}${total ? "" : ` em ${fmtMes(meses[i].mes)}`}`}
              className="text-foreground underline-offset-3 hover:underline"
            >
              {texto}
            </Link>
          )}
        </td>
        <td
          className={cn(
            "w-14 whitespace-nowrap border-0 bg-transparent py-2 pl-1 pr-2.5 text-right align-middle text-xs text-foreground-suave",
            acimaMeta && !mostraVar && "font-semibold text-brand-red-700 dark:text-red-400",
          )}
          title={acimaMeta && !mostraVar ? `Acima da referência de ${fmtPct(META_CMV)}` : undefined}
        >
          {mostraVar ? (v === null ? "–" : sinalPct.format(v)) : fmtPct(pct)}
        </td>
      </>
    );
  };

  const linha = (l: LinhaDre, nivel = 0) => {
    const aberta = abertas.has(l.codigo);
    const forte = l.tipo === "calculada" || l.codigo === "vendas";
    const fundo = forte ? "bg-surface-muted" : "bg-surface";
    const nome = (
      <>
        {nivel === 0 && <span className="mr-1 font-normal text-muted-foreground">{SINAL(l)}</span>}
        {l.nome}
      </>
    );
    return (
      <Fragment key={l.codigo}>
        <tr className={cn("border-b border-border last:border-0", fundo, !forte && "hover:bg-surface-muted/60")}>
          <th
            scope="row"
            className={cn(
              "sticky left-0 z-[1] top-auto min-w-44 max-w-56 border-0 py-2 pr-2 align-middle text-[13px] leading-tight text-foreground sm:min-w-64 sm:max-w-none",
              fundo,
              forte ? "font-bold" : nivel ? "font-normal text-foreground-suave" : "font-medium",
              nivel ? "pl-10" : "pl-2",
            )}
          >
            <span className="flex items-center gap-1.5">
              {nivel === 0 &&
                (l.filhos.length ? (
                  <button
                    type="button"
                    onClick={() => alternar(l.codigo)}
                    aria-expanded={aberta}
                    aria-label={`${aberta ? "Recolher" : "Abrir"} ${l.nome}`}
                    className="grid size-6 shrink-0 cursor-pointer place-items-center rounded-md border border-border bg-surface p-0 text-base font-semibold leading-none text-brand-red-700 hover:bg-brand-red-500/10 dark:text-red-400"
                  >
                    {aberta ? "−" : "+"}
                  </button>
                ) : (
                  <span className="size-6 shrink-0" aria-hidden />
                ))}
              {l.tipo === "calculada" || l.tipo === "sem_dado" || l.total === null ? (
                <span title={l.descricao ?? undefined}>{nome}</span>
              ) : (
                <Link
                  prefetch={false}
                  href={urlDre(`/dre/${l.codigo}`, atuais)}
                  title={l.descricao ?? `Ver o que forma ${l.nome}`}
                  className="group inline-flex items-center gap-1 text-inherit no-underline hover:underline"
                >
                  <span>{nome}</span>
                  <IconeChevronDireita className="size-3.5 shrink-0 text-muted-foreground group-hover:text-brand-red-700" />
                </Link>
              )}
              {l.parcial && l.total !== null && (
                <span
                  title="Parcial: há linhas acima sem dado no banco"
                  className="rounded-full bg-amber-500/15 px-1.5 py-px text-[11px] font-semibold text-amber-800 dark:text-amber-300"
                >
                  parcial
                </span>
              )}
            </span>
          </th>
          {meses.map((m, i) => (
            <Fragment key={m.mes}>{celulas(l, i)}</Fragment>
          ))}
          {varios && celulas(l, "total")}
        </tr>
        {aberta && l.filhos.filter((f) => f.total !== null).map((f) => linha(f, nivel + 1))}
      </Fragment>
    );
  };

  const principais = linhas.filter((l) => l.tipo !== "informativo");
  const informativas = linhas.filter((l) => l.tipo === "informativo" && l.total !== null);
  const nColunas = 1 + (meses.length + (varios ? 1 : 0)) * 2;
  const cab = "static border-0 bg-surface-muted py-2 text-xs font-semibold text-foreground";

  return (
    <Card
      titulo="Demonstrativo do resultado"
      icone={IconeGraficoBarras}
      acoes={
        <>
          <div role="group" aria-label="Coluna de comparação" className="inline-flex rounded-full border border-border bg-surface p-0.5">
            {ANALISES.map((a) => (
              <button
                key={a.id}
                type="button"
                title={a.titulo}
                aria-pressed={analise === a.id}
                disabled={a.id === "horizontal" && !varios}
                onClick={() => {
                  setAnalise(a.id);
                  guardar(abertas, a.id);
                }}
                className={cn(
                  "cursor-pointer rounded-full border-0 px-3 py-1.5 text-[13px] font-semibold disabled:cursor-not-allowed disabled:opacity-50",
                  analise === a.id ? "bg-brand-red-700 text-white" : "bg-transparent text-foreground hover:bg-surface-muted",
                )}
              >
                {a.rotulo}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => mudarAbertas(new Set(todasAbertas ? [] : comFilhos))}
            className="cursor-pointer rounded-full border border-border bg-surface px-3.5 py-2 text-[13px] font-semibold text-foreground hover:bg-surface-muted"
          >
            {todasAbertas ? "Recolher tudo" : "Abrir tudo"}
          </button>
        </>
      }
      rodape={'Valores em reais, por competência. Toque no "+" para abrir a linha e no nome ou no valor para ver o que a forma.'}
    >
      <div className="-mx-4 overflow-x-auto sm:mx-0">
        <table className="w-full border-collapse tabular-nums">
          <thead>
            <tr>
              <th scope="col" className={cn(cab, "sticky left-0 z-[2] pl-2 text-left")}>
                Linha
              </th>
              {meses.map((m) => (
                <th key={m.mes} scope="col" colSpan={2} className={cn(cab, "whitespace-nowrap px-2.5 text-right")}>
                  {fmtMes(m.mes)}
                  {!m.completo && <span className="ml-1 font-normal text-amber-800 dark:text-amber-300">(parcial)</span>}
                </th>
              ))}
              {varios && (
                <th scope="col" colSpan={2} className={cn(cab, "whitespace-nowrap px-2.5 text-right")}>
                  Total do período
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {principais.map((l) => linha(l))}
            {informativas.length > 0 && (
              <tr>
                <td colSpan={nColunas} className="border-0 bg-transparent px-2 pb-1.5 pt-5 text-xs font-semibold text-foreground-suave">
                  <span className="sticky left-2">Fora do resultado (informativo)</span>
                </td>
              </tr>
            )}
            {informativas.map((l) => linha(l))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
