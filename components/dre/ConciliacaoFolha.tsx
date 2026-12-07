"use client";

import Link from "next/link";
import Card from "@/components/ui/Card";
import DataTable, { type Coluna } from "@/components/ui/DataTable";
import { IconeLink } from "@/components/ui/icones";
import Pill from "@/components/ui/Pill";
import type { SomaFolha } from "@/lib/dre-calculo";
import { fmtBRL, fmtBRL2, fmtInt } from "@/lib/format";

export type LinhaConciliacao = SomaFolha & { href?: string };

type Props = {
  itens: LinhaConciliacao[];
  /** Vazio quando a tela já está filtrada em uma loja. */
  lojas: LinhaConciliacao[];
  /** Parte da linha do DRE sem correspondente no TOTVS, nos mesmos meses. */
  soEverest: number | null;
  textoMeses: string;
};

const dif = (l: SomaFolha) => l.everest - l.totvs;
const Dif = ({ l }: { l: SomaFolha }) => <>{Math.abs(dif(l)) < 1 ? "R$ 0" : fmtBRL(dif(l))}</>;

function Situacao({ l }: { l: SomaFolha }) {
  const ok = l.iguais === l.comparacoes;
  return (
    <Pill tom={ok ? "sucesso" : "aviso"} ponto>
      {ok ? "Bate" : `${fmtInt(l.iguais)} de ${fmtInt(l.comparacoes)} batem`}
    </Pill>
  );
}

function Tabela({ linhas, rotulo, nomeItens }: { linhas: LinhaConciliacao[]; rotulo: string; nomeItens: [string, string] }) {
  const nome = (l: LinhaConciliacao) =>
    l.href ? (
      <Link prefetch={false} href={l.href} className="font-medium text-foreground underline decoration-muted-foreground/50 underline-offset-3 hover:decoration-current">
        {l.nome}
      </Link>
    ) : (
      <span className="font-medium">{l.nome}</span>
    );
  const colunas: Coluna<LinhaConciliacao>[] = [
    { id: "nome", titulo: rotulo, ordenar: (l) => l.nome, celula: nome },
    { id: "everest", titulo: "Everest", alinhar: "direita", ordenar: (l) => l.everest, celula: (l) => fmtBRL(l.everest), classe: "whitespace-nowrap" },
    { id: "totvs", titulo: "TOTVS", alinhar: "direita", ordenar: (l) => l.totvs, celula: (l) => fmtBRL(l.totvs), classe: "whitespace-nowrap" },
    { id: "dif", titulo: "Diferença", alinhar: "direita", ordenar: (l) => Math.abs(dif(l)), celula: (l) => <Dif l={l} />, classe: "whitespace-nowrap" },
    { id: "situacao", titulo: "Situação", ordenar: (l) => l.iguais / l.comparacoes, celula: (l) => <Situacao l={l} />, classe: "whitespace-nowrap" },
  ];
  return (
    <DataTable
      semCard
      linhas={linhas}
      colunas={colunas}
      chave={(l) => l.chave}
      ordemInicial={{ coluna: "dif", direcao: "desc" }}
      porPagina={10}
      paginacao={linhas.length > 10}
      nomeItens={nomeItens}
      vazio="Sem dados para comparar."
      cartaoMobile={(l) => ({
        cabecalho: (
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="min-w-0">{nome(l)}</span>
            <Situacao l={l} />
          </div>
        ),
        corpo: (
          <div className="flex justify-between gap-3 text-sm tabular-nums text-foreground-suave">
            <span>Everest {fmtBRL(l.everest)}</span>
            <span>TOTVS {fmtBRL(l.totvs)}</span>
            <span>
              Dif. <Dif l={l} />
            </span>
          </div>
        ),
      })}
    />
  );
}

/** Folha do contas a pagar (Everest) lado a lado com a folha do RH (TOTVS), por item e por loja. Sem nomes de pessoas. */
export default function ConciliacaoFolha({ itens, lojas, soEverest, textoMeses }: Props) {
  return (
    <Card
      titulo={`Everest × TOTVS · ${textoMeses}`}
      icone={IconeLink}
      rodape={
        <>
          Só entram os meses completos nos dois sistemas (a folha do TOTVS começa em set/2026). Cada loja, mês e item é conferido em separado. No TOTVS vale o líquido pago, sem o pró-labore dos sócios.
          {soEverest !== null && soEverest >= 1 && (
            <>
              {" "}
              Outros {fmtBRL2(soEverest)} desta linha estão só no Everest (como encargos, benefícios e avulsos) e não têm par no TOTVS carregado.
            </>
          )}
        </>
      }
    >
      <div className={lojas.length ? "grid grid-cols-1 items-start gap-6 xl:grid-cols-2" : "grid"}>
        <Tabela linhas={itens} rotulo="Item" nomeItens={["item", "itens"]} />
        {lojas.length > 0 && <Tabela linhas={lojas} rotulo="Loja" nomeItens={["loja", "lojas"]} />}
      </div>
    </Card>
  );
}
