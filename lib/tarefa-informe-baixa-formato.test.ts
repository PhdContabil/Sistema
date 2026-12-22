import { test } from "node:test";
import assert from "node:assert/strict";
import { formasCompetencia, idsParaBaixar, janelaBusca, registrosDe } from "./tarefa-informe-baixa-formato.ts";

test("formas da competência", () => assert.deepEqual(formasCompetencia("2026-11"), ["11/2026", "2026-11"]));

test("baixa só a tarefa aberta da competência certa", () => {
  const json = { records: [
    { id: 1, competencia: "11/2026" },
    { id: 2, competencia: "10/2026" },
    { id: 3, competencia: "11/2026", status: "Concluído" },
    { id: 4, competencia: "11/2026", dataConclusao: "2026-12-01" },
  ] };
  assert.deepEqual(idsParaBaixar(json, "2026-11"), [1]);
});

test("tarefa já concluída (status 3 / dataTermino) não é baixada de novo", () => {
  const json = { records: [
    { id: 1, competencia: "12/2026", status: 3, dataTermino: "2026-12-22T12:00:00.000+00:00" },
    { id: 2, competencia: "12/2026", status: 3 },
    { id: 3, competencia: "12/2026", status: 0, dataTermino: null },
  ] };
  assert.deepEqual(idsParaBaixar(json, "2026-12"), [3]);
});

test("sem competência no registro, usa campo texto igual; senão ignora", () => {
  assert.deepEqual(idsParaBaixar([{ id: 9, ref: "11/2026" }, { id: 10, ref: "x" }], "2026-11"), [9]);
  assert.deepEqual(idsParaBaixar({ foo: 1 }, "2026-11"), []);
});

test("registrosDe aceita varios formatos", () => {
  assert.equal(registrosDe({ content: [{ id: 1 }] }).length, 1);
  assert.equal(registrosDe([{ id: 1 }]).length, 1);
});

test("janela cobre o ano da competência", () => {
  const j = janelaBusca("2026-11");
  assert.ok(j.inicio < Date.UTC(2026, 10, 1) && j.fim > Date.UTC(2027, 5, 1));
});
