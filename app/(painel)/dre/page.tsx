import FiltroDre from "@/components/dre/FiltroDre";
import SemDre from "@/components/dre/SemDre";
import TabelaDre from "@/components/dre/TabelaDre";
import Alert from "@/components/ui/Alert";
import KpiCard from "@/components/ui/KpiCard";
import PageHeader from "@/components/ui/PageHeader";
import { IconeBanco, IconeGraficoBarras, IconeSacola, IconeUsuarios } from "@/components/ui/icones";
import { valoresDre } from "@/lib/dre";
import { META_CMV, acharLinha, montarDre, participacao, urlDre, type ParamsDre } from "@/lib/dre-calculo";
import { contextoDre } from "@/lib/dre-pagina";
import { fmtBRL, fmtBRLCurto, fmtData, fmtMes, fmtPct } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata = { title: "DRE" };

export default async function Page({ searchParams }: { searchParams: Promise<ParamsDre> }) {
  const ctx = await contextoDre(await searchParams);
  if (ctx.situacao !== "ok") return <SemDre situacao={ctx.situacao} />;
  const { modelo, meses, periodo, lojas, nomeLoja, filtros } = ctx;

  const linhas = montarDre(modelo, await valoresDre(filtros.de, filtros.ate, filtros.loja), periodo.map((m) => m.mes));
  const total = (codigo: string) => acharLinha(linhas, codigo)?.total ?? null;
  const vendas = total("vendas");
  const cmv = total("cmv");
  const folha = total("folha");
  const ebitda = total("ebitda");
  const aClassificar = total("a_classificar");
  const pctCmv = participacao(cmv, vendas);

  const semDado = linhas.filter((l) => l.tipo === "sem_dado").map((l) => l.nome);
  const parciais = periodo.filter((m) => !m.completo);
  // Com despesa faltando, o percentual parece melhor do que é: some dos cartões, como na Visão geral.
  const incompleto = parciais.length > 0;
  const lancado = (v: number | null) => (v === null ? "mês incompleto" : `mês incompleto: só ${fmtBRLCurto(v)} lançados`);
  const textoPeriodo = filtros.de === filtros.ate ? fmtMes(filtros.de) : `${fmtMes(filtros.de)} a ${fmtMes(filtros.ate)}`;

  return (
    <div className="grid gap-5">
      <PageHeader titulo="DRE" descricao={`${nomeLoja} · ${textoPeriodo} · por competência (o mês em que o custo aconteceu, não o do pagamento).`} />

      <FiltroDre base="/dre" meses={meses} lojas={lojas} de={filtros.de} ate={filtros.ate} loja={filtros.loja} />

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

          <section className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4" aria-label="Indicadores do período">
            <KpiCard destaque icone={IconeBanco} rotulo="Vendas" valor={fmtBRLCurto(vendas)} detalhe={`${textoPeriodo}, sem a taxa de serviço`} />
            <KpiCard
              icone={IconeSacola}
              rotulo="CMV (compras)"
              valor={incompleto ? "–" : fmtPct(pctCmv)}
              detalhe={
                incompleto ? (
                  lancado(cmv)
                ) : pctCmv === null ? (
                  "sem venda no período"
                ) : (
                  <span className={pctCmv > META_CMV ? "font-semibold text-brand-red-700 dark:text-red-400" : undefined}>
                    {pctCmv > META_CMV ? "acima" : "dentro"} da referência de {fmtPct(META_CMV).replace(",0", "")}
                  </span>
                )
              }
            />
            <KpiCard icone={IconeUsuarios} rotulo="Folha" valor={incompleto ? "–" : fmtPct(participacao(folha, vendas))} detalhe={incompleto ? lancado(folha) : `${fmtBRLCurto(folha)} com encargos`} />
            <KpiCard icone={IconeGraficoBarras} rotulo="EBITDA parcial" valor={incompleto ? "–" : fmtPct(participacao(ebitda, vendas))} detalhe={incompleto ? "mês incompleto" : fmtBRLCurto(ebitda)} />
          </section>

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

          <TabelaDre key={`${filtros.de}|${filtros.ate}|${filtros.loja}`} linhas={linhas} meses={periodo} filtros={filtros} />
        </>
      )}
    </div>
  );
}
