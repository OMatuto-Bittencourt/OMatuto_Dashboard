import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import BarChart from "@/components/BarChart";
import ConciliacaoFolha from "@/components/dre/ConciliacaoFolha";
import DeliveryIfood from "@/components/dre/DeliveryIfood";
import FiltroDre from "@/components/dre/FiltroDre";
import SemDre from "@/components/dre/SemDre";
import TabelaFuncionarios from "@/components/dre/TabelaFuncionarios";
import TabelaLancamentos, { type LancamentoTela } from "@/components/dre/TabelaLancamentos";
import TabelaQuebra, { type Quebra } from "@/components/dre/TabelaQuebra";
import Alert from "@/components/ui/Alert";
import Card from "@/components/ui/Card";
import KpiCard from "@/components/ui/KpiCard";
import PageHeader from "@/components/ui/PageHeader";
import { IconeBanco, IconeCalendario, IconeChevronEsquerda, IconeFechar, IconeLoja, IconePercentual, IconeRecibo, IconeSacola, IconeUsuarios } from "@/components/ui/icones";
import { ehAdmin, exigirUsuario } from "@/lib/auth";
import { canaisDre, conciliacaoFolha, detalheLinha, funcionariosDre, taxaIfoodDre, vendasDre } from "@/lib/dre";
import { POR_PAGINA, type DetalheLinha } from "@/lib/dre-livro";
import { CANAL_DELIVERY, META_CMV, SEM_CANAL, deliveryComTaxa, itensDaLinha, participacao, somarCanais, somarFolha, urlDre, type ParamsDre } from "@/lib/dre-calculo";
import { contextoDre } from "@/lib/dre-pagina";
import { div, fmtBRL, fmtBRL2, fmtBRLCurto, fmtInt, fmtMes, fmtPct } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata = { title: "DRE · detalhe" };

const RE_CODIGO = /^\d{1,12}$/;
// Linhas que vêm da venda do PDV: não têm título, só mês e loja.
const DO_PDV = { vendas: "vendas", taxa_servico: "servico" } as const;

type Params = ParamsDre & { mes?: string; fornecedor?: string; pagina?: string };

export default async function Page({ params, searchParams }: { params: Promise<{ linha: string }>; searchParams: Promise<Params> }) {
  const [{ linha: codigo }, sp, usuario] = await Promise.all([params, searchParams, exigirUsuario()]);
  const ctx = await contextoDre(sp);
  if (ctx.situacao !== "ok") return <SemDre situacao={ctx.situacao} />;
  const { modelo, meses, periodo, lojas, nomeLoja, filtros } = ctx;

  const linha = modelo.find((l) => l.codigo === codigo);
  if (!linha || linha.tipo === "calculada" || linha.tipo === "sem_dado") notFound();
  const pai = modelo.find((l) => l.codigo === linha.pai);
  const filhos = modelo.filter((l) => l.pai === codigo);
  const admin = ehAdmin(usuario);
  const nomes = Object.fromEntries(modelo.map((l) => [l.codigo, l.nome]));

  const mes = periodo.some((m) => m.mes === sp.mes) ? (sp.mes as string) : undefined;
  const fornecedor = typeof sp.fornecedor === "string" && RE_CODIGO.test(sp.fornecedor) ? sp.fornecedor : undefined;
  const pagina = Math.min(Math.max(1, Math.trunc(Number(sp.pagina)) || 1), 100_000);
  const base = `/dre/${codigo}`;
  const aqui = { mes, fornecedor };
  const link = (extra: Record<string, string | undefined>, f = filtros, b = base) => urlDre(b, f, { ...aqui, ...extra });

  const codigos = [codigo, ...filhos.map((f) => f.codigo)];
  const ocultar = admin ? [] : modelo.filter((l) => l.restrito).map((l) => l.codigo);
  const campoPdv = codigo in DO_PDV ? DO_PDV[codigo as keyof typeof DO_PDV] : null;
  const itensFolha = fornecedor ? [] : itensDaLinha(codigo);

  const [vendasTodas, detalhe, pares, funcionarios, canais, taxasIfood] = await Promise.all([
    vendasDre(filtros.de, filtros.ate, filtros.loja),
    campoPdv ? null : detalheLinha({ de: filtros.de, ate: filtros.ate, loja: filtros.loja, linhas: codigos, ocultar, mes, fornecedor, pagina }),
    itensFolha.length ? conciliacaoFolha(mes ?? filtros.de, mes ?? filtros.ate, filtros.loja, itensFolha) : [],
    itensFolha.length && usuario.perfil === "master" ? funcionariosDre(mes ?? filtros.de, mes ?? filtros.ate, filtros.loja, itensFolha) : null,
    codigo === "vendas" ? canaisDre(mes ?? filtros.de, mes ?? filtros.ate, filtros.loja) : [],
    codigo === "vendas" ? taxaIfoodDre(mes ?? filtros.de, mes ?? filtros.ate, filtros.loja) : [],
  ]);
  const vendas = vendasTodas.filter((v) => !mes || v.mes === mes);
  const agrupar = (campo: "vendas" | "servico", chave: "mes" | "loja_id") => {
    const m = new Map<string, number>();
    for (const v of vendas) m.set(v[chave], (m.get(v[chave]) ?? 0) + v[campo]);
    return m;
  };
  const vendaMes = agrupar("vendas", "mes");
  const vendaLoja = agrupar("vendas", "loja_id");
  const vendaTotal = vendas.reduce((s, v) => s + v.vendas, 0);

  // Vendas e taxa de serviço usam a mesma tela, montada a partir da venda por loja.
  const nomeDaLoja = Object.fromEntries(vendas.map((v) => [v.loja_id, v.loja_nome]));
  const d: DetalheLinha = detalhe ?? {
    total: vendas.length ? vendas.reduce((s, v) => s + v[campoPdv!], 0) : null,
    lancamentos: 0,
    fornecedores: 0,
    por_mes: [...agrupar(campoPdv!, "mes")].map(([m, valor]) => ({ mes: m, valor, lancamentos: 0 })),
    por_linha: [],
    por_loja: [...agrupar(campoPdv!, "loja_id")].filter(([, v]) => v !== 0).map(([id, valor]) => ({ chave: id, rotulo: nomeDaLoja[id], valor, lancamentos: 0 })),
    por_fornecedor: [],
    pagina: [],
  };

  // Página além do fim (link antigo, filtro trocado): vai para a última que existe.
  if (d.lancamentos > 0 && !d.pagina.length) redirect(link({ pagina: String(Math.ceil(d.lancamentos / POR_PAGINA)) }));

  const total = d.total ?? 0;
  const pct = participacao(d.total, vendaTotal);
  const nMeses = mes ? 1 : periodo.length;
  const meta = codigo === "cmv" && pct !== null && pct > META_CMV;
  const nomeFornecedor = fornecedor && (d.por_fornecedor[0]?.rotulo ?? `código ${fornecedor}`);
  const textoPeriodo = filtros.de === filtros.ate ? fmtMes(filtros.de) : `${fmtMes(filtros.de)} a ${fmtMes(filtros.ate)}`;

  const porLinha: Quebra[] = d.por_linha.map((x) => ({
    id: x.linha,
    rotulo: nomes[x.linha] ?? x.linha,
    valor: x.valor,
    lancamentos: x.lancamentos,
    pctVenda: participacao(x.valor, vendaTotal),
    href: x.linha === codigo ? undefined : link({}, filtros, `/dre/${x.linha}`),
  }));
  const porLoja: Quebra[] = d.por_loja.map((x) => ({
    id: x.chave ?? "sem-loja",
    rotulo: x.rotulo ?? "Sem loja",
    valor: x.valor,
    lancamentos: campoPdv ? undefined : x.lancamentos,
    pctVenda: codigo === "vendas" ? undefined : participacao(x.valor, vendaLoja.get(x.chave ?? "") ?? null),
    href: x.chave && !filtros.loja && lojas.some((l) => l.loja_id === x.chave) ? link({}, { ...filtros, loja: x.chave }) : undefined,
  }));
  const porFornecedor: Quebra[] = d.por_fornecedor.map((x) => ({
    id: x.chave ?? "restrito",
    rotulo: x.chave ? (x.rotulo ?? `código ${x.chave}`) : "Nomes restritos a administradores",
    valor: x.valor,
    lancamentos: x.lancamentos,
    href: x.chave && !fornecedor ? link({ fornecedor: x.chave }) : undefined,
  }));
  const lancamentos: LancamentoTela[] = d.pagina.map((l) => ({
    ...l,
    linha_nome: nomes[l.linha] ?? l.linha,
    oculto: ocultar.includes(l.linha),
    hrefNota:
      l.origem === "nota" && l.fornecedor && l.nota
        ? urlDre("/dre/nota", filtros, { linha: codigo, empresa: l.empresa, fornecedor: l.fornecedor, nota: l.nota })
        : undefined,
  }));

  // Vendas por canal, com a taxa do iFood ao lado do delivery. A taxa só é comparável nos meses completos no Everest.
  const porCanal: Quebra[] = canais.length
    ? somarCanais(canais, total).map((c) => ({
        id: c.canal,
        rotulo: c.canal === CANAL_DELIVERY ? "Delivery" : c.canal === SEM_CANAL ? "Sem canal informado" : c.canal,
        valor: c.valor,
      }))
    : [];
  const mesCompleto = new Set(periodo.filter((m) => m.completo).map((m) => m.mes));
  const deliveryMes = deliveryComTaxa(canais, taxasIfood, "mes").map((l) => ({ ...l, nome: fmtMes(l.chave), completo: mesCompleto.has(l.chave) }));
  const soCompletos = <T extends { mes: string }>(x: T[]) => x.filter((i) => mesCompleto.has(i.mes));
  const deliveryLoja = filtros.loja
    ? []
    : deliveryComTaxa(soCompletos(canais), soCompletos(taxasIfood), "loja_id").map((l) => ({ ...l, nome: nomeDaLoja[l.chave] ?? "Sem loja", completo: true }));

  // Folha: Everest x TOTVS, só nos meses que os dois têm completos.
  const mesesPares = [...new Set(pares.map((p) => p.mes))].sort();
  const soEverest = pares.length
    ? d.por_mes.filter((m) => mesesPares.includes(m.mes)).reduce((s, m) => s + m.valor, 0) - pares.reduce((s, p) => s + p.everest, 0)
    : null;
  const listaMeses = (m: string[]) => (m.length > 1 ? `${m.slice(0, -1).map(fmtMes).join(", ")} e ${fmtMes(m[m.length - 1])}` : fmtMes(m[0]));
  const equipe = funcionarios?.filter((f) => !f.socio) ?? [];
  const socios = funcionarios?.filter((f) => f.socio) ?? [];
  const mesesEquipe = [...new Set(equipe.flatMap((f) => f.meses))].sort();

  const chip = (texto: string, href: string) => (
    <Link
      href={href}
      title="Remover este filtro"
      className="inline-flex items-center gap-1.5 rounded-full border border-brand-red-500/40 bg-brand-red-500/8 px-3 py-1.5 text-[13px] font-semibold text-brand-red-700 no-underline hover:no-underline dark:text-red-300"
    >
      {texto} <IconeFechar className="size-3.5" />
    </Link>
  );

  return (
    <div className="grid gap-5">
      <nav aria-label="Caminho" className="-mb-2 flex flex-wrap items-center gap-2 text-sm">
        <Link href={urlDre("/dre", filtros)} className="inline-flex items-center gap-1 font-semibold text-brand-red-700 dark:text-red-400">
          <IconeChevronEsquerda className="size-4" /> Voltar ao DRE
        </Link>
        {pai && (
          <>
            <span className="text-muted-foreground">/</span>
            <Link href={link({}, filtros, `/dre/${pai.codigo}`)} className="text-foreground-suave">
              {pai.nome}
            </Link>
          </>
        )}
      </nav>
      <PageHeader titulo={linha.nome} descricao={`${nomeLoja} · ${textoPeriodo}.${linha.descricao ? ` ${linha.descricao}` : ""}`} />

      <FiltroDre base={base} meses={meses} lojas={lojas} de={filtros.de} ate={filtros.ate} loja={filtros.loja} />
      {(mes || fornecedor) && (
        <div className="-mt-2 flex flex-wrap items-center gap-2 text-sm text-foreground-suave">
          Mostrando só: {mes && chip(fmtMes(mes), link({ mes: undefined }))}
          {fornecedor && chip(nomeFornecedor!, link({ fornecedor: undefined }))}
        </div>
      )}

      {d.total === null ? (
        <Alert variante="info" titulo="Sem lançamentos.">
          {linha.nome} não tem nada lançado com esses filtros. Escolha outro mês ou outra loja.
        </Alert>
      ) : (
        <>
          <section className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4" aria-label="Indicadores da linha">
            <KpiCard destaque icone={IconeBanco} rotulo="Total" valor={fmtBRLCurto(total)} detalhe={fmtBRL2(total)} />
            <KpiCard
              icone={IconePercentual}
              rotulo="% da venda"
              valor={codigo === "vendas" ? "100%" : fmtPct(pct)}
              detalhe={meta ? <span className="font-semibold text-brand-red-700 dark:text-red-400">referência: até 35%</span> : `venda de ${fmtBRLCurto(vendaTotal)}`}
            />
            <KpiCard icone={IconeCalendario} rotulo="Média por mês" valor={fmtBRLCurto(div(total, nMeses))} detalhe={nMeses === 1 ? "1 mês" : `${nMeses} meses`} />
            {campoPdv ? (
              <KpiCard icone={IconeLoja} rotulo="Lojas" valor={fmtInt(d.por_loja.length)} detalhe="com valor no período" />
            ) : (
              <KpiCard
                icone={IconeRecibo}
                rotulo="Lançamentos"
                valor={fmtInt(d.lancamentos)}
                detalhe={d.fornecedores ? `${fmtInt(d.fornecedores)} ${d.fornecedores === 1 ? "fornecedor" : "fornecedores"}` : "nomes restritos"}
              />
            )}
          </section>

          <section className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
            {!mes && periodo.length > 1 && (
              <Card titulo="Por mês" icone={IconeCalendario} cantoDestaque rodape={!campoPdv && periodo.some((m) => !m.completo) ? "Barra clara = mês incompleto no Everest." : undefined}>
                <BarChart
                  titulo={`${linha.nome} por mês`}
                  formato="brl"
                  dados={periodo.map((m) => {
                    const x = d.por_mes.find((p) => p.mes === m.mes);
                    const p = participacao(x?.valor ?? null, vendaMes.get(m.mes) ?? null);
                    return {
                      rotulo: fmtMes(m.mes),
                      rotuloCurto: fmtMes(m.mes).slice(0, 3),
                      valor: x?.valor ?? 0,
                      destaque: m.completo || campoPdv !== null,
                      detalhe: codigo === "vendas" ? [] : [`${fmtPct(p)} da venda`],
                    };
                  })}
                />
              </Card>
            )}
            {porLinha.length > 1 && (
              <Card titulo="Por subcategoria" icone={IconeSacola}>
                <TabelaQuebra itens={porLinha} total={total} rotulo="Subcategoria" nomeItens={["subcategoria", "subcategorias"]} />
              </Card>
            )}
            {porCanal.length > 0 && (
              <Card titulo="Por canal" icone={IconeSacola}>
                <TabelaQuebra
                  itens={porCanal}
                  total={total}
                  rotulo="Canal"
                  nomeItens={["canal", "canais"]}
                  nota={`Soma ${fmtBRL2(total)}, igual à linha Vendas. Sem a taxa de serviço.${porCanal.some((c) => c.id === SEM_CANAL) ? " “Sem canal informado” é a diferença entre dois relatórios do próprio PDV." : ""}`}
                />
              </Card>
            )}
            {!filtros.loja && (
              <Card titulo="Por loja" icone={IconeLoja}>
                <TabelaQuebra
                  itens={porLoja}
                  total={total}
                  rotulo="Loja"
                  nomeItens={["loja", "lojas"]}
                  nota={codigo === "vendas" ? undefined : "% da venda = valor da linha ÷ venda da própria loja no período."}
                />
              </Card>
            )}
            {porFornecedor.length > 0 && !fornecedor && (
              <Card titulo={codigo.startsWith("fin") ? "Por operadora ou fornecedor" : "Por fornecedor"} icone={IconeUsuarios}>
                <TabelaQuebra
                  itens={porFornecedor}
                  total={total}
                  rotulo="Fornecedor"
                  nomeItens={["fornecedor", "fornecedores"]}
                  nota={d.por_fornecedor.length === 200 ? "Mostrando os 200 maiores." : undefined}
                />
              </Card>
            )}
          </section>

          {deliveryMes.length > 0 && <DeliveryIfood meses={deliveryMes} lojas={deliveryLoja} hrefTaxa={link({}, filtros, "/dre/fin_ifood")} />}

          {pares.length > 0 && (
            <ConciliacaoFolha
              itens={somarFolha(pares, "item")}
              lojas={filtros.loja ? [] : somarFolha(pares, "loja_id").map((l) => ({ ...l, href: link({}, { ...filtros, loja: l.chave }) }))}
              soEverest={soEverest}
              textoMeses={listaMeses(mesesPares)}
            />
          )}

          {campoPdv ? (
            <Alert variante="info">
              Este valor vem da venda do PDV (Colibri e 3S), dia a dia. O detalhe por dia, hora e meio de pagamento está em{" "}
              <Link href={`/vendas?mes=${mes ?? filtros.ate}${filtros.loja ? `&loja=${filtros.loja}` : ""}`} className="font-semibold text-inherit underline underline-offset-2">
                Vendas
              </Link>
              .
            </Alert>
          ) : (
            <Card
              titulo="Lançamentos"
              icone={IconeRecibo}
              rodape={`${d.lancamentos === 1 ? "O lançamento soma" : `Os ${fmtInt(d.lancamentos)} lançamentos somam`} ${fmtBRL2(total)}, o valor da linha no DRE. Nota com itens de linhas diferentes aparece só com a parte desta linha.`}
            >
              <TabelaLancamentos linhas={lancamentos} total={d.lancamentos} pagina={pagina} porPagina={POR_PAGINA} url={link({})} />
            </Card>
          )}

          {funcionarios && (
            <TabelaFuncionarios
              linhas={equipe}
              nota={[
                "Só o perfil master vê esta tabela.",
                equipe.length ? `Soma ${fmtBRL2(equipe.reduce((s, f) => s + f.total, 0))} em ${listaMeses(mesesEquipe)}, pelo TOTVS.` : "",
                "Ela abre a folha do Everest por pessoa e não é somada de novo ao DRE. Só entra quem está em empresa ligada a uma loja.",
                socios.length ? `Ficam fora ${fmtInt(socios.length)} cadastros de sócios (${fmtBRL2(socios.reduce((s, f) => s + f.total, 0))} de pró-labore), que não estão na folha do Everest.` : "",
              ]
                .filter(Boolean)
                .join(" ")}
            />
          )}
        </>
      )}
    </div>
  );
}
