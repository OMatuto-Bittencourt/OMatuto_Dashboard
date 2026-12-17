// Rodar: npm test   (usa o executor nativo do Node; não precisa de banco)
import assert from "node:assert/strict";
import { test } from "node:test";
import { HORARIOS, mostrarWhatsapp, normalizarWhatsapp, validarAlertas } from "../lib/alertas-regras.ts";

const form = (campos) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(campos)) if (v !== undefined) for (const x of [v].flat()) f.append(k, String(x));
  return f;
};
// Lista como a gaveta manda: campos dest_* repetidos, na mesma ordem, um por pessoa.
const pessoas = (...p) => ({
  dest_id: p.map((x) => x.id ?? ""),
  dest_nome: p.map((x) => x.nome),
  dest_whatsapp: p.map((x) => x.whatsapp),
  dest_alertas: p.map((x) => (x.alertas === false ? "0" : "1")),
  dest_agente: p.map((x) => (x.agente ? "1" : "0")),
});
const MATHEUS = { id: 3, nome: "Matheus", whatsapp: "(19) 99876-5432", agente: true };
const ANA = { nome: "Ana", whatsapp: "11 91234-5678", alertas: false };
const BASE = {
  ativo: "on", dias: [1, 3, 5], hora_envio: "10:30", loja_abaixo: "on", loja_limite_pct: "80", rede_limite_pct: "90",
  ...pessoas(MATHEUS, ANA),
};

test("normaliza e mostra o número", () => {
  assert.equal(normalizarWhatsapp("(19) 99876-5432"), "5519998765432");
  assert.equal(normalizarWhatsapp("+55 19 99876-5432"), "5519998765432");
  assert.equal(normalizarWhatsapp("19 3232-1234"), "551932321234");
  assert.equal(normalizarWhatsapp(""), null);
  assert.equal(normalizarWhatsapp("12345"), "");
  assert.equal(normalizarWhatsapp("(01) 99876-5432"), "", "DDD não começa com 0");
  assert.equal(mostrarWhatsapp("5519998765432"), "(19) 99876-5432");
  assert.equal(mostrarWhatsapp("551932321234"), "(19) 3232-1234");
});

test("horários de 30 em 30 minutos, de 08:00 a 20:00", () => {
  assert.equal(HORARIOS[0], "08:00");
  assert.equal(HORARIOS.at(-1), "20:00");
  assert.equal(HORARIOS.length, 25);
});

test("regras e lista válidas", () => {
  const { regra, destinatarios, erro } = validarAlertas(form(BASE));
  assert.equal(erro, undefined);
  assert.deepEqual(regra.dias_semana, [1, 3, 5]);
  assert.equal(regra.loja_abaixo, true);
  assert.equal(regra.rede_abaixo, false, "checkbox desmarcado não vem no formulário");
  assert.deepEqual(destinatarios, [
    { id: 3, nome: "Matheus", whatsapp: "5519998765432", recebe_alertas: true, agente_ativo: true },
    { id: null, nome: "Ana", whatsapp: "5511912345678", recebe_alertas: false, agente_ativo: false },
  ]);
});

test("linha em branco é ignorada", () => {
  const { destinatarios, erro } = validarAlertas(form({ ...BASE, ...pessoas(MATHEUS, { nome: " ", whatsapp: "" }) }));
  assert.equal(erro, undefined);
  assert.equal(destinatarios.length, 1);
});

test("recusa o que o banco também recusaria", () => {
  assert.match(validarAlertas(form({ ...BASE, ...pessoas({ nome: "", whatsapp: "19 99876-5432" }) })).erro, /Informe o nome/);
  assert.match(validarAlertas(form({ ...BASE, ...pessoas({ nome: "Ana", whatsapp: "123" }) })).erro, /inválido para Ana/);
  assert.match(validarAlertas(form({ ...BASE, ...pessoas(MATHEUS, { ...MATHEUS, id: undefined, nome: "Outro" }) })).erro, /duas vezes/);
  assert.match(validarAlertas(form({ ...BASE, dias: [] })).erro, /pelo menos um dia/);
  assert.match(validarAlertas(form({ ...BASE, hora_envio: "07:00" })).erro, /08:00 e 20:00/);
  assert.match(validarAlertas(form({ ...BASE, loja_limite_pct: "120" })).erro, /entre 30% e 100%/);
  assert.match(validarAlertas(form({ ...BASE, loja_abaixo: undefined })).erro ?? "", /pelo menos um tipo/);
  assert.match(validarAlertas(form({ ...BASE, ...pessoas(ANA) })).erro ?? "", /ninguém da lista/);
});

test("alertas desligados podem ficar sem ninguém na lista", () => {
  const { regra, destinatarios, erro } = validarAlertas(form({ ...BASE, ativo: undefined, ...pessoas() }));
  assert.equal(erro, undefined);
  assert.equal(regra.ativo, false);
  assert.deepEqual(destinatarios, []);
});
