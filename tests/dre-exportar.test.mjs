// Rodar: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { montarDre } from "../lib/dre-calculo.ts";
import { abasDre, nomeArquivo } from "../lib/dre-exportar.ts";

const L = (codigo, ordem, tipo, sinal, pai = null) => ({ codigo, pai, ordem, nome: codigo, tipo, sinal, restrito: false, descricao: null });
const MODELO = [L("vendas", 1, "valor", 1), L("cmv", 2, "valor", -1), L("descontos", 3, "sem_dado", -1), L("ebitda", 4, "calculada", 0), L("cmv_a", 21, "valor", -1, "cmv"), L("equip", 9, "informativo", 0)];
const V = (mes, linha, valor) => ({ mes, linha, valor });

test("planilha do DRE: subcontas recuadas, % da venda, total e estados por extenso", () => {
  const meses = [{ mes: "2026-09", completo: true }, { mes: "2026-10", completo: false }];
  const d = montarDre(MODELO, [V("2026-09", "vendas", 100), V("2026-10", "vendas", 200), V("2026-09", "cmv_a", 40), V("2026-10", "cmv_a", 50)], meses.map((m) => m.mes));
  const [dre, sobre] = abasDre(d, meses, { loja: "Todas", periodo: "set a out", geradoEm: "09/12/2026" });
  assert.deepEqual(dre.linhas[0].map((c) => c.v), ["Conta", "set/2026", "% venda", "out/2026 (parcial)", "% venda", "Total do período", "% venda"]);
  const cmv = dre.linhas.find((r) => r[0].v === "cmv");
  assert.deepEqual([cmv[1].v, cmv[2].v, cmv[5].v, cmv[6].v], [40, 0.4, 90, 0.3]);
  assert.ok(dre.linhas.some((r) => r[0].v === "    cmv_a"));
  assert.equal(dre.linhas.find((r) => r[0].v === "descontos")[1], "sem dado");
  assert.equal(dre.linhas.find((r) => r[0].v === "ebitda (parcial)")[1].negrito, true);
  assert.ok(!dre.linhas.some((r) => r[0]?.v === "equip"), "informativa sem valor fica fora");
  assert.equal(sobre.nome, "Sobre");
});

test("nome de arquivo sem acento nem espaço", () => {
  assert.equal(nomeArquivo(["DRE", "Todas as lojas", "jul/2026 a out/2026"]), "dre_todas-as-lojas_jul-2026-a-out-2026");
});
