import { test } from "node:test";
import assert from "node:assert/strict";
import { esperaMs, elegivel, motivoAgrupado, proximaRodada, emPool } from "./agendador.ts";

test("backoff cresce até 6 h e, depois de 40 tentativas, 1 vez por dia; nunca desiste", () => {
  assert.equal(esperaMs(0), 0);
  assert.equal(esperaMs(2), 30 * 60_000);
  assert.equal(esperaMs(25), 90 * 60_000);
  assert.equal(esperaMs(39), 120 * 60_000);
  assert.equal(esperaMs(1111), 24 * 3600_000);
  const agora = Date.parse("2026-12-01T12:00:00Z");
  assert.ok(elegivel({ pdf_tentativas: 1111, pdf_ultima_tentativa: "2026-11-30T11:59:00Z" }, agora));
  assert.ok(!elegivel({ pdf_tentativas: 1111, pdf_ultima_tentativa: "2026-12-01T05:59:00Z" }, agora));
  assert.ok(!elegivel({ pdf_tentativas: 2, pdf_ultima_tentativa: "2026-12-01T11:50:00Z" }, agora));
  assert.ok(elegivel({ pdf_tentativas: 0, pdf_ultima_tentativa: null }, agora));
});

test("motivo agrupado", () => {
  assert.match(motivoAgrupado("/danfse/1: HTTP 503: <html>", null), /ADN.*503/);
  assert.equal(motivoAgrupado("x", "Cliente não cadastrado no Zen (CRM > Clientes)."), "Zen: cliente não cadastrado");
  assert.match(motivoAgrupado("tempo esgotado", null), /tempo esgotado/);
  assert.match(motivoAgrupado(null, null, "XML"), /XML/);
  assert.match(motivoAgrupado(null, "falha no upload", "XML"), /^Zen: falha/);
});

test("próxima rodada na hora cheia", () => {
  assert.equal(proximaRodada(new Date("2026-12-01T18:46:00Z")).toISOString(), "2026-12-01T19:00:00.000Z");
});

test("pool respeita concorrência e prazo", async () => {
  let ativos = 0, max = 0;
  const n = await emPool([1, 2, 3, 4, 5, 6], 2, Date.now() + 5000, async () => { ativos++; max = Math.max(max, ativos); await new Promise((r) => setTimeout(r, 5)); ativos--; });
  assert.equal(n, 6); assert.equal(max, 2);
  assert.equal(await emPool([1, 2], 2, Date.now() - 1, async () => {}), 0);
});
