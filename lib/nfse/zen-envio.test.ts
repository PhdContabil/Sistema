import { test } from "node:test";
import assert from "node:assert/strict";
import { decidirEnvio, podeComecarEnvio, timeoutEnvio, recusaDefinitiva, aConferir, acharDocumento, LOCK_ZEN_MS } from "./zen-envio.ts";

test("decidirEnvio: id gravado = pronto, mesmo com marcação ou forçando", () => {
  assert.equal(decidirEnvio({ id: "abc", envioEm: null }), "pronto");
  assert.equal(decidirEnvio({ id: "abc", envioEm: "2026-12-02T10:00:00Z" }), "pronto");
  assert.equal(decidirEnvio({ id: "abc", envioEm: null }, { reenviarConferido: true }), "pronto");
});

test("decidirEnvio: sem id e sem marcação = enviar", () => {
  assert.equal(decidirEnvio({ id: null, envioEm: null }), "enviar");
  assert.equal(decidirEnvio({ id: null, envioEm: null, erro: "HTTP 404: sem permissão" }), "enviar");
});

test("decidirEnvio: marcação sem id = a conferir (nunca reenvia sozinho)", () => {
  assert.equal(decidirEnvio({ id: null, envioEm: "2026-12-02T10:00:00Z" }), "a_conferir");
  assert.equal(decidirEnvio({ id: null, envioEm: null, erro: "ENVIANDO 2026-12-02T10:00:00Z" }), "a_conferir");
  assert.equal(decidirEnvio({ id: null, envioEm: null, erro: "Envio do XML interrompido: confira" }), "a_conferir");
});

test("decidirEnvio: só a ação manual 'conferi, não chegou' libera o reenvio", () => {
  assert.equal(decidirEnvio({ id: null, envioEm: "2026-12-02T10:00:00Z" }, { reenviarConferido: true }), "enviar");
});

test("prazo: não começa com menos de 25 s; timeout termina antes do prazo", () => {
  const agora = 1_000_000;
  assert.equal(podeComecarEnvio(agora + 24_999, agora), false);
  assert.equal(podeComecarEnvio(agora + 25_000, agora), true);
  assert.equal(timeoutEnvio(agora + 30_000, agora), 22_000);
  assert.equal(timeoutEnvio(agora + 120_000, agora), 40_000);
  assert.equal(timeoutEnvio(agora + 5_000, agora), 0);
  assert.ok(LOCK_ZEN_MS > 60_000 * 5);
});

test("recusaDefinitiva: só 4xx (menos 408) limpa a marcação", () => {
  assert.equal(recusaDefinitiva(404), true);
  assert.equal(recusaDefinitiva(400), true);
  assert.equal(recusaDefinitiva(408), false);
  assert.equal(recusaDefinitiva(504), false);
  assert.equal(recusaDefinitiva(502), false);
  assert.equal(recusaDefinitiva(500), false);
  assert.equal(recusaDefinitiva(undefined), false);
});

test("aConferir: por parte", () => {
  assert.deepEqual(aConferir({ zen_documento_id: "1", zen_xml_documento_id: null, zen_xml_envio_em: "x" }), { pdf: false, xml: true });
  assert.deepEqual(aConferir({ zen_documento_id: null, zen_pdf_envio_em: "x", zen_xml_documento_id: null }), { pdf: true, xml: false });
});

test("acharDocumento: casa título + cliente; sem cliente não casa", () => {
  const docs = [
    { Id: "d1", Titulo: "NFS-E 2 - XML - X", CodigoCliente: "c9" },
    { Id: "d2", Titulo: "NFS-e 2 - XML - X", CodigoCliente: "c1" },
    { Id: "d3", Titulo: "NFS-e 3 - XML - X" },
  ];
  assert.equal(acharDocumento(docs, "NFS-e 2 - XML - X", "c1"), "d2");
  assert.equal(acharDocumento({ Documentos: docs }, "NFS-e 2 - XML - X", "c1"), "d2");
  assert.equal(acharDocumento(docs, "NFS-e 3 - XML - X", "c1"), null);
  assert.equal(acharDocumento([{ Id: "d4", Titulo: "T", CodigoCliente: "c1", Cancelado: true }], "T", "c1"), null);
  assert.equal(acharDocumento("html", "T", "c1"), null);
});
