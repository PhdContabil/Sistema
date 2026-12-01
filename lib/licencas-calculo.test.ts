// node --experimental-strip-types --test lib/licencas-calculo.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { cnpjValido, interpretar, parseDataBR, prazoTexto, situacaoEmpresa } from "./licencas-calculo.ts";

const HOJE = "2026-12-01";

test("parseDataBR", () => {
  assert.equal(parseDataBR("31/12/2012"), "2012-12-31");
  assert.equal(parseDataBR("17/01/208"), null);
  assert.equal(parseDataBR("31/02/2026"), null);
  assert.equal(parseDataBR(""), null);
});

test("interpretar: datas", () => {
  assert.equal(interpretar("04/03/2027", HOJE).estado, "vigente");
  assert.equal(interpretar("13/11/2026", HOJE).estado, "vencida");
  assert.equal(interpretar("22/12/2026", HOJE).estado, "vencendo");
  assert.equal(interpretar("22/12/2026", HOJE).dias, 21);
  assert.equal(interpretar("22/12/2026", HOJE, 10).estado, "vigente");
  assert.equal(interpretar("01/12/2026", HOJE).dias, 0);
});

test("interpretar: textos da planilha", () => {
  assert.equal(interpretar("Sem C.L.I.", HOJE).estado, "sem_licenca");
  assert.equal(interpretar("Não possui", HOJE).estado, "sem_licenca");
  assert.equal(interpretar("Cassado/Vencido", HOJE).estado, "cassada");
  assert.equal(interpretar("cassado/Vencido", HOJE).estado, "cassada");
  assert.equal(interpretar("DEFERIDO SEM DATA", HOJE).estado, "deferida");
  assert.equal(interpretar("Em analise", HOJE).estado, "em_analise");
  assert.equal(interpretar("C.L.I.", HOJE).estado, "junto_cli");
  assert.equal(interpretar("Sem informação", HOJE).estado, "sem_info");
  assert.equal(interpretar("sem informação", HOJE).estado, "sem_info");
  assert.equal(interpretar("Sem data", HOJE).estado, "sem_info");
  assert.equal(interpretar("", HOJE).estado, "sem_info");
  assert.equal(interpretar(null, HOJE).estado, "sem_info");
  assert.equal(interpretar("CPF", HOJE).estado, "pessoa_fisica");
  assert.equal(interpretar("Não se aplica", HOJE).estado, "nao_se_aplica");
  assert.equal(interpretar("AVCB", HOJE).estado, "outro");
  assert.equal(interpretar("17/01/208", HOJE).estado, "outro");
});

test("Municipal 'C.L.I.' herda a situação da C.L.I.", () => {
  const s = situacaoEmpresa({ visa: "Sem informação", cli: "22/12/2026", municipal: "C.L.I." }, HOJE);
  assert.equal(s.municipal.estado, "vencendo");
  assert.equal(s.municipal.viaCli, true);
  assert.equal(s.geral, "vencendo");
  assert.equal(s.acao, "Renovar em 21 dias");
});

test("geral = pior situação", () => {
  assert.equal(situacaoEmpresa({ visa: "Sem informação", cli: "Sem C.L.I.", municipal: "31/12/2012" }, HOJE).geral, "vencida");
  assert.equal(situacaoEmpresa({ visa: "Sem informação", cli: "Sem C.L.I.", municipal: "15/02/2027" }, HOJE).geral, "sem_licenca");
  assert.equal(situacaoEmpresa({ visa: "Sem informação", cli: "04/03/2027", municipal: "01/01/2028" }, HOJE).geral, "em_dia");
  assert.equal(situacaoEmpresa({ visa: "Sem informação", cli: "Sem informação", municipal: "Sem informação" }, HOJE).geral, "pendente");
  assert.equal(situacaoEmpresa({ visa: "Não se aplica", cli: "Não se aplica", municipal: "Não se aplica" }, HOJE).geral, "sem_exigencia");
  assert.equal(situacaoEmpresa({ visa: "CPF", cli: "CPF", municipal: "CPF" }, HOJE).geral, "pessoa_fisica");
  assert.equal(situacaoEmpresa({ visa: "", cli: "", municipal: "" }, HOJE).geral, "pendente");
});

test("cnpjValido", () => {
  assert.equal(cnpjValido("44569408000154"), true);
  assert.equal(cnpjValido("569136850001.11"), false);
  assert.equal(cnpjValido("5489675802"), false);
});

test("prazoTexto", () => {
  assert.equal(prazoTexto(null), "");
  assert.equal(prazoTexto(0), "vence hoje");
  assert.equal(prazoTexto(7), "faltam 7 dias");
  assert.equal(prazoTexto(120), "faltam 4 meses");
  assert.equal(prazoTexto(-1), "venceu ontem");
  assert.equal(prazoTexto(-20), "venceu há 20 dias");
  assert.equal(prazoTexto(-5083), "venceu há 14 anos");
  assert.equal(prazoTexto(1600), "faltam 4 anos");
});
