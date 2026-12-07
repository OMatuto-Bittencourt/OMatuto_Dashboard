import Link from "next/link";
import { notFound } from "next/navigation";
import SemDre from "@/components/dre/SemDre";
import TabelaItensNota from "@/components/dre/TabelaItensNota";
import TabelaQuebra from "@/components/dre/TabelaQuebra";
import Alert from "@/components/ui/Alert";
import Card from "@/components/ui/Card";
import PageHeader from "@/components/ui/PageHeader";
import { IconeChevronEsquerda, IconeGraficoBarras, IconeRecibo, IconeSacola } from "@/components/ui/icones";
import { notaDre } from "@/lib/dre";
import { urlDre, type ParamsDre } from "@/lib/dre-calculo";
import { contextoDre } from "@/lib/dre-pagina";
import { fmtBRL2, fmtData } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata = { title: "DRE · nota" };

const RE_NUM = /^\d{1,9}$/;
const RE_COD = /^[A-Za-z0-9./-]{1,60}$/;
type Params = ParamsDre & { linha?: string; empresa?: string; fornecedor?: string; nota?: string };

/** Último nível do DRE: os itens de uma nota de compra e como o valor do título foi repartido entre as linhas. */
export default async function Page({ searchParams }: { searchParams: Promise<Params> }) {
  const sp = await searchParams;
  const { empresa = "", fornecedor = "", nota = "" } = sp;
  if (!RE_NUM.test(String(empresa)) || !RE_COD.test(String(fornecedor)) || !RE_COD.test(String(nota))) notFound();
  const ctx = await contextoDre(sp);
  if (ctx.situacao !== "ok") return <SemDre situacao={ctx.situacao} />;
  const { modelo, filtros } = ctx;
  const { itens, partes } = await notaDre(Number(empresa), fornecedor, nota);
  if (!partes.length) notFound();

  const nome = (c: string) => {
    const l = modelo.find((x) => x.codigo === c);
    const pai = modelo.find((x) => x.codigo === l?.pai);
    return pai ? `${pai.nome} · ${l!.nome}` : (l?.nome ?? c);
  };
  const volta = modelo.find((l) => l.codigo === sp.linha);
  const titulos = [...new Map(partes.map((p) => [`${p.titulo}|${p.parcela}`, p])).values()];
  const totalTitulos = titulos.reduce((s, t) => s + t.valor_titulo, 0);
  const totalItens = itens.reduce((s, i) => s + i.valor, 0);
  const porLinha = new Map<string, number>();
  for (const p of partes) porLinha.set(p.linha, (porLinha.get(p.linha) ?? 0) + p.valor);
  const p0 = partes[0];

  return (
    <div className="grid gap-5">
      <nav aria-label="Caminho" className="-mb-2 flex flex-wrap items-center gap-2 text-sm">
        <Link
          href={volta ? urlDre(`/dre/${volta.codigo}`, filtros) : urlDre("/dre", filtros)}
          className="inline-flex items-center gap-1 font-semibold text-brand-red-700 dark:text-red-400"
        >
          <IconeChevronEsquerda className="size-4" /> Voltar {volta ? `a ${volta.nome}` : "ao DRE"}
        </Link>
      </nav>
      <PageHeader titulo={`Nota ${nota}`} descricao={`${p0.fornecedor_nome ?? `Fornecedor ${fornecedor}`} · ${p0.loja_nome ?? "Sem loja"} (${p0.empresa_nome ?? `empresa ${empresa}`})`} />

      <section className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <Card
          titulo={titulos.length === 1 ? "Título a pagar" : "Títulos a pagar"}
          icone={IconeRecibo}
          rodape="O DRE usa o valor do título. Os itens só definem quanto vai para cada linha."
        >
          <ul className="m-0 grid list-none gap-3 p-0">
            {titulos.map((t) => (
              <li key={`${t.titulo}|${t.parcela}`} className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-3 text-sm last:border-0 last:pb-0">
                <span>
                  <b className="font-semibold">Título {t.titulo}</b> · parcela {t.parcela}
                  <span className="block text-[13px] text-foreground-suave">
                    competência {fmtData(t.competencia)} · {t.situacao.toLowerCase()}
                    {t.pagamento ? ` em ${fmtData(t.pagamento)}` : t.vencimento ? ` · vence ${fmtData(t.vencimento)}` : ""}
                  </span>
                </span>
                <b className="tabular-nums">{fmtBRL2(t.valor_titulo)}</b>
              </li>
            ))}
          </ul>
        </Card>
        <Card titulo="Como entra no DRE" icone={IconeGraficoBarras}>
          <TabelaQuebra
            itens={[...porLinha].map(([c, valor]) => ({ id: c, rotulo: nome(c), valor, href: urlDre(`/dre/${c}`, filtros) }))}
            total={totalTitulos}
            rotulo="Linha"
            nomeItens={["linha", "linhas"]}
          />
        </Card>
      </section>

      {itens.length ? (
        <Card
          titulo="Itens da nota"
          icone={IconeSacola}
          rodape={
            Math.abs(totalItens - totalTitulos) >= 0.01
              ? `Os itens somam ${fmtBRL2(totalItens)} e o título, ${fmtBRL2(totalTitulos)}. A diferença (normalmente imposto, frete ou desconto) é repartida na proporção dos itens.`
              : undefined
          }
        >
          <TabelaItensNota itens={itens.map((i) => ({ ...i, linha_nome: nome(i.linha) }))} />
        </Card>
      ) : (
        <Alert variante="info" titulo="Itens não encontrados.">
          Esta nota está no contas a pagar, mas os itens dela não vieram na extração de compras. A classificação usa o tipo do fornecedor.
        </Alert>
      )}
    </div>
  );
}
