// Rodar: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { crc32, gerarXlsx } from "../lib/xlsx.ts";

test("crc32 confere com o valor de referência", () => {
  assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
});

test("xlsx: zip com as partes da planilha e texto escapado", () => {
  const b = gerarXlsx([{ nome: "DRE: out/2026", linhas: [["Conta", "Valor"], ["A & <B>", { v: -10.5, formato: "brl", negrito: true }], [null, { v: 0.37, formato: "pct" }]] }]);
  const texto = new TextDecoder().decode(b);
  assert.equal(new DataView(b.buffer).getUint32(0, true), 0x04034b50);
  for (const p of ["[Content_Types].xml", "xl/workbook.xml", "xl/styles.xml", "xl/worksheets/sheet1.xml"]) assert.ok(texto.includes(p), p);
  assert.ok(texto.includes('name="DRE  out 2026"'));
  assert.ok(texto.includes("A &amp; &lt;B&gt;"));
  assert.ok(texto.includes('<c r="B2" s="5"><v>-10.5</v></c>'));
  assert.ok(texto.includes('<c r="B3" s="6"><v>0.37</v></c>'));
});
