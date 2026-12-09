"use client";

import { useMemo, useState } from "react";
import Card from "@/components/ui/Card";
import { IconeCamadas } from "@/components/ui/icones";
import TabelaHierarquica, { type GrupoColunas, type Subcoluna } from "@/components/ui/TabelaHierarquica";
import { cn } from "@/lib/cn";
import { acharLinha, buscarLinhas, urlDre, type Analise, type FiltrosDre, type LinhaDre } from "@/lib/dre-calculo";
import { abasDre, nomeArquivo } from "@/lib/dre-exportar";
import { fmtInt, fmtMes } from "@/lib/format";
import { baixarXlsx } from "@/lib/xlsx";
import BarraTabelaDre from "./BarraTabelaDre";
import { COR_TOM, SINAL, TOTAL, analiseEm, corNome, ehForte, nomeCompetencia, tintaLinha, valorEm, type Competencia } from "./formatoDre";
import GavetaConta from "./GavetaConta";
import ListaDreMobile from "./ListaDreMobile";
import StatusDre, { LegendaDre } from "./StatusDre";

type Props = {
  linhas: LinhaDre[];
  meses: { mes: string; completo: boolean }[];
  filtros: FiltrosDre;
  nomeLoja: string;
  textoPeriodo: string;
};

/** Conta aberta no painel lateral e a competência clicada. */
type ContaAberta = { codigo: string; competencia: Competencia };

/** Demonstrativo do resultado (DreTable): tabela no desktop, lista hierárquica no celular e painel lateral da conta. */
export default function TabelaDre({ linhas, meses, filtros, nomeLoja, textoPeriodo }: Props) {
  const [abertas, setAbertas] = useState(filtros.abertas);
  // Variação precisa de mês anterior: com um mês só, volta para % da venda.
  const [analise, setAnalise] = useState<Analise>(filtros.analise === "horizontal" && meses.length < 2 ? "vertical" : filtros.analise);
  const [busca, setBuscaBruta] = useState("");
  /** Grupos que a busca abriu e o usuário fechou. Zera a cada termo novo. */
  const [fechadasNaBusca, setFechadasNaBusca] = useState<string[]>([]);
  const setBusca = (t: string) => {
    setBuscaBruta(t);
    setFechadasNaBusca([]);
  };
  const [conta, setConta] = useState<ContaAberta | null>(null);
  const varios = meses.length > 1;
  const [competencia, setCompetencia] = useState<Competencia>(meses[meses.length - 1].mes);

  // Guarda na URL para o link de volta (e o favorito do navegador) reabrir a tabela como estava, sem nova consulta.
  const guardar = (a: string[], an: Analise) => window.history.replaceState(null, "", urlDre("/dre", { ...filtros, abertas: a, analise: an }));
  const gravarAbertas = (a: string[]) => {
    setAbertas(a);
    guardar(a, analise);
  };
  const mudarAnalise = (an: Analise) => {
    setAnalise(an);
    guardar(abertas, an);
  };

  const vendas = linhas.find((l) => l.codigo === "vendas")!;
  const filhosValidos = (l: LinhaDre) => l.filhos.filter((f) => f.total !== null);

  // Busca: mostra só o que bate (com os pais) e abre os grupos necessários, sem mexer nas linhas que o usuário abriu.
  const achado = useMemo(() => buscarLinhas(linhas, busca), [linhas, busca]);
  const visivel = (l: LinhaDre) => !achado || achado.visiveis.has(l.codigo);
  const filhos = (l: LinhaDre) => filhosValidos(l).filter(visivel);
  const abertasVisiveis = achado ? [...new Set([...abertas, ...achado.abrir])].filter((c) => !fechadasNaBusca.includes(c)) : abertas;
  /**
   * Recebe o conjunto visível depois do clique. Na busca, o que ela abriu não vai para as abertas do usuário (nem para a URL):
   * fechar um desses grupos só o marca como fechado até o termo mudar.
   */
  const mudarAbertas = (visiveis: string[]) => {
    if (!achado) return gravarAbertas(visiveis);
    const forcadas = new Set(achado.abrir);
    gravarAbertas(visiveis.filter((c) => !forcadas.has(c) || abertas.includes(c)));
    setFechadasNaBusca(achado.abrir.filter((c) => !visiveis.includes(c)));
  };
  const secoes = [
    { id: "resultado", linhas: linhas.filter((l) => l.tipo !== "informativo" && visivel(l)) },
    { id: "informativo", titulo: "Fora do resultado (informativo)", linhas: linhas.filter((l) => l.tipo === "informativo" && l.total !== null && visivel(l)) },
  ];
  const expansiveis = linhas.filter((l) => filhosValidos(l).length).map((l) => l.codigo);

  const abrirConta = (codigo: string, c: Competencia) => setConta({ codigo, competencia: c });

  /* ---------- Desktop ---------- */
  const grupos: GrupoColunas[] = [
    ...meses.map((m) => ({
      id: m.mes,
      titulo: (
        <span className="inline-flex items-center gap-1.5">
          {fmtMes(m.mes)}
          {!m.completo && <StatusDre status="parcial" texto="parcial" />}
        </span>
      ),
    })),
    ...(varios ? [{ id: TOTAL, titulo: "Total do período", destaque: true }] : []),
  ];
  const indice = (g: GrupoColunas) => (g.id === TOTAL ? TOTAL : meses.findIndex((m) => m.mes === g.id));

  const subcolunas: Subcoluna<LinhaDre>[] = [
    {
      id: "valor",
      classe: (l) => cn("text-[13px]", ehForte(l) && "font-bold"),
      celula: (l, g) => {
        const valor = valorEm(l, indice(g))!;
        return (
          <button
            type="button"
            onClick={() => abrirConta(l.codigo, g.id)}
            title={`Detalhar ${l.nome} em ${nomeCompetencia(g.id)}`}
            className={cn(
              "-mx-1.5 cursor-pointer rounded-md border-0 bg-transparent px-1.5 py-1 font-[inherit] tabular-nums text-foreground transition-colors hover:bg-brand-red-500/10 hover:text-brand-red-800 hover:ring-1 hover:ring-brand-red-500/30 dark:hover:text-red-200",
              valor < 0 && "text-brand-red-700 dark:text-red-400",
            )}
          >
            {fmtInt(valor)}
          </button>
        );
      },
    },
    ...(analise === "valores"
      ? []
      : [
          {
            id: "analise",
            classe: "w-16 text-xs text-foreground-suave",
            celula: (l: LinhaDre, g: GrupoColunas) => {
              const a = analiseEm(l, indice(g), analise, vendas);
              return (
                <span title={a.titulo} className={cn(a.tom && COR_TOM[a.tom])}>
                  {a.texto}
                </span>
              );
            },
          },
        ]),
  ];

  const rotulo = (l: LinhaDre, nivel: number) => (
    <>
      <button
        type="button"
        onClick={() => abrirConta(l.codigo, varios ? TOTAL : meses[0].mes)}
        title={l.descricao ?? `Detalhar ${l.nome}`}
        className={cn(
          "group/nome inline-flex min-w-0 cursor-pointer items-center gap-1.5 rounded-md border-0 bg-transparent p-0 text-left font-[inherit] text-inherit hover:text-brand-red-700 dark:hover:text-red-300",
          corNome(l),
        )}
      >
        {nivel === 0 && SINAL(l) && (
          <span className={cn("w-3 shrink-0 text-center font-bold", l.tipo === "calculada" ? "text-brand-red-700 dark:text-red-400" : "text-muted-foreground")} aria-hidden>
            {SINAL(l)}
          </span>
        )}
        <span className="underline-offset-3 group-hover/nome:underline">{l.nome}</span>
      </button>
      {l.parcial && l.total !== null && <StatusDre status="parcial" />}
      {l.tipo === "calculada" && l.total === null && <StatusDre status="nao_apurado" />}
    </>
  );

  /* ---------- Exportação ---------- */
  const exportarExcel = () =>
    baixarXlsx(
      nomeArquivo(["dre", nomeLoja, `${filtros.de}_a_${filtros.ate}`]),
      abasDre(linhas, meses, { loja: nomeLoja, periodo: textoPeriodo, geradoEm: new Date().toLocaleDateString("pt-BR") }),
    );
  const exportarPdf = () => {
    // A impressão mostra as linhas como estão na tela: abre tudo antes, para o PDF sair completo, e volta como estava depois.
    const antes = { abertas, busca };
    setAbertas(expansiveis);
    setBuscaBruta("");
    window.addEventListener(
      "afterprint",
      () => {
        setAbertas(antes.abertas);
        setBuscaBruta(antes.busca);
      },
      { once: true },
    );
    setTimeout(() => window.print(), 50);
  };

  const contaAberta = conta && acharLinha(linhas, conta.codigo);

  return (
    <Card
      className="print:overflow-visible print:border-0 print:p-0 print:shadow-none"
      titulo="Demonstrativo do resultado"
      icone={IconeCamadas}
      acoes={
        <BarraTabelaDre
          busca={busca}
          aoBuscar={setBusca}
          aoExpandir={() => mudarAbertas(expansiveis)}
          aoRecolher={() => mudarAbertas([])}
          analise={analise}
          aoMudarAnalise={mudarAnalise}
          varios={varios}
          aoExportarExcel={exportarExcel}
          aoExportarPdf={exportarPdf}
        />
      }
      rodape={
        <div className="not-italic">
          <LegendaDre />
          <p className="mb-0 mt-2 italic">Valores em reais, por competência. Toque no nome de uma conta ou em um valor para ver o detalhamento.</p>
        </div>
      }
    >
      <TabelaHierarquica
        semCard
        botaoAbrirTudo={false}
        className="max-md:hidden print:block"
        tituloRotulo="Conta"
        secoes={secoes}
        chave={(l) => l.codigo}
        nome={(l) => l.nome}
        filhos={filhos}
        rotulo={rotulo}
        grupos={grupos}
        subcolunas={subcolunas}
        vazio={(l, g) =>
          valorEm(l, indice(g)) !== null ? undefined : l.tipo === "sem_dado" ? (
            <StatusDre status="sem_dado" />
          ) : l.tipo === "calculada" ? (
            <StatusDre status="nao_apurado" />
          ) : (
            "–"
          )
        }
        destaque={ehForte}
        tinta={tintaLinha}
        abertas={abertasVisiveis}
        aoMudarAbertas={mudarAbertas}
        semLinhas={`Nenhuma conta encontrada para “${busca}”.`}
      />

      <ListaDreMobile
        className="md:hidden print:hidden"
        secoes={secoes}
        filhos={filhos}
        abertas={abertasVisiveis}
        aoMudarAbertas={mudarAbertas}
        meses={meses}
        competencia={competencia}
        aoMudarCompetencia={setCompetencia}
        analise={analise}
        vendas={vendas}
        aoAbrirConta={abrirConta}
        semLinhas={`Nenhuma conta encontrada para “${busca}”.`}
      />

      {contaAberta && (
        <GavetaConta
          key={contaAberta.codigo}
          linha={contaAberta}
          meses={meses}
          vendas={vendas}
          filtros={{ ...filtros, abertas, analise }}
          competenciaInicial={conta.competencia}
          aoFechar={() => setConta(null)}
        />
      )}
    </Card>
  );
}

