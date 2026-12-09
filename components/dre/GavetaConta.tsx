"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { resumoConta, type ResumoConta } from "@/app/(painel)/dre/acoes";
import Gaveta from "@/components/ui/Gaveta";
import GraficoLinha from "@/components/ui/GraficoLinha";
import { PilulaVariacao } from "@/components/ui/KpiCard";
import MenuAcoes from "@/components/ui/MenuAcoes";
import Pill from "@/components/ui/Pill";
import Select from "@/components/ui/Select";
import SeletorSegmentado from "@/components/ui/SeletorSegmentado";
import { IconeCalendario, IconeChevronBaixo, IconeDownload, IconeInfo, IconePlanilha, IconeRecibo, IconeSacola } from "@/components/ui/icones";
import { cn } from "@/lib/cn";
import { META_CMV, classeLinha, participacao, urlDre, variacao, type FiltrosDre, type LinhaDre } from "@/lib/dre-calculo";
import { nomeArquivo } from "@/lib/dre-exportar";
import { fmtBRL, fmtBRL2, fmtBRLCurto, fmtMes, fmtPct } from "@/lib/format";
import { baixarXlsx, type Celula } from "@/lib/xlsx";
import { TOTAL, valorEm, type Competencia } from "./formatoDre";
import LancamentosConta from "./LancamentosConta";
import StatusDre, { CLASSE } from "./StatusDre";

type Props = {
  linha: LinhaDre;
  meses: { mes: string; completo: boolean }[];
  vendas: LinhaDre;
  filtros: FiltrosDre;
  competenciaInicial: Competencia;
  aoFechar: () => void;
};

const media = (vs: (number | null)[]) => {
  const ok = vs.filter((v): v is number => v !== null);
  return ok.length ? ok.reduce((s, v) => s + v, 0) / ok.length : null;
};

function Bloco({ titulo, acoes, children }: { titulo: ReactNode; acoes?: ReactNode; children: ReactNode }) {
  return (
    <section className="grid gap-3 rounded-2xl border border-border bg-surface p-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="m-0 text-[15px] font-bold text-brand-red-900 dark:text-white">{titulo}</h3>
        {acoes}
      </div>
      {children}
    </section>
  );
}

/**
 * Painel lateral de uma conta do DRE (DreAccountDrawer). Evolução, comparações e subcontas saem dos números que a tabela já tem;
 * lançamentos e composição por fornecedor vêm do servidor, com a mesma regra de nomes restritos da tela de detalhe.
 */
export default function GavetaConta({ linha, meses, vendas, filtros, competenciaInicial, aoFechar }: Props) {
  const [competencia, setCompetencia] = useState<Competencia>(competenciaInicial);
  const [unidade, setUnidade] = useState<"valor" | "pct">("valor");
  const [resumo, setResumo] = useState<{ chave: string; dados: ResumoConta | null; erro?: boolean } | null>(null);

  const varios = meses.length > 1;
  const i = competencia === TOTAL ? TOTAL : meses.findIndex((m) => m.mes === competencia);
  const mes = i === TOTAL ? undefined : meses[i].mes;
  const classe = classeLinha(linha);
  const detalhavel = linha.tipo === "valor" || linha.tipo === "informativo";
  const ehVendas = linha.codigo === "vendas";

  const valor = valorEm(linha, i);
  const baseVendas = i === TOTAL ? vendas.total : vendas.valores[i];
  const pct = participacao(valor, baseVendas);
  const pctMes = meses.map((_, k) => participacao(linha.valores[k], vendas.valores[k]));
  const acimaMeta = linha.codigo === "cmv" && pct !== null && pct > META_CMV;
  const melhor = classe === "despesa" ? "baixa" : classe === "informativo" ? "neutro" : "alta";

  // Lançamentos e fornecedores: busca no servidor a cada troca de competência. Resposta antiga não sobrescreve a nova.
  const chave = `${linha.codigo}|${mes ?? TOTAL}`;
  useEffect(() => {
    if (!detalhavel) return;
    let valido = true;
    resumoConta({ codigo: linha.codigo, de: filtros.de, ate: filtros.ate, loja: filtros.loja, mes }).then(
      (dados) => valido && setResumo({ chave, dados }),
      () => valido && setResumo({ chave, dados: null, erro: true }),
    );
    return () => {
      valido = false;
    };
  }, [chave, detalhavel, linha.codigo, filtros.de, filtros.ate, filtros.loja, mes]);
  const atual = resumo?.chave === chave ? resumo : null;

  // Composição: pelas subcontas (dado da tabela) ou, sem elas, por fornecedor/loja (servidor).
  const subcontas = linha.filhos
    .map((f) => ({ id: f.codigo, rotulo: f.nome, valor: valorEm(f, i) }))
    .filter((f): f is { id: string; rotulo: string; valor: number } => f.valor !== null && f.valor !== 0)
    .sort((a, b) => b.valor - a.valor);
  const composicao =
    subcontas.length > 0
      ? { titulo: "Por subconta", itens: subcontas }
      : atual?.dados?.composicao
        ? {
            titulo: atual.dados.composicao.titulo,
            itens: atual.dados.composicao.itens.map((g) => ({ id: g.chave ?? "?", rotulo: g.rotulo ?? `código ${g.chave}`, valor: g.valor })),
          }
        : null;
  const baseComposicao = valor ?? 0;
  const nomes = Object.fromEntries([[linha.codigo, linha.nome], ...linha.filhos.map((f) => [f.codigo, f.nome])]);

  const hrefDetalhe = urlDre(`/dre/${linha.codigo}`, filtros, { mes });

  const exportar = () => {
    const evolucao: Celula[][] = [
      [{ v: "Competência", negrito: true }, { v: "Valor", negrito: true }, { v: "% da venda", negrito: true }],
      ...meses.map((m, k): Celula[] => [`${fmtMes(m.mes)}${m.completo ? "" : " (parcial)"}`, { v: linha.valores[k], formato: "brl" }, { v: pctMes[k], formato: "pct" }]),
      ...(varios ? [[{ v: "Total do período", negrito: true }, { v: linha.total, formato: "brl", negrito: true }, { v: participacao(linha.total, vendas.total), formato: "pct" }] as Celula[]] : []),
    ];
    const abas = [{ nome: "Evolução", linhas: evolucao, larguras: [22, 18, 12] }];
    if (composicao)
      abas.push({
        nome: "Composição",
        larguras: [40, 18, 12],
        linhas: [
          [{ v: `${composicao.titulo} (${fmtMesOuTotal(competencia)})`, negrito: true }, { v: "Valor", negrito: true }, { v: "% da conta", negrito: true }],
          ...composicao.itens.map((c): Celula[] => [c.rotulo, { v: c.valor, formato: "brl" }, { v: baseComposicao ? c.valor / baseComposicao : null, formato: "pct" }]),
        ],
      });
    if (atual?.dados?.maiores.length)
      abas.push({
        nome: "Maiores lançamentos",
        larguras: [14, 40, 28, 22, 16],
        linhas: [
          ["Competência", "Fornecedor / descrição", "Subconta", "Loja", "Valor"].map((v) => ({ v, negrito: true })),
          ...atual.dados.maiores.map((l): Celula[] => [l.competencia, l.fornecedor_nome ?? l.observacao ?? "sem nome ou restrito", nomes[l.linha] ?? l.linha, l.loja_nome, { v: l.valor, formato: "brl" }]),
        ],
      });
    baixarXlsx(nomeArquivo(["dre", linha.nome, mes ?? `${filtros.de}_a_${filtros.ate}`]), abas);
  };

  return (
    <Gaveta
      aberta
      aoFechar={aoFechar}
      titulo="Detalhamento da conta"
      icone={IconeSacola}
      rodape={
        <div className="flex flex-wrap items-center gap-2">
          {detalhavel ? (
            <Link
              href={hrefDetalhe}
              className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-linear-to-b from-brand-red-700 to-brand-red-800 px-4 text-sm font-semibold text-white no-underline shadow-sm hover:from-brand-red-600 hover:to-brand-red-700 hover:no-underline"
            >
              <IconeRecibo className="size-4.5" /> Ver lançamentos
            </Link>
          ) : (
            <span className="flex-1 text-xs text-muted-foreground">Linha calculada: não tem lançamentos próprios.</span>
          )}
          <MenuAcoes
            rotulo="Exportar conta"
            classeGatilho="inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl border border-brand-red-700/50 bg-surface px-4 text-sm font-semibold text-brand-red-700 hover:bg-brand-red-500/6 dark:text-red-300"
            gatilho={
              <>
                <IconeDownload className="size-4.5" /> Exportar <IconeChevronBaixo className="size-4" />
              </>
            }
            acoes={[{ rotulo: "Excel (.xlsx)", descricao: "Evolução, composição e maiores lançamentos", icone: IconePlanilha, aoClicar: exportar }]}
          />
        </div>
      }
    >
      <div className="grid gap-4">
        {/* ---------- Identificação ---------- */}
        <div className="grid gap-1.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h3 className="m-0 font-heading text-[1.75rem] leading-tight text-brand-red-900 dark:text-white">{linha.nome}</h3>
            <Pill tom={CLASSE[classe].tom} ponto>
              {CLASSE[classe].rotulo}
            </Pill>
          </div>
          {linha.descricao && (
            <p className="m-0 flex gap-1.5 text-[13px] text-foreground-suave">
              <IconeInfo className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              {linha.descricao}
            </p>
          )}
          {linha.parcial && linha.total !== null && (
            <div>
              <StatusDre status="parcial" />
            </div>
          )}
        </div>

        {/* ---------- Competência, valor e comparações ---------- */}
        <section className="grid gap-3 rounded-2xl border border-border bg-surface p-4 shadow-xs">
          <div className="grid gap-3 sm:grid-cols-[auto_1fr_auto] sm:items-end">
            <label className="grid gap-1 text-xs text-foreground-suave">
              Competência
              <Select value={competencia} onChange={(e) => setCompetencia(e.target.value)} icone={IconeCalendario} classeCaixa="sm:w-44">
                {meses.map((m) => (
                  <option key={m.mes} value={m.mes}>
                    {fmtMes(m.mes)}
                    {m.completo ? "" : " (parcial)"}
                  </option>
                ))}
                {varios && <option value={TOTAL}>Total do período</option>}
              </Select>
            </label>
            <div className="grid gap-0.5">
              <span className="text-xs text-foreground-suave">{i === TOTAL ? "Valor no período" : "Valor na competência"}</span>
              {valor === null ? (
                <span>{linha.tipo === "sem_dado" ? <StatusDre status="sem_dado" /> : linha.tipo === "calculada" ? <StatusDre status="nao_apurado" /> : "–"}</span>
              ) : (
                <b className={cn("text-2xl tabular-nums", valor < 0 && "text-brand-red-700 dark:text-red-400")}>{fmtBRL(valor)}</b>
              )}
            </div>
            {!ehVendas && (
              <div className="grid gap-0.5 sm:text-right">
                <span className="text-xs text-foreground-suave">Participação na venda</span>
                <b className={cn("text-2xl tabular-nums", acimaMeta && "text-brand-red-700 dark:text-red-400")} title={acimaMeta ? `Acima da referência de ${fmtPct(META_CMV)}` : undefined}>
                  {fmtPct(pct)}
                </b>
              </div>
            )}
          </div>
          {i !== TOTAL && i < meses.length && !meses[i].completo && (
            <p className="m-0 text-xs text-amber-800 dark:text-amber-300">Mês incompleto no Everest: ainda faltam lançamentos.</p>
          )}
          {valor !== null && varios && (
            <dl className="m-0 grid gap-3 rounded-xl bg-surface-muted/70 p-3 text-xs sm:grid-cols-2">
              {i !== TOTAL ? (
                <>
                  <div className="grid gap-1">
                    <dt className="text-foreground-suave">vs. mês anterior{i > 0 ? ` (${fmtMes(meses[i - 1].mes)})` : ""}</dt>
                    <dd className="m-0 flex flex-wrap items-center gap-2">
                      {i > 0 && variacao(valor, linha.valores[i - 1]) !== null ? (
                        <>
                          <PilulaVariacao valor={variacao(valor, linha.valores[i - 1])!} tipo="percentual" melhor={melhor} />
                          <span className="tabular-nums text-foreground-suave">
                            ({valor - linha.valores[i - 1]! >= 0 ? "+" : "−"} {fmtBRL(Math.abs(valor - linha.valores[i - 1]!))})
                          </span>
                        </>
                      ) : (
                        <span className="text-muted-foreground">{i === 0 ? "primeiro mês do período" : "sem valor no mês anterior"}</span>
                      )}
                    </dd>
                  </div>
                  <div className="grid gap-1">
                    <dt className="text-foreground-suave">vs. média do período</dt>
                    <dd className="m-0 flex flex-wrap items-center gap-2">
                      {ehVendas || pct === null ? (
                        (() => {
                          const m = media(linha.valores);
                          const v = variacao(valor, m);
                          return v === null ? (
                            <span className="text-muted-foreground">–</span>
                          ) : (
                            <>
                              <PilulaVariacao valor={v} tipo="percentual" melhor={melhor} />
                              <span className="text-foreground-suave">(média: {fmtBRLCurto(m)})</span>
                            </>
                          );
                        })()
                      ) : (
                        (() => {
                          const m = media(pctMes);
                          return m === null ? (
                            <span className="text-muted-foreground">–</span>
                          ) : (
                            <>
                              <PilulaVariacao valor={pct - m} tipo="pontos" melhor={melhor} titulo="Participação na venda contra a média dos meses do período" />
                              <span className="text-foreground-suave">(média: {fmtPct(m)})</span>
                            </>
                          );
                        })()
                      )}
                    </dd>
                  </div>
                </>
              ) : (
                <div className="grid gap-1">
                  <dt className="text-foreground-suave">Média por mês</dt>
                  <dd className="m-0 font-semibold tabular-nums">{fmtBRL(valor / meses.length)}</dd>
                </div>
              )}
            </dl>
          )}
        </section>

        {/* ---------- Evolução ---------- */}
        {varios && linha.valores.some((v) => v !== null) && (
          <Bloco titulo={ehVendas ? "Evolução da venda" : "Evolução da participação na venda"}>
            <GraficoLinha
              titulo={`${linha.nome} por mês`}
              altura={190}
              destaque={i === TOTAL ? null : i}
              formatar={ehVendas ? fmtBRLCurto : (v) => fmtPct(v)}
              formatarEixo={ehVendas ? fmtBRLCurto : (v) => `${(v * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`}
              referencia={linha.codigo === "cmv" ? { valor: META_CMV, rotulo: "Referência 35%" } : undefined}
              dados={meses.map((m, k) => ({
                rotulo: fmtMes(m.mes),
                rotuloCurto: fmtMes(m.mes).slice(0, 3),
                valor: ehVendas ? linha.valores[k] : pctMes[k],
                confiavel: m.completo || ehVendas,
                detalhe: [ehVendas ? "" : `Valor: ${fmtBRL(linha.valores[k])}`, m.completo || ehVendas ? "" : "Mês incompleto"].filter(Boolean),
              }))}
            />
          </Bloco>
        )}

        {/* ---------- Composição ---------- */}
        {composicao && composicao.itens.length > 0 && (
          <Bloco
            titulo={`Composição · ${composicao.titulo.toLowerCase()}`}
            acoes={
              <SeletorSegmentado
                tamanho="sm"
                rotulo="Unidade da composição"
                valor={unidade}
                aoMudar={setUnidade}
                opcoes={[
                  { valor: "valor", rotulo: "Valor" },
                  { valor: "pct", rotulo: "% da conta" },
                ]}
              />
            }
          >
            <ul className="m-0 grid list-none gap-2 p-0">
              {composicao.itens.map((c) => {
                const fr = baseComposicao ? c.valor / baseComposicao : null;
                return (
                  <li key={c.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 text-[13px]">
                    <span className="truncate" title={c.rotulo}>
                      {c.rotulo}
                    </span>
                    <span className="font-semibold tabular-nums">{unidade === "valor" ? fmtBRL2(c.valor) : fmtPct(fr)}</span>
                    <span className="col-span-2 h-2 overflow-hidden rounded-full bg-stone-500/15" aria-hidden>
                      <span className="block h-full rounded-full bg-linear-to-r from-brand-red-700 to-brand-red-500" style={{ width: `${Math.min(Math.max(fr ?? 0, 0), 1) * 100}%` }} />
                    </span>
                  </li>
                );
              })}
            </ul>
            {composicao.titulo === "Por fornecedor" && <p className="m-0 text-xs text-muted-foreground">Os maiores fornecedores da conta.</p>}
          </Bloco>
        )}

        {/* ---------- Lançamentos ---------- */}
        {detalhavel && !ehVendas && linha.codigo !== "taxa_servico" && (
          <Bloco titulo={`Maiores lançamentos (${fmtMesOuTotal(competencia)})`}>
            {!atual ? (
              <div className="grid gap-2" role="status" aria-label="Carregando lançamentos">
                {[0, 1, 2].map((k) => (
                  <div key={k} className="h-10 animate-pulse rounded-lg bg-surface-muted" />
                ))}
              </div>
            ) : atual.erro || !atual.dados ? (
              <p className="m-0 text-sm text-brand-red-700 dark:text-red-400">Não foi possível carregar os lançamentos. Tente de novo em instantes.</p>
            ) : (
              <LancamentosConta lancamentos={atual.dados.maiores} total={atual.dados.lancamentos} nomes={nomes} hrefTodos={hrefDetalhe} />
            )}
          </Bloco>
        )}
        {ehVendas && <p className="m-0 text-xs text-muted-foreground">A venda vem do PDV (Colibri e 3S), dia a dia. O detalhe por canal e loja está em “Ver lançamentos”.</p>}
      </div>
    </Gaveta>
  );
}

const fmtMesOuTotal = (c: Competencia) => (c === TOTAL ? "total do período" : fmtMes(c));
