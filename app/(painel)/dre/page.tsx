import AnaliseDesempenho from "@/components/dre/AnaliseDesempenho";
import FiltroDre from "@/components/dre/FiltroDre";
import IndicadoresDre from "@/components/dre/IndicadoresDre";
import SemDre from "@/components/dre/SemDre";
import TabelaDre from "@/components/dre/TabelaDre";
import Alert from "@/components/ui/Alert";
import type { Variacao } from "@/components/ui/KpiCard";
import PageHeader from "@/components/ui/PageHeader";
import { valoresDre, vendasDre } from "@/lib/dre";
import { acharLinha, composicaoReceita, montarDre, participacao, periodoAnterior, urlDre, type ParamsDre } from "@/lib/dre-calculo";
import { contextoDre } from "@/lib/dre-pagina";
import { fmtBRL, fmtData, fmtMes, fmtPct } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata = { title: "DRE" };

export default async function Page({ searchParams }: { searchParams: Promise<ParamsDre> }) {
  const ctx = await contextoDre(await searchParams);
  if (ctx.situacao !== "ok") return <SemDre situacao={ctx.situacao} />;
  const { modelo, meses, periodo, lojas, nomeLoja, filtros } = ctx;

  const anterior = periodoAnterior(filtros.de, filtros.ate);
  const [valores, vendasAntes] = await Promise.all([valoresDre(filtros.de, filtros.ate, filtros.loja), vendasDre(anterior.de, anterior.ate, filtros.loja)]);
  const linhas = montarDre(modelo, valores, periodo.map((m) => m.mes));
  const linha = (codigo: string) => acharLinha(linhas, codigo);
  const total = (codigo: string) => linha(codigo)?.total ?? null;
  const vendas = total("vendas");
  const ebitda = linha("ebitda");
  const aClassificar = total("a_classificar");

  const semDado = linhas.filter((l) => l.tipo === "sem_dado").map((l) => l.nome);
  const ordemEbitda = modelo.find((l) => l.codigo === "ebitda")?.ordem ?? Infinity;
  const faltaResultado = linhas.filter((l) => l.tipo === "sem_dado" && l.ordem > ordemEbitda).map((l) => l.nome);
  const parciais = periodo.filter((m) => !m.completo);
  // Com despesa faltando, o percentual parece melhor do que é: some dos cartões, como na Visão geral.
  const incompleto = parciais.length > 0;
  const textoPeriodo = filtros.de === filtros.ate ? fmtMes(filtros.de) : `${fmtMes(filtros.de)} a ${fmtMes(filtros.ate)}`;

  // Vendas contra o período anterior de mesma duração, só se ele tiver venda em todos os meses (senão a comparação engana).
  const mesesAntes = new Set(vendasAntes.map((v) => v.mes));
  const nMeses = periodo.length;
  const somaAntes = vendasAntes.reduce((s, v) => s + v.vendas, 0);
  const variacaoVendas: Variacao | null =
    vendas !== null && mesesAntes.size === nMeses && somaAntes > 0
      ? {
          valor: (vendas - somaAntes) / somaAntes,
          tipo: "percentual",
          melhor: "alta",
          rotulo: "vs. período anterior",
          titulo: `Contra ${anterior.de === anterior.ate ? fmtMes(anterior.de) : `${fmtMes(anterior.de)} a ${fmtMes(anterior.ate)}`}: ${fmtBRL(somaAntes)}`,
        }
      : null;

  const vendasLinha = linha("vendas");
  const serieEbitda = periodo.map((m, i) => ({
    mes: m.mes,
    pct: participacao(ebitda?.valores[i] ?? null, vendasLinha?.valores[i] ?? null),
    valor: ebitda?.valores[i] ?? null,
    completo: m.completo,
  }));

  return (
    <div className="grid gap-5">
      <PageHeader titulo="DRE" descricao={`${nomeLoja} · ${textoPeriodo} · por competência (o mês em que o custo aconteceu, não o do pagamento).`} />

      <div className="print:hidden">
        <FiltroDre base="/dre" meses={meses} lojas={lojas} de={filtros.de} ate={filtros.ate} loja={filtros.loja} />
      </div>

      {linhas.every((l) => l.total === null) ? (
        <Alert variante="info" titulo="Sem lançamentos.">
          Não há vendas nem despesas para {nomeLoja} neste período. Escolha outro mês ou outra loja.
        </Alert>
      ) : (
        <>
          {parciais.length > 0 && (
            <Alert variante="perigo" titulo={parciais.length === 1 ? "Mês incompleto:" : "Meses incompletos:"}>
              {parciais.map((m) => fmtMes(m.mes)).join(", ")}. O contas a pagar do Everest vai até {fmtData(parciais[0].lancado_ate)} e começa em junho/2026, então
              faltam despesas e o resultado da tabela aparece maior do que é. Os percentuais dos cartões voltam quando o período só tiver meses completos.
            </Alert>
          )}

          <IndicadoresDre
            vendas={vendas}
            cmv={total("cmv")}
            folha={total("folha")}
            ebitda={ebitda?.total ?? null}
            ebitdaParcial={!!ebitda?.parcial}
            resultado={total("resultado_liquido")}
            faltaResultado={faltaResultado}
            incompleto={incompleto}
            textoPeriodo={textoPeriodo}
            variacaoVendas={variacaoVendas}
          />

          <Alert titulo="Resultado parcial, não é o lucro final.">
            Ainda não há dado no banco para: {semDado.join(", ").toLowerCase().replace("irpj / csll", "IRPJ/CSLL")}.
            {aClassificar !== null && (
              <>
                {" "}
                Além disso, {fmtBRL(aClassificar)} ({fmtPct(participacao(aClassificar, vendas))} da venda) estão em{" "}
                <a href={urlDre("/dre/a_classificar", filtros)} className="font-semibold text-inherit underline underline-offset-2">
                  A classificar
                </a>{" "}
                e já foram subtraídos.
              </>
            )}
          </Alert>

          <AnaliseDesempenho
            composicao={incompleto ? null : composicaoReceita(linhas)}
            semComposicao={
              incompleto
                ? "Com mês incompleto no período, faltam despesas e a divisão da venda ficaria errada. Escolha só meses completos."
                : "A divisão da venda só aparece quando CMV, folha e EBITDA estão apurados e positivos."
            }
            serie={serieEbitda}
            notaSerie={
              ebitda?.parcial
                ? `EBITDA parcial: ${semDado.filter((n) => (modelo.find((l) => l.nome === n)?.ordem ?? 0) < ordemEbitda).join(", ").toLowerCase()} ainda sem dado.${incompleto ? " Ponto vazado = mês incompleto." : ""}`
                : incompleto
                  ? "Ponto vazado = mês incompleto: o EBITDA aparece maior do que é."
                  : undefined
            }
          />

          <TabelaDre key={`${filtros.de}|${filtros.ate}|${filtros.loja}`} linhas={linhas} meses={periodo} filtros={filtros} nomeLoja={nomeLoja} textoPeriodo={textoPeriodo} />
        </>
      )}
    </div>
  );
}
