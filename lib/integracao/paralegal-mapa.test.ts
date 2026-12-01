import { test } from "node:test";
import assert from "node:assert/strict";
import { tipoDaOS, statusContrato, contratoDaEmpresa } from "./paralegal-mapa.ts";

test("tipoDaOS", () => {
  assert.equal(tipoDaOS("Abertura"), "abertura");
  assert.equal(tipoDaOS("Troca"), "troca");
  assert.equal(tipoDaOS("Novo Regime"), "reenquadramento");
  assert.equal(tipoDaOS("Cancelamento"), "saida");
  assert.equal(tipoDaOS("Alteração"), null);
  assert.equal(tipoDaOS(""), null);
});

test("statusContrato e escolha do contrato", () => {
  const base = { codigoEmpresa: "", cnpj: "", dataEmissao: null, dataAssinado: null };
  assert.equal(statusContrato(base), "em_andamento");
  assert.equal(statusContrato({ ...base, dataEmissao: "2026-01-01" }), "enviado");
  assert.equal(statusContrato({ ...base, dataEmissao: "2026-01-01", dataAssinado: "2026-01-05" }), "assinado");
  const l = [
    { ...base, codigoEmpresa: "10", dataEmissao: "2026-03-01" },
    { ...base, codigoEmpresa: "10", dataEmissao: "2026-01-01", dataAssinado: "2026-01-02" },
    { ...base, cnpj: "12.345.678/0001-90", dataEmissao: "2026-02-01" },
  ];
  assert.equal(contratoDaEmpresa(l, "10", null)?.dataAssinado, "2026-01-02");
  assert.equal(contratoDaEmpresa(l, null, "12345678000190")?.dataEmissao, "2026-02-01");
  assert.equal(contratoDaEmpresa(l, "99", null), null);
});
