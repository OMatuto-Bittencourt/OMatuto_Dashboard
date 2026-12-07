"use client";

import Link from "next/link";
import Card from "@/components/ui/Card";
import DataTable, { type Coluna } from "@/components/ui/DataTable";
import { IconeBicicleta } from "@/components/ui/icones";
import Pill from "@/components/ui/Pill";
import type { DeliveryTaxa } from "@/lib/dre-calculo";
import { div, fmtBRL, fmtPct } from "@/lib/format";

export type LinhaDelivery = DeliveryTaxa & { nome: string; completo: boolean };

/** Mês incompleto não tem percentual: a venda está inteira e a taxa ainda não. */
const pct = (l: LinhaDelivery) => (l.completo && l.taxa !== null ? div(l.taxa, l.delivery) : null);
const Taxa = ({ l }: { l: LinhaDelivery }) => <>{l.taxa === null ? "sem dado" : fmtBRL(l.taxa)}</>;
const Percentual = ({ l }: { l: LinhaDelivery }) =>
  l.completo ? (
    <>{fmtPct(pct(l))}</>
  ) : (
    <Pill tom="aviso" ponto>
      Incompleto
    </Pill>
  );

function Tabela({ linhas, rotulo, nomeItens, ordem }: { linhas: LinhaDelivery[]; rotulo: string; nomeItens: [string, string]; ordem: "nome" | "delivery" }) {
  const colunas: Coluna<LinhaDelivery>[] = [
    { id: "nome", titulo: rotulo, ordenar: (l) => (ordem === "nome" ? l.chave : l.nome), celula: (l) => <span className="font-medium">{l.nome}</span> },
    { id: "delivery", titulo: "Venda delivery", alinhar: "direita", ordenar: (l) => l.delivery, celula: (l) => fmtBRL(l.delivery), classe: "whitespace-nowrap" },
    { id: "taxa", titulo: "Taxa iFood", alinhar: "direita", ordenar: (l) => l.taxa, celula: (l) => <Taxa l={l} />, classe: "whitespace-nowrap" },
    { id: "pct", titulo: "% do delivery", alinhar: "direita", ordenar: pct, celula: (l) => <Percentual l={l} />, classe: "whitespace-nowrap" },
  ];
  return (
    <DataTable
      semCard
      linhas={linhas}
      colunas={colunas}
      chave={(l) => l.chave || "sem-loja"}
      ordemInicial={{ coluna: ordem, direcao: ordem === "nome" ? "asc" : "desc" }}
      porPagina={10}
      paginacao={linhas.length > 10}
      nomeItens={nomeItens}
      vazio="Sem delivery no período."
      cartaoMobile={(l) => ({
        cabecalho: (
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="min-w-0 font-medium">{l.nome}</span>
            <b className="shrink-0 tabular-nums">{fmtBRL(l.delivery)}</b>
          </div>
        ),
        corpo: (
          <div className="flex items-center justify-between gap-3 text-sm tabular-nums text-foreground-suave">
            <span>
              Taxa iFood <Taxa l={l} />
            </span>
            <Percentual l={l} />
          </div>
        ),
      })}
    />
  );
}

/** Venda do delivery (PDV) ao lado da taxa do iFood que o DRE já desconta em Despesas financeiras (Everest). */
export default function DeliveryIfood({ meses, lojas, hrefTaxa }: { meses: LinhaDelivery[]; lojas: LinhaDelivery[]; hrefTaxa: string }) {
  return (
    <Card
      titulo="Delivery e taxa do iFood"
      icone={IconeBicicleta}
      rodape={
        <>
          A venda vem do PDV e a taxa vem do Everest. A taxa já está no DRE, em{" "}
          <Link href={hrefTaxa} className="font-semibold text-inherit underline underline-offset-2">
            Despesas financeiras › iFood
          </Link>
          , e não é descontada de novo aqui. Ela é calculada por um percentual cadastrado no Everest, então é uma estimativa até ser conferida com o extrato do iFood.
          {lojas.length > 0 && meses.some((m) => !m.completo) && " A tabela por loja usa só os meses completos."}
        </>
      }
    >
      <div className={lojas.length ? "grid grid-cols-1 items-start gap-6 xl:grid-cols-2" : "grid"}>
        <Tabela linhas={meses} rotulo="Mês" nomeItens={["mês", "meses"]} ordem="nome" />
        {lojas.length > 0 && <Tabela linhas={lojas} rotulo="Loja" nomeItens={["loja", "lojas"]} ordem="delivery" />}
      </div>
    </Card>
  );
}
