// Rodar: npm test   (usa o executor nativo do Node; não precisa de banco)
import assert from "node:assert/strict";
import { test } from "node:test";
import { acharLinha, buscarLinhas, classeLinha, composicaoReceita, deliveryComTaxa, folhaBate, folhaDoMes, itensDaLinha, lerFiltros, mesAnterior, montarDre, participacao, periodoAnterior, periodoPadrao, serieComFolha, somarCanais, somarFolha, urlDre, variacao } from "../lib/dre-calculo.ts";

const L = (codigo, ordem, tipo, sinal, pai = null) => ({ codigo, pai, ordem, nome: codigo, tipo, sinal, restrito: false, descricao: null });
const MODELO = [
  L("vendas", 100, "valor", 1),
  L("impostos", 200, "valor", -1),
  L("descontos", 300, "sem_dado", -1),
  L("vendas_liquidas", 400, "calculada", 0),
  L("cmv", 500, "valor", -1),
  L("creditos", 700, "sem_dado", 1),
  L("resultado_bruto", 900, "calculada", 0),
  L("folha", 1900, "valor", -1),
  L("ebitda", 2200, "calculada", 0),
  L("depreciacao", 2400, "sem_dado", -1),
  L("ebit", 2500, "calculada", 0),
  L("equipamentos", 2800, "informativo", 0),
  L("cmv_alimentos", 501, "valor", -1, "cmv"),
  L("cmv_bebidas", 502, "valor", -1, "cmv"),
];
// Números reais da rede em out/2026 (relatório da Etapa 1).
const V = (mes, linha, valor) => ({ mes, linha, valor });
const OUT = [V("2026-10", "vendas", 15291660.17), V("2026-10", "impostos", 525908.91), V("2026-10", "cmv_alimentos", 5280044.99), V("2026-10", "cmv_bebidas", 386892.48), V("2026-10", "folha", 2562682.06), V("2026-10", "equipamentos", 132720.42)];
const perto = (a, b) => assert.ok(Math.abs(a - b) < 0.005, `${a} != ${b}`);

test("subtotais em cascata, com o sinal de cada linha", () => {
  const d = montarDre(MODELO, OUT, ["2026-10"]);
  perto(acharLinha(d, "vendas_liquidas").total, 14765751.26);
  perto(acharLinha(d, "cmv").total, 5666937.47);
  perto(acharLinha(d, "resultado_bruto").total, 14765751.26 - 5666937.47);
  perto(acharLinha(d, "ebitda").total, 14765751.26 - 5666937.47 - 2562682.06);
});

test("linha informativa não entra no resultado", () => {
  const sem = montarDre(MODELO, OUT.filter((v) => v.linha !== "equipamentos"), ["2026-10"]);
  const com = montarDre(MODELO, OUT, ["2026-10"]);
  assert.equal(acharLinha(sem, "ebitda").total, acharLinha(com, "ebitda").total);
});

test("sem dado nunca vira zero, e resultado sem base não repete o de cima", () => {
  const d = montarDre(MODELO, OUT, ["2026-10"]);
  assert.equal(acharLinha(d, "descontos").total, null);
  assert.equal(acharLinha(d, "ebit").total, null);
  assert.equal(acharLinha(d, "ebitda").parcial, true);
});

test("mês sem lançamento fica vazio e o total soma só o que existe", () => {
  const d = montarDre(MODELO, [...OUT, V("2026-09", "vendas", 100), V("2026-09", "impostos", 5)], ["2026-09", "2026-10"]);
  assert.deepEqual(acharLinha(d, "cmv_bebidas").valores, [null, 386892.48]);
  perto(acharLinha(d, "vendas").total, 15291760.17);
  perto(acharLinha(d, "vendas_liquidas").valores[0], 95);
  assert.equal(acharLinha(d, "resultado_bruto").valores[0], null);
});

test("valores repetidos da mesma linha e mês são somados; mês fora do período é ignorado", () => {
  const d = montarDre(MODELO, [V("2026-10", "folha", 10), V("2026-10", "folha", 5), V("2026-11", "folha", 99)], ["2026-10"]);
  assert.equal(acharLinha(d, "folha").total, 15);
});

test("percentual e variação não dividem por zero", () => {
  perto(participacao(35, 100), 0.35);
  assert.equal(participacao(10, 0), null);
  assert.equal(participacao(null, 100), null);
  perto(variacao(110, 100), 0.1);
  perto(variacao(50, -100), 1.5);
  assert.equal(variacao(10, 0), null);
  assert.equal(variacao(10, null), null);
});

const MESES = ["05", "06", "07", "08", "09", "10", "11"].map((m) => ({ mes: `2026-${m}`, completo: m >= "07" && m <= "10" }));

test("período padrão = últimos 4 meses completos", () => {
  assert.deepEqual(periodoPadrao(MESES), { de: "2026-07", ate: "2026-10" });
  assert.deepEqual(periodoPadrao(MESES.map((m) => ({ ...m, completo: false }))), { de: "2026-11", ate: "2026-11" });
  assert.equal(periodoPadrao([]), null);
});

test("filtros da URL: valida, inverte período trocado e descarta o que não existe", () => {
  const ler = (sp) => lerFiltros(sp, MESES, ["1492704231666", "3s-8"], ["cmv", "folha"]);
  assert.deepEqual(ler({}), { de: "2026-07", ate: "2026-10", loja: undefined, abertas: [], analise: "vertical" });
  const f = ler({ de: "2026-10", ate: "2026-08", loja: "3s-8", abertas: "cmv,xxx,cmv", analise: "horizontal" });
  assert.deepEqual(f, { de: "2026-08", ate: "2026-10", loja: "3s-8", abertas: ["cmv"], analise: "horizontal" });
  const ruim = ler({ de: "2026-13", ate: "'; drop", loja: "999", abertas: "<b>" });
  assert.deepEqual(ruim, { de: "2026-07", ate: "2026-10", loja: undefined, abertas: [], analise: "vertical" });
  assert.deepEqual([ler({ de: "2026-11" }).de, ler({ de: "2026-11" }).ate], ["2026-11", "2026-11"]);
});

test("o link do detalhe e o de volta preservam os filtros", () => {
  const f = lerFiltros({ de: "2026-08", ate: "2026-10", loja: "3s-8", abertas: "cmv,folha", analise: "horizontal" }, MESES, ["3s-8"], ["cmv", "folha"]);
  const u = new URL(urlDre("/dre/cmv", f, { pagina: 2, mes: undefined }), "http://x");
  assert.equal(u.pathname, "/dre/cmv");
  assert.equal(u.searchParams.get("pagina"), "2");
  assert.equal(u.searchParams.has("mes"), false);
  assert.deepEqual(lerFiltros(Object.fromEntries(u.searchParams), MESES, ["3s-8"], ["cmv", "folha"]), f);
});

test("folha: compara cada loja e item em separado, sem uma diferença esconder a outra", () => {
  const p = (loja_id, item, everest, totvs) => ({ mes: "2026-10", loja_id, loja_nome: `Loja ${loja_id}`, item, everest, totvs });
  const pares = [p("a", "salarios", 100, 110), p("b", "salarios", 110, 100), p("a", "ferias", 50.4, 50)];
  const [sal, fer] = somarFolha(pares, "item");
  assert.deepEqual([sal.everest, sal.totvs, sal.iguais, sal.comparacoes], [210, 210, 0, 2]);
  assert.deepEqual([fer.nome, fer.iguais], ["Férias", 1]);
  assert.deepEqual(somarFolha(pares, "loja_id").map((l) => [l.nome, l.iguais, l.comparacoes]), [["Loja a", 1, 2], ["Loja b", 0, 1]]);
  assert.ok(folhaBate(10, 10.99) && !folhaBate(10, 11));
});

test("folha: cada linha do DRE compara só os itens dela", () => {
  assert.equal(itensDaLinha("folha").length, 5);
  assert.deepEqual(itensDaLinha("folha_salarios"), ["salarios", "pensao"]);
  assert.deepEqual(itensDaLinha("folha_rescisoes"), ["ferias", "rescisoes", "decimo"]);
  assert.deepEqual(itensDaLinha("cmv"), []);
});

test("Visão geral: mês fechado usa o Everest; os outros seguem com o TOTVS", () => {
  const ev = [
    { mes: "2026-10", loja_id: "a", folha: 30, faturamento: 100 },
    { mes: "2026-10", loja_id: "b", folha: 5, faturamento: 0 },
  ];
  assert.equal(folhaDoMes(ev, "2026-11"), null);
  assert.equal(folhaDoMes(ev, "2026-10").get("b"), 5);
  const serie = ["2026-10", "2026-11"].map((mes) => ({ mes, custo_folha: 9, fat_com_folha: 90 }));
  const [out, nov] = serieComFolha(serie, ev);
  assert.deepEqual([out.fonte, out.custo_folha, out.fat_com_folha, out.fat_equipe], ["everest", 30, 100, 90]);
  assert.deepEqual([nov.fonte, nov.custo_folha, nov.fat_com_folha], ["totvs", 9, 90]);
  assert.deepEqual(serieComFolha(serie, []).map((s) => [s.fonte, s.custo_folha]), [["totvs", 9], ["totvs", 9]]);
});

const C = (mes, loja_id, canal, valor) => ({ mes, loja_id, canal, valor });

test("canais somam a linha Vendas, e a diferença do PDV aparece em vez de sumir", () => {
  const canais = [C("2026-08", "a", "Entrega", 30), C("2026-08", "b", "Entrega", 20), C("2026-08", "a", "Mesa", 100), C("2026-08", "a", "Totem", 0)];
  assert.deepEqual(somarCanais(canais, 150), [{ canal: "Mesa", valor: 100 }, { canal: "Entrega", valor: 50 }]);
  assert.deepEqual(somarCanais(canais, 160).at(-1), { canal: "sem-canal", valor: 10 });
  assert.deepEqual(somarCanais(canais, 145).at(-1), { canal: "sem-canal", valor: -5 });
});

test("taxa do iFood ao lado do delivery: sem lançamento é null, não zero", () => {
  const canais = [C("2026-10", "a", "Entrega", 100), C("2026-10", "b", "Entrega", 200), C("2026-10", "a", "Mesa", 900)];
  const taxas = [{ mes: "2026-10", loja_id: "a", valor: 18 }, { mes: "2026-10", loja_id: "a", valor: 2 }];
  assert.deepEqual(deliveryComTaxa(canais, taxas, "loja_id"), [{ chave: "b", delivery: 200, taxa: null }, { chave: "a", delivery: 100, taxa: 20 }]);
  assert.deepEqual(deliveryComTaxa(canais, taxas, "mes"), [{ chave: "2026-10", delivery: 300, taxa: 20 }]);
});

test("modo Valores na URL; valor desconhecido volta para % da venda", () => {
  const ler = (analise) => lerFiltros({ analise }, MESES, [], []).analise;
  assert.deepEqual([ler("valores"), ler("horizontal"), ler("xyz")], ["valores", "horizontal", "vertical"]);
});

test("busca acha subconta, abre o pai e ignora acento e caixa", () => {
  const d = montarDre(MODELO, OUT, ["2026-10"]);
  const r = buscarLinhas(d, "BEBÍDAS".replace("Í", "I"));
  assert.deepEqual([...r.visiveis].sort(), ["cmv", "cmv_bebidas"]);
  assert.deepEqual(r.abrir, ["cmv"]);
  // O pai bate: aparece com todas as subcontas, sem precisar abrir.
  assert.deepEqual([...buscarLinhas(d, "cmv").visiveis].sort(), ["cmv", "cmv_alimentos", "cmv_bebidas"]);
  assert.equal(buscarLinhas(d, "  "), null);
  assert.equal(buscarLinhas(d, "não existe").visiveis.size, 0);
});

test("classe da linha vem do modelo", () => {
  assert.deepEqual(
    ["vendas", "cmv", "ebitda", "equipamentos"].map((c) => classeLinha(MODELO.find((l) => l.codigo === c))),
    ["receita", "despesa", "subtotal", "informativo"],
  );
});

test("período anterior tem a mesma duração e atravessa o ano", () => {
  assert.equal(mesAnterior("2026-01"), "2025-12");
  assert.deepEqual(periodoAnterior("2026-07", "2026-10"), { de: "2026-03", ate: "2026-06" });
  assert.deepEqual(periodoAnterior("2026-02", "2026-02"), { de: "2026-01", ate: "2026-01" });
  assert.deepEqual(periodoAnterior("2026-01", "2026-03"), { de: "2025-10", ate: "2025-12" });
});

test("composição da venda fecha 100% e some com prejuízo", () => {
  const d = montarDre(MODELO, OUT, ["2026-10"]);
  const c = composicaoReceita(d);
  perto(c.reduce((s, f) => s + f.pct, 0), 1);
  perto(c.find((f) => f.id === "outras").pct, 525908.91 / 15291660.17);
  const prejuizo = montarDre(MODELO, [...OUT, V("2026-10", "folha", 20e6)], ["2026-10"]);
  assert.equal(composicaoReceita(prejuizo), null);
});

test("busca ignora subconta sem valor no período (a tabela não a mostra)", () => {
  const d = montarDre(MODELO, OUT.filter((v) => v.linha !== "cmv_bebidas"), ["2026-10"]);
  assert.equal(buscarLinhas(d, "bebidas").visiveis.size, 0);
});
