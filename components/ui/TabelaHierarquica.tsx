"use client";

import { Fragment, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import Card from "./Card";
import { IconeChevronDireita, type Icone } from "./icones";

/**
 * Tabela em árvore com colunas agrupadas (DRE, fluxo de caixa, orçamento...).
 * - Linhas com filhos ganham um chevron; os filhos aparecem recuados, com linhas conectoras, logo abaixo.
 * - Cada grupo (um mês, o total do período) repete as mesmas subcolunas (valor, %...).
 * - Cabeçalho fixo na rolagem vertical (a tabela rola dentro de `alturaMaxima`) e primeira coluna fixa na horizontal.
 * - `secoes` separam blocos de linhas com um subtítulo (ex.: "Fora do resultado").
 * - A ordem das linhas é a recebida: não há ordenação nem paginação.
 *
 * As linhas abertas podem ser controladas pela tela (`abertas` + `aoMudarAbertas`),
 * por exemplo para guardá-las na URL; sem isso, o estado fica dentro do componente.
 *
 * Como funções não atravessam de Server para Client Component, use-a a partir de um
 * componente cliente da própria tela (ver components/dre/TabelaDre.tsx).
 */

export type GrupoColunas = {
  id: string;
  titulo: ReactNode;
  /** Coluna de totalização: borda mais forte, fundo diferente e valores em negrito. */
  destaque?: boolean;
};

export type Subcoluna<T> = {
  id: string;
  celula: (l: T, grupo: GrupoColunas) => ReactNode;
  /** Classes extras do td; aceita função para variar por linha/grupo. */
  classe?: string | ((l: T, grupo: GrupoColunas) => string | false | undefined);
};

export type SecaoHierarquica<T> = {
  id: string;
  /** Subtítulo acima das linhas da seção. Sem ele, as linhas seguem direto. */
  titulo?: ReactNode;
  linhas: T[];
};

type Props<T> = {
  secoes: SecaoHierarquica<T>[];
  chave: (l: T) => string;
  /** Filhos visíveis da linha (já filtrados). Sem filhos, a linha não abre. */
  filhos?: (l: T) => T[];
  /** Conteúdo da primeira coluna, depois do chevron. */
  rotulo: (l: T, nivel: number) => ReactNode;
  /** Nome em texto da linha, para o rótulo acessível do chevron. */
  nome?: (l: T) => string;
  /** Título da primeira coluna. */
  tituloRotulo?: ReactNode;
  grupos: GrupoColunas[];
  subcolunas: Subcoluna<T>[];
  /** Quando devolve algo, o grupo inteiro vira uma célula só com esse conteúdo (ex.: "sem dado"). */
  vazio?: (l: T, grupo: GrupoColunas) => ReactNode | undefined;
  /** Linha de subtotal/resultado: negrito. */
  destaque?: (l: T) => boolean;
  /**
   * Tinta da linha inteira, inclusive na coluna fixa: cores de degradê do Tailwind com transparência, ex.:
   * "from-emerald-500/8 to-emerald-500/8". Vai por cima do fundo opaco, então a coluna fixa não deixa ver o que rola por baixo.
   */
  tinta?: (l: T) => string | undefined;
  abertas?: string[];
  abertasIniciais?: string[];
  aoMudarAbertas?: (abertas: string[]) => void;
  /** Botão "Abrir tudo / Recolher tudo" nas ações do card. Padrão: true. */
  botaoAbrirTudo?: boolean;
  /** Altura máxima da área com rolagem (o cabeçalho fica fixo dentro dela). Padrão: 75% da tela. */
  alturaMaxima?: string;
  /** Texto quando nenhuma seção tem linhas (ex.: busca sem resultado). */
  semLinhas?: ReactNode;
  titulo?: ReactNode;
  icone?: Icone;
  /** Controles extras nas ações do card, antes do "Abrir tudo". */
  acoes?: ReactNode;
  rodape?: ReactNode;
  /** Só a tabela, sem o card em volta. */
  semCard?: boolean;
  className?: string;
};

const RECUO_BASE = 0.5; // rem
const RECUO_NIVEL = 1.75; // rem: chevron (1.5) + espaço
const META_CHEVRON = 0.75; // rem: centro do chevron

export default function TabelaHierarquica<T>({
  secoes,
  chave,
  filhos = () => [],
  rotulo,
  nome,
  tituloRotulo = "Linha",
  grupos,
  subcolunas,
  vazio,
  destaque = () => false,
  tinta,
  abertas: abertasControladas,
  abertasIniciais = [],
  aoMudarAbertas,
  botaoAbrirTudo = true,
  alturaMaxima = "75vh",
  semLinhas = "Nenhuma linha para mostrar.",
  titulo,
  icone,
  acoes,
  rodape,
  semCard,
  className,
}: Props<T>) {
  const [abertasInternas, setAbertasInternas] = useState(abertasIniciais);
  const abertas = new Set(abertasControladas ?? abertasInternas);

  const mudarAbertas = (nova: Set<string>) => {
    const lista = [...nova];
    if (abertasControladas === undefined) setAbertasInternas(lista);
    aoMudarAbertas?.(lista);
  };
  const alternar = (id: string) => {
    const nova = new Set(abertas);
    if (!nova.delete(id)) nova.add(id);
    mudarAbertas(nova);
  };

  // Todas as linhas que abrem, em qualquer nível.
  const expansiveis: string[] = [];
  const coletar = (ls: T[]) =>
    ls.forEach((l) => {
      const fs = filhos(l);
      if (fs.length) {
        expansiveis.push(chave(l));
        coletar(fs);
      }
    });
  secoes.forEach((s) => coletar(s.linhas));
  const todasAbertas = expansiveis.every((id) => abertas.has(id));

  const nSub = subcolunas.length;
  const nColunas = 1 + grupos.length * nSub;
  const borda = (g: GrupoColunas) => (g.destaque ? "border-l-2 border-l-border" : "border-l border-l-border/60");
  // Fundo opaco + tinta da linha por cima (background-image), para a coluna fixa e a de total.
  const fundo = (l: T, base: string) => {
    const t = tinta?.(l);
    return cn(base, t && "bg-linear-to-r", t);
  };

  const celulas = (l: T, g: GrupoColunas) => {
    const base = fundo(l, g.destaque ? "bg-surface-muted" : "bg-surface group-hover/linha:bg-surface-muted");
    const texto = vazio?.(l, g);
    if (texto !== undefined && texto !== null)
      return (
        <td colSpan={nSub} className={cn("px-2.5 py-2 text-right align-middle text-xs italic text-muted-foreground", borda(g), base)}>
          {texto}
        </td>
      );
    return subcolunas.map((s, i) => (
      <td
        key={s.id}
        className={cn(
          "whitespace-nowrap py-1.5 text-right align-middle transition-colors",
          nSub === 1 ? "px-2.5" : i === 0 ? "pl-2.5 pr-1" : i === nSub - 1 ? "pl-1 pr-2.5" : "px-1",
          i === 0 && borda(g),
          base,
          g.destaque && "font-bold",
          typeof s.classe === "function" ? s.classe(l, g) : s.classe,
        )}
      >
        {s.celula(l, g)}
      </td>
    ));
  };

  /** `ramo[n]` = o ancestral do nível n ainda tem irmãos abaixo (a linha vertical continua). */
  const linha = (l: T, nivel: number, irmaosAbrem: boolean, ultimo: boolean, ramo: boolean[]): ReactNode => {
    const id = chave(l);
    const fs = filhos(l);
    const aberta = fs.length > 0 && abertas.has(id);
    const forte = destaque(l);
    const filhosAbrem = fs.some((f) => filhos(f).length > 0);
    return (
      <Fragment key={id}>
        <tr className={cn("group/linha", nivel > 0 && "motion-safe:animate-[linha-aparecer_.18s_ease-out]")}>
          <th
            scope="row"
            style={{ paddingLeft: `${RECUO_BASE + nivel * RECUO_NIVEL}rem` }}
            className={cn(
              "sticky left-0 top-auto z-[1] min-w-52 max-w-64 py-1.5 pr-3 text-left align-middle text-[13px] leading-tight text-foreground shadow-[1px_0_0_var(--ds-border)] sm:min-w-64 sm:max-w-80",
              fundo(l, "bg-surface group-hover/linha:bg-surface-muted"),
              forte ? "font-bold" : nivel ? "font-normal text-foreground-suave" : "font-semibold",
            )}
          >
            {/* Conectores: um traço vertical por ancestral que continua e o "L" até esta linha. */}
            {nivel > 0 && (
              <span aria-hidden className="pointer-events-none absolute inset-y-0 left-0">
                {ramo.map(
                  (continua, n) =>
                    continua && (
                      <span key={n} className="absolute inset-y-0 border-l border-border" style={{ left: `${RECUO_BASE + n * RECUO_NIVEL + META_CHEVRON}rem` }} />
                    ),
                )}
                <span
                  className={cn("absolute top-0 border-l border-border", ultimo ? "h-1/2" : "h-full")}
                  style={{ left: `${RECUO_BASE + (nivel - 1) * RECUO_NIVEL + META_CHEVRON}rem` }}
                />
                <span
                  className="absolute top-1/2 border-t border-border"
                  style={{ left: `${RECUO_BASE + (nivel - 1) * RECUO_NIVEL + META_CHEVRON}rem`, width: `${RECUO_NIVEL - META_CHEVRON - 0.25}rem` }}
                />
              </span>
            )}
            <span className="relative flex min-h-7 items-center gap-1.5">
              {fs.length > 0 ? (
                <button
                  type="button"
                  onClick={() => alternar(id)}
                  aria-expanded={aberta}
                  aria-label={`${aberta ? "Recolher" : "Abrir"} ${nome?.(l) ?? "linha"}`}
                  className="grid size-6 shrink-0 cursor-pointer place-items-center rounded-md border-0 bg-transparent p-0 text-foreground-suave transition-colors hover:bg-brand-red-500/10 hover:text-brand-red-700 dark:hover:text-red-300"
                >
                  <IconeChevronDireita className={cn("size-4 transition-transform duration-200", aberta && "rotate-90")} />
                </button>
              ) : (
                // Alinha com as irmãs que têm chevron.
                irmaosAbrem && <span className="size-6 shrink-0" aria-hidden />
              )}
              {rotulo(l, nivel)}
            </span>
          </th>
          {grupos.map((g) => (
            <Fragment key={g.id}>{celulas(l, g)}</Fragment>
          ))}
        </tr>
        {aberta && fs.map((f, i) => linha(f, nivel + 1, filhosAbrem, i === fs.length - 1, [...ramo, ...(nivel > 0 ? [!ultimo] : [])]))}
      </Fragment>
    );
  };

  const cab = "sticky top-0 z-[2] border-b-0 bg-surface-muted py-2.5 text-xs font-semibold text-foreground shadow-[0_1px_0_var(--ds-border)]";
  const vazia = secoes.every((s) => !s.linhas.length);

  const tabela = (
    <div className="-mx-4 overflow-auto overscroll-x-contain sm:mx-0 sm:rounded-xl sm:border sm:border-border print:max-h-none! print:overflow-visible" style={{ maxHeight: alturaMaxima }}>
      <table className="tabela-hierarquica w-full border-separate border-spacing-0 tabular-nums">
        <thead>
          <tr>
            <th scope="col" className={cn(cab, "left-0 z-[3] pl-2 text-left")}>
              {tituloRotulo}
            </th>
            {grupos.map((g) => (
              <th
                key={g.id}
                scope="col"
                colSpan={nSub}
                className={cn(cab, "whitespace-nowrap px-2.5 text-right", g.destaque ? "border-l-2 border-l-border bg-linear-to-r from-brand-red-500/12 to-brand-red-500/12 text-brand-red-900 dark:text-red-200" : "border-l border-l-border/60")}
              >
                {g.titulo}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {vazia && (
            <tr>
              <td colSpan={nColunas} className="border-0 bg-surface px-3 py-10 text-center text-sm text-muted-foreground">
                {semLinhas}
              </td>
            </tr>
          )}
          {secoes.map((s) => {
            const irmaosAbrem = s.linhas.some((l) => filhos(l).length > 0);
            return (
              <Fragment key={s.id}>
                {s.titulo && s.linhas.length > 0 && (
                  <tr>
                    <td colSpan={nColunas} className="border-0 bg-surface px-2 pb-1.5 pt-5 text-xs font-semibold uppercase tracking-wide text-foreground-suave">
                      <span className="sticky left-2">{s.titulo}</span>
                    </td>
                  </tr>
                )}
                {s.linhas.map((l, i) => linha(l, 0, irmaosAbrem, i === s.linhas.length - 1, []))}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  const temAbrirTudo = botaoAbrirTudo && expansiveis.length > 0;
  const todasAcoes = (acoes || temAbrirTudo) && (
    <>
      {acoes}
      {temAbrirTudo && (
        <button
          type="button"
          onClick={() => mudarAbertas(new Set(todasAbertas ? [] : expansiveis))}
          className="cursor-pointer rounded-full border border-border bg-surface px-3.5 py-2 text-[13px] font-semibold text-foreground hover:bg-surface-muted"
        >
          {todasAbertas ? "Recolher tudo" : "Abrir tudo"}
        </button>
      )}
    </>
  );

  if (semCard)
    return (
      <div className={cn("min-w-0", className)}>
        {todasAcoes && <div className="mb-4 flex flex-wrap items-center justify-end gap-2">{todasAcoes}</div>}
        {tabela}
        {rodape && <div className="mt-3 text-[13px] italic text-muted-foreground">{rodape}</div>}
      </div>
    );
  return (
    <Card titulo={titulo} icone={icone} acoes={todasAcoes || undefined} rodape={rodape} className={className}>
      {tabela}
    </Card>
  );
}
