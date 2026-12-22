import { test } from "node:test";
import assert from "node:assert/strict";
import { competenciaParaData, montarCamposInforme, montarCamposSp, registrarLogInforme, registrarLogSharepoint } from "./log-sharepoint.ts";
import type { DadosAvisoLucro } from "./notificacao-teams.ts";

const d: DadosAvisoLucro = { evento: "novo", competencia: "2026-10", codigoempresa: 1233, nomeEmpresa: "E&G", codigosocio: 7, nomeSocio: "GABRIEL", rendimento: 42312.89, imposto: 0 };
const env = { SHAREPOINT_TENANT_ID: "t", SHAREPOINT_CLIENT_ID: "i", SHAREPOINT_CLIENT_SECRET: "SEGREDO", SHAREPOINT_SITE_ID: "s", SHAREPOINT_LISTA_LUCROS_ID: "l" };

test("campos seguem o log do Access", () => {
  const c = montarCamposSp(d, "julia@x.com", new Date("2026-11-05T12:00:00Z"));
  assert.equal(c.STATUS, "1º LANÇAMENTO");
  assert.equal(c.CODIGOEMPRESA, 1233);
  assert.equal(c.VALORRENDPAGO, 42312.89);
  assert.equal(c.COMPETENCIA, "2026-10-01T12:00:00Z");
  assert.equal(competenciaParaData("2026-12-31"), "2026-12-01T12:00:00Z");
  assert.equal(montarCamposSp({ ...d, evento: "excluido" }, "x").STATUS, "LANÇAMENTO EXCLUIDO");
  assert.equal(montarCamposSp({ ...d, evento: "alterado" }, "x").STATUS, "LANÇAMENTO ALTERADO");
});

test("sem variáveis fica desligado e não chama a rede", async () => {
  let n = 0;
  const r = await registrarLogSharepoint(d, "x", { env: {}, fetchFn: (async () => { n++; return new Response(null); }) as typeof fetch });
  assert.equal(r, "desligado"); assert.equal(n, 0);
});

test("pega token e grava o item", async () => {
  const urls: string[] = []; let corpo = "";
  const fetchFn = (async (u: string, init?: RequestInit) => {
    urls.push(u);
    if (u.includes("oauth2")) return new Response(JSON.stringify({ access_token: "tk" }), { status: 200 });
    corpo = String(init?.body); return new Response(null, { status: 201 });
  }) as typeof fetch;
  assert.equal(await registrarLogSharepoint(d, "x", { env, fetchFn }), "gravado");
  assert.match(urls[1]!, /sites\/s\/lists\/l\/items/);
  assert.match(corpo, /1º LANÇAMENTO/);
});

test("falhas viram 'falhou' sem vazar segredo", async () => {
  const logs: string[] = []; const orig = console.error;
  console.error = (...a: unknown[]) => { logs.push(a.join(" ")); };
  try {
    assert.equal(await registrarLogSharepoint(d, "x", { env, fetchFn: (async () => new Response(null, { status: 401 })) as typeof fetch }), "falhou");
    assert.equal(await registrarLogSharepoint(d, "x", { env, fetchFn: (async () => { throw new Error("SEGREDO"); }) as typeof fetch }), "falhou");
  } finally { console.error = orig; }
  assert.ok(logs.length === 2 && logs.every((l) => !l.includes("SEGREDO")));
});

const inf = { competencia: "2026-09", codigoempresa: 1302, nomeEmpresa: "JAGUARI LTDA", rendimento: 100, retencao: 20, demaisReceitas: 300, dividendos: 4 };
const envInf = { ...env, SHAREPOINT_LISTA_INFORME_ID: "li" };

test("campos do informe seguem a LogOperacoes do Access", () => {
  const c = montarCamposInforme(inf, "julia@x.com", new Date("2026-11-05T12:00:00Z"));
  assert.deepEqual(c, {
    CODIGOEMPRESA: 1302, RENDIMENTO: 100, RETENCAO: 20, DATALCTOFIS: "2026-09-01T12:00:00Z",
    DATAHORA: "2026-11-05T12:00:00.000Z", NOMEESTAB: "JAGUARI LTDA", RESPONSAVEL: "julia@x.com",
    DEMAIS_RECEITAS: 300, DIVIDENDOS: 4,
  });
});

test("informe: status de alteração/exclusão só vai com a coluna configurada", async () => {
  const c = montarCamposInforme({ ...inf, evento: "alterado" }, "x", new Date("2026-11-05T12:00:00Z"), "STATUS");
  assert.equal(c.STATUS, "LANÇAMENTO ALTERADO");
  assert.equal(montarCamposInforme({ ...inf, evento: "excluido" }, "x", new Date(), "STATUS").STATUS, "LANÇAMENTO EXCLUIDO");
  assert.equal(montarCamposInforme(inf, "x", new Date(), "STATUS").STATUS, "1º LANÇAMENTO");
  assert.ok(!("STATUS" in montarCamposInforme(inf, "x", new Date())));
  // Sem a coluna, alteração/exclusão não grava nada (a linha seria igual à de um lançamento novo).
  let n = 0;
  const f = (async (u: string) => { n++; return u.includes("oauth2") ? new Response(JSON.stringify({ access_token: "tk" })) : new Response(null, { status: 201 }); }) as typeof fetch;
  assert.equal(await registrarLogInforme({ ...inf, evento: "alterado" }, "x", { env: envInf, fetchFn: f }), "desligado");
  assert.equal(n, 0);
  assert.equal(await registrarLogInforme({ ...inf, evento: "excluido" }, "x", { env: { ...envInf, SHAREPOINT_INFORME_STATUS_CAMPO: "STATUS" }, fetchFn: f }), "gravado");
});

test("informe: desligado sem a variável da lista; grava na lista do informe", async () => {
  let n = 0;
  assert.equal(await registrarLogInforme(inf, "x", { env, fetchFn: (async () => { n++; return new Response(null); }) as typeof fetch }), "desligado");
  assert.equal(n, 0);
  const urls: string[] = [];
  const fetchFn = (async (u: string) => {
    urls.push(u);
    return u.includes("oauth2") ? new Response(JSON.stringify({ access_token: "tk" }), { status: 200 }) : new Response(null, { status: 201 });
  }) as typeof fetch;
  assert.equal(await registrarLogInforme(inf, "x", { env: envInf, fetchFn }), "gravado");
  assert.match(urls[1]!, /lists\/li\/items/);
});

test("informe: coluna de tipo só vai se configurada; ganho de capital tem texto próprio", () => {
  const base = { competencia: "2026-11", codigoempresa: 1, nomeEmpresa: "X", rendimento: 0, retencao: 0, demaisReceitas: 500, dividendos: 0 };
  assert.ok(!("TIPO" in montarCamposInforme({ ...base, tipo: "ganho-capital" }, "x", new Date())));
  assert.equal(montarCamposInforme({ ...base, tipo: "ganho-capital" }, "x", new Date(), undefined, "TIPO").TIPO, "GANHO DE CAPITAL");
  assert.equal(montarCamposInforme(base, "x", new Date(), undefined, "TIPO").TIPO, "INFORME DE RENDIMENTOS");
});
