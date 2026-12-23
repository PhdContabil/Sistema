// node --experimental-strip-types --test lib/pessoas/datas-ideias.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { candidaturasAbertas, ideiasEncerradas, ordenarIdeias, quantosDaEsperaEntram } from "./datas-ideias-regras.ts";
import { anoDaOcorrencia, type DataComemorativa } from "./datas-marcos.ts";

const dc = (p: Partial<DataComemorativa>): DataComemorativa => ({
  id: 1, titulo: "x", tipo: "outro", regra: "anual", mes: null, dia: null, data_unica: null, cor: null, ...p,
});

test("vagas: meta é referência; fecha ao atingir; gestão sobrepõe", () => {
  assert.equal(candidaturasAbertas("auto", 5, 4), true);
  assert.equal(candidaturasAbertas("auto", 5, 5), false);
  assert.equal(candidaturasAbertas("auto", 5, 6), false); // 6 por clique simultâneo: continua dentro, mas fechada
  assert.equal(candidaturasAbertas("auto", null, 99), true);
  assert.equal(candidaturasAbertas("fechada", 5, 0), false);
  assert.equal(candidaturasAbertas("aberta", 5, 9), true);
});

test("lista de espera: entra só enquanto houver vaga", () => {
  assert.equal(quantosDaEsperaEntram("auto", 5, 4, 3), 1);
  assert.equal(quantosDaEsperaEntram("auto", 5, 3, 3), 2);
  assert.equal(quantosDaEsperaEntram("auto", 5, 5, 3), 0);
  assert.equal(quantosDaEsperaEntram("fechada", 5, 0, 3), 0);
  assert.equal(quantosDaEsperaEntram("auto", 5, 0, 0), 0);
});

test("prazo das ideias vale até o fim do dia", () => {
  assert.equal(ideiasEncerradas("2027-03-01", "2027-03-01"), false);
  assert.equal(ideiasEncerradas("2027-03-01", "2027-03-02"), true);
  assert.equal(ideiasEncerradas(null, "2027-03-02"), false);
});

test("ano da ocorrência: a próxima a partir de hoje", () => {
  const confra = dc({ regra: "anual", mes: 12, dia: 17 });
  assert.equal(anoDaOcorrencia(confra, "2026-12-23"), 2027);
  assert.equal(anoDaOcorrencia(confra, "2026-12-17"), 2026);
  assert.equal(anoDaOcorrencia(dc({ regra: "mes", mes: 11 }), "2026-12-23"), 2027);
  assert.equal(anoDaOcorrencia(dc({ regra: "mes", mes: 12 }), "2026-12-23"), 2026);
  assert.equal(anoDaOcorrencia(dc({ regra: "pascoa" }), "2026-12-23"), 2027);
  assert.equal(anoDaOcorrencia(dc({ regra: "unica", data_unica: "2027-05-05" }), "2026-12-23"), 2027);
});

test("ideias: aprovadas primeiro, depois as mais novas", () => {
  const l = ordenarIdeias([
    { id: 1, status: "analise" as const }, { id: 2, status: "aprovada" as const }, { id: 3, status: "analise" as const }, { id: 4, status: "nao" as const },
  ]);
  assert.deepEqual(l.map((x) => x.id), [2, 3, 1, 4]);
});
