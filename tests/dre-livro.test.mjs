// Rodar: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { POR_PAGINA, compactar, detalhar, somarPorMesELinha } from "../lib/dre-livro.ts";

const l = (x) => ({
  origem: "financeiro", competencia: `${x.mes ?? "2026-10"}-05`, mes: "2026-10", loja_id: "a", loja_nome: "Loja A", empresa: 1, empresa_nome: "E1", linha: "folha_salarios",
  fornecedor: "10", fornecedor_nome: "Fulano", serie: "U", titulo: "1", parcela: "1", nota: null, situacao: "ATIVO", vencimento: null, pagamento: null,
  observacao: "obs", valor_titulo: 0, valor: 100, regra: "r", justificativa: "j", ...x,
});
const LIVRO = [
  l({}),
  l({ titulo: "2", valor: 300, loja_id: "b", loja_nome: "Loja B", fornecedor: "20", fornecedor_nome: "Beltrano" }),
  l({ titulo: "3", mes: "2026-09", valor: 50 }),
  l({ titulo: "4", linha: "cmv", valor: 7, loja_id: null, loja_nome: null }),
  l({ titulo: "5", mes: "2026-11", valor: 999 }),
];
const P = { de: "2026-09", ate: "2026-10", linhas: ["folha_salarios"], ocultar: [], pagina: 1 };

test("livro: filtra período, loja, linha, mês e fornecedor, e os grupos somam o total", () => {
  const d = detalhar(LIVRO, P);
  assert.deepEqual([d.total, d.lancamentos, d.fornecedores], [450, 3, 2]);
  assert.deepEqual(d.por_mes.map((m) => [m.mes, m.valor]), [["2026-09", 50], ["2026-10", 400]]);
  for (const g of [d.por_mes, d.por_linha, d.por_loja, d.por_fornecedor]) assert.equal(g.reduce((s, x) => s + x.valor, 0), 450);
  assert.deepEqual(d.pagina.map((x) => x.titulo), ["2", "1", "3"]);
  assert.equal(detalhar(LIVRO, { ...P, loja: "a" }).total, 150);
  assert.equal(detalhar(LIVRO, { ...P, mes: "2026-10" }).total, 400);
  assert.equal(detalhar(LIVRO, { ...P, fornecedor: "20" }).total, 300);
  assert.deepEqual([detalhar(LIVRO, { ...P, loja: "zz" }).total, detalhar(LIVRO, { ...P, loja: "zz" }).pagina], [null, []]);
});

test("livro: nome, observação e justificativa de linha restrita não saem do servidor", () => {
  const d = detalhar(LIVRO, { ...P, ocultar: ["folha_salarios"] });
  assert.equal(d.total, 450);
  assert.ok(!/Fulano|Beltrano|"obs"|"j"|"10"|"20"/.test(JSON.stringify(d)));
  assert.equal(detalhar(LIVRO, { ...P, ocultar: ["folha_salarios"], fornecedor: "10" }).total, null);
  assert.equal(LIVRO[0].fornecedor_nome, "Fulano"); // a máscara não altera o livro guardado
});

test("livro: página, campos internos e soma da tabela", () => {
  const muitos = Array.from({ length: POR_PAGINA + 3 }, (_, i) => l({ titulo: String(i), valor: i + 1 }));
  assert.equal(detalhar(muitos, { ...P, pagina: 2 }).pagina.length, 3);
  assert.ok(!("loja_id" in detalhar(LIVRO, P).pagina[0]) && !("mes" in detalhar(LIVRO, P).pagina[0]));
  const s = somarPorMesELinha(LIVRO, "2026-09", "2026-10");
  assert.deepEqual(s.map((x) => [x.mes, x.linha, x.valor]), [["2026-10", "folha_salarios", 400], ["2026-09", "folha_salarios", 50], ["2026-10", "cmv", 7]]);
  assert.deepEqual(compactar(structuredClone(LIVRO)), LIVRO);
});
