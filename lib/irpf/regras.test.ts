import { test } from "node:test";
import assert from "node:assert/strict";
import { cpfValido, fmtCpf, normStatus, quotas, ultimoDiaUtil, variacao } from "./regras.ts";

test("variação igual à con_variacao do Access", () => {
  const r = variacao({ recpj: 100000, renint: 5000 }, { contpo: 10000, despmedicas: 2000, bensdanoanterior: 50000, bensdano: 120000, doranoanterior: 10000, dorano: 0 });
  // 105000 − (10000 + 2000 + 70000 + 10000) = 13000
  assert.equal(r.saldo, 13000);
  assert.equal(r.descoberto, false);
});

test("quotas: mínimo R$ 50, até 8, vencimento último dia útil", () => {
  assert.equal(quotas(90, 8, 2026).length, 1);
  assert.equal(quotas(300, 8, 2026).length, 6);
  const q = quotas(1000.01, 3, 2026);
  assert.equal(q.reduce((s, x) => s + x.valor, 0).toFixed(2), "1000.01");
  assert.equal(q[0].vencimento, "2026-05-29");
  assert.equal(ultimoDiaUtil(2026, 8), "2026-08-31");
});

test("cpf e status", () => {
  assert.equal(fmtCpf("8459153800"), "084.591.538-00");
  assert.equal(cpfValido("529.982.247-25"), true);
  assert.equal(cpfValido("111.111.111-11"), false);
  assert.equal(normStatus("EM DIGITAÇAO"), "EM DIGITAÇÃO");
  assert.equal(normStatus(""), "NÃO INICIADO");
});
