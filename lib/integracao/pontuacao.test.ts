import { test } from "node:test";
import assert from "node:assert/strict";
import { itemOk, proximoValor, notasPorDepartamento, notaGeral, ranking, corItem, progressoCliente } from "./pontuacao.ts";

test("contrato só conta ok quando assinado", () => {
  assert.equal(itemOk({ tipo: "contrato", valor: "enviado" }), false);
  assert.equal(itemOk({ tipo: "contrato", valor: "assinado" }), true);
  assert.equal(itemOk({ tipo: "status", valor: "ok" }), true);
  assert.equal(corItem({ tipo: "contrato", valor: "enviado" }), "pend");
  assert.equal(corItem({ tipo: "status", valor: "urgente" }), "urgente");
});

test("ciclo de status", () => {
  assert.equal(proximoValor("status", "pend"), "ok");
  assert.equal(proximoValor("status", "ok"), "urgente");
  assert.equal(proximoValor("status", "urgente"), "pend");
  assert.equal(proximoValor("contrato", "em_andamento"), "enviado");
  assert.equal(proximoValor("contrato", "enviado"), "assinado");
  assert.equal(proximoValor("contrato", "assinado"), "em_andamento");
});

test("nota por departamento e geral", () => {
  const n = notasPorDepartamento([
    { departamento: "DP", tipo: "status", valor: "ok" },
    { departamento: "DP", tipo: "status", valor: "pend" },
    { departamento: "FIN", tipo: "status", valor: "ok" },
    { departamento: "COM", tipo: "contrato", valor: "enviado" },
  ]);
  assert.equal(n.DP, 50);
  assert.equal(n.FIN, 100);
  assert.equal(n.COM, 0);
  assert.equal(n.PARA, null);
  assert.equal(notaGeral(n), 50);
  assert.equal(notaGeral({ DP: null }), null);
});

test("ranking ordena e manda sem nota pro fim", () => {
  const r = ranking([
    { id: 1, empresa: "A", geral: 10, notas: {} },
    { id: 2, empresa: "B", geral: null, notas: {} },
    { id: 3, empresa: "C", geral: 90, notas: {} },
  ]);
  assert.deepEqual(r.map((x) => x.id), [3, 1, 2]);
  assert.deepEqual(ranking(r, "geral", false).map((x) => x.id), [1, 3, 2]);
});

test("progresso do cliente", () => {
  assert.equal(progressoCliente({ a: true, b: false }, ["a", "b"]), 50);
  assert.equal(progressoCliente({}, []), 0);
});
