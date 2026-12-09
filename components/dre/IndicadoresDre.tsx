import KpiCard, { type Variacao } from "@/components/ui/KpiCard";
import { IconeBanco, IconeGraficoBarras, IconeSacola, IconeTendencia, IconeUsuarios } from "@/components/ui/icones";
import { META_CMV, participacao } from "@/lib/dre-calculo";
import { fmtBRLCurto, fmtPct } from "@/lib/format";
import StatusDre from "./StatusDre";

type Props = {
  vendas: number | null;
  cmv: number | null;
  folha: number | null;
  ebitda: number | null;
  ebitdaParcial: boolean;
  resultado: number | null;
  /** Linhas sem dado abaixo do EBITDA: o que falta para apurar o resultado líquido. */
  faltaResultado: string[];
  /** Algum mês do período ainda sem o contas a pagar completo. */
  incompleto: boolean;
  textoPeriodo: string;
  variacaoVendas: Variacao | null;
};

const naoApurado = <StatusDre status="nao_apurado" className="px-3! py-1! text-sm! not-italic font-interface" />;

/** Cartões do topo do DRE (DreSummaryCards). Sem dado suficiente, o cartão diz "Não apurado" em vez de um número enganoso. */
export default function IndicadoresDre({ vendas, cmv, folha, ebitda, ebitdaParcial, resultado, faltaResultado, incompleto, textoPeriodo, variacaoVendas }: Props) {
  const pctCmv = participacao(cmv, vendas);
  const lancado = (v: number | null) => (v === null ? "mês incompleto no período" : `mês incompleto: só ${fmtBRLCurto(v)} lançados`);
  const ref = fmtPct(META_CMV).replace(",0", "");

  return (
    <section className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-5" aria-label="Indicadores do período">
      <KpiCard
        destaque
        icone={IconeBanco}
        rotulo="Vendas (receita bruta)"
        valor={fmtBRLCurto(vendas)}
        detalhe={`${textoPeriodo}, sem a taxa de serviço`}
        variacao={variacaoVendas}
      />
      <KpiCard
        icone={IconeSacola}
        rotulo="CMV (compras)"
        valor={incompleto || pctCmv === null ? naoApurado : fmtPct(pctCmv)}
        detalhe={
          incompleto ? (
            lancado(cmv)
          ) : pctCmv === null ? (
            "sem venda no período"
          ) : (
            <span className="mt-1 inline-flex">
              <StatusDre status={pctCmv > META_CMV ? "acima" : "dentro"} texto={`${pctCmv > META_CMV ? "Acima" : "Dentro"} da referência de ${ref}`} />
            </span>
          )
        }
      />
      <KpiCard
        icone={IconeUsuarios}
        rotulo="Folha de pagamento"
        valor={incompleto || folha === null ? naoApurado : fmtPct(participacao(folha, vendas))}
        detalhe={incompleto ? lancado(folha) : `${fmtBRLCurto(folha)} com encargos`}
      />
      <KpiCard
        icone={IconeGraficoBarras}
        rotulo={ebitdaParcial ? "EBITDA parcial" : "EBITDA"}
        valor={incompleto || ebitda === null ? naoApurado : fmtPct(participacao(ebitda, vendas))}
        detalhe={incompleto ? "mês incompleto no período" : fmtBRLCurto(ebitda)}
      />
      <KpiCard
        icone={IconeTendencia}
        rotulo="Resultado líquido"
        valor={incompleto || resultado === null ? naoApurado : fmtPct(participacao(resultado, vendas))}
        detalhe={
          incompleto
            ? "mês incompleto no período"
            : resultado === null
              ? faltaResultado.length
                ? `faltam ${faltaResultado.join(", ").toLowerCase().replace("irpj / csll", "IRPJ/CSLL")}`
                : "sem lançamentos abaixo do EBITDA"
              : fmtBRLCurto(resultado)
        }
        className="col-span-2 lg:col-span-1"
      />
    </section>
  );
}
