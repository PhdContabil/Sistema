import { test } from "node:test";
import assert from "node:assert/strict";
import { acaoReimportacao, dataParaGravar, diferencasTomador, mesclarTomador, mensagemErroSefin } from "./atualizacao.ts";

const ex = (status: string, extra = {}) => ({ rps_serie: "1", rps_numero: 13963, status, ...extra });

test("acaoReimportacao: só pendente/erro atualizam; emitidas e ignoradas ficam", () => {
  assert.equal(acaoReimportacao(undefined), "inserir");
  assert.equal(acaoReimportacao(ex("pendente")), "atualizar");
  assert.equal(acaoReimportacao(ex("erro")), "atualizar");
  for (const s of ["emitida", "manual", "emitindo", "ignorada"]) assert.equal(acaoReimportacao(ex(s)), "manter");
});

test("dataParaGravar: lote > data editada > Questor", () => {
  assert.deepEqual(dataParaGravar("2026-11-30", undefined, null), { data: "2026-11-30", manual: false });
  assert.deepEqual(dataParaGravar("2026-11-30", ex("erro", { data_manual: true, data_prestacao: "2026-11-15" }), null), { data: "2026-11-15", manual: true });
  assert.deepEqual(dataParaGravar("2026-11-30", ex("erro", { data_manual: false, data_prestacao: "2026-11-15" }), null), { data: "2026-11-30", manual: false });
  assert.deepEqual(dataParaGravar("2026-11-30", ex("erro", { data_manual: true, data_prestacao: "2026-11-15" }), "2026-11-01"), { data: "2026-11-01", manual: true });
});

test("diferencasTomador: detecta CEP trocado, ignora caixa/espaços", () => {
  const a = { cpf_cnpj: "1", razao_social: "X", cep: "11740000", logradouro: "Rua A" };
  assert.deepEqual(diferencasTomador(a, { ...a, razao_social: " x " }), []);
  assert.deepEqual(diferencasTomador(a, { ...a, cep: "06754000" }), ["cep"]);
  assert.deepEqual(diferencasTomador(null, a).includes("cep"), true);
});

test("mesclarTomador: mantém IBGE se o CEP não mudou; descarta se mudou", () => {
  const antigo = { cep: "11740000", ibge: "3520400" };
  assert.equal(mesclarTomador(antigo, { cep: "11740-000" }).ibge, "3520400");
  assert.equal(mesclarTomador(antigo, { cep: "06754000" }).ibge, undefined);
  assert.equal(mesclarTomador(antigo, { cep: "06754000", ibge: "3552809" }).ibge, "3552809");
});

test("mensagemErroSefin: dica para erro de endereço", () => {
  assert.match(mensagemErroSefin("E0240: CEP não pertence ao município", ["E0240"]), /Atualizar do Questor/);
  assert.equal(mensagemErroSefin("E0014: DPS duplicada", ["E0014"]), "E0014: DPS duplicada");
});
