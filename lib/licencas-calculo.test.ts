// node --experimental-strip-types --test lib/licencas-calculo.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { cnpjValido, interpretar, isoParaBR, parseDataBR, prazoTexto, situacaoEmpresa, temCremesp, validarValorLicenca, licencaEditavel, vencimentosProximos, htmlRelatorioVencimentos, pareceMei } from "./licencas-calculo.ts";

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

test("CREMESP: só quem tem o registro é controlado", () => {
  assert.equal(temCremesp("CRM-SP"), true);
  assert.equal(temCremesp("CREMESP"), true);
  assert.equal(temCremesp("CRO"), false);
  assert.equal(temCremesp(null), false);
  const base = { visa: "01/01/2030", cli: "01/01/2030", municipal: "C.L.I." };
  const sem = situacaoEmpresa({ ...base, conselho: "CRO", conselho_venc: "01/12/2020" }, HOJE);
  assert.equal(sem.conselho.estado, "nao_se_aplica");
  assert.equal(sem.geral, "em_dia");
  const com = situacaoEmpresa({ ...base, conselho: "CRM-SP", conselho_venc: "10/12/2026" }, HOJE);
  assert.equal(com.conselho.estado, "vencendo");
  assert.equal(com.geral, "vencendo");
  const vencido = situacaoEmpresa({ ...base, conselho: "CRM-SP", conselho_venc: "10/11/2026" }, HOJE);
  assert.equal(vencido.geral, "vencida");
});

test("validarValorLicenca: só data válida ou situação conhecida", () => {
  assert.deepEqual(validarValorLicenca("visa", " 5/3/2028 "), { ok: true, valor: "05/03/2028" });
  assert.equal(validarValorLicenca("visa", "13/20/2031").ok, false);
  assert.equal(validarValorLicenca("visa", "17/01/208").ok, false);
  assert.equal(validarValorLicenca("visa", "31/12/1999").ok, false);
  assert.deepEqual(validarValorLicenca("cli", "Sem licença"), { ok: true, valor: "Não possui" });
  assert.deepEqual(validarValorLicenca("cli", "em analise"), { ok: true, valor: "Em análise" });
  assert.deepEqual(validarValorLicenca("municipal", "C.L.I."), { ok: true, valor: "C.L.I." });
  assert.equal(validarValorLicenca("visa", "C.L.I.").ok, false);
  assert.deepEqual(validarValorLicenca("visa", ""), { ok: true, valor: "" });
  assert.equal(validarValorLicenca("visa", "AVCB").ok, false);
  assert.equal(isoParaBR("2028-08-25"), "25/08/2028");
});

test("edição só fora do 'em dia'", () => {
  assert.equal(licencaEditavel("vigente"), false);
  for (const e of ["vencendo", "vencida", "cassada", "sem_info", "sem_licenca", "em_analise", "deferida"] as const) assert.equal(licencaEditavel(e), true);
});

test("relatório: vence em até 30 dias", () => {
  const linhas = [
    { aba: "todas", empresa: "A LTDA", cod_empresa: 1, municipio: "São Paulo", visa: "10/12/2026", cli: "05/12/2026", municipal: "C.L.I.", conselho: null, conselho_venc: null },
    { aba: "todas", empresa: "B LTDA", cod_empresa: 2, municipio: null, visa: "01/03/2028", cli: "30/12/2026", municipal: "31/01/2027", conselho: "CRM-SP", conselho_venc: "20/12/2026" },
    { aba: "medicos", empresa: "C CLINICA", cod_empresa: 3, municipio: null, visa: "15/12/2026", cli: "Não possui", municipal: null, conselho: null, conselho_venc: null },
    { aba: "todas", empresa: "D LTDA", cod_empresa: 4, municipio: null, visa: "01/11/2026", cli: "Sem informação", municipal: "Não se aplica", conselho: null, conselho_venc: null },
  ];
  const r = vencimentosProximos(linhas, HOJE, 30);
  assert.deepEqual(r.map((x) => `${x.cod}:${x.licenca}:${x.data}`), [
    "1:C.L.I.:2026-12-05", "1:VISA:2026-12-10", "3:VISA:2026-12-15", "2:Conselho de classe:2026-12-20", "2:C.L.I.:2026-12-30",
  ]);
  const html = htmlRelatorioVencimentos(r, HOJE, 30, "https://x/y", 1);
  assert.ok(html.includes("A LTDA") && html.includes("05/12/2026") && html.includes("já estão com licença vencida"));
  assert.ok(htmlRelatorioVencimentos([], HOJE, 30, "https://x/y", 0).includes("Nenhuma licença vence"));
});

test("pareceMei: razão social no padrão de MEI", () => {
  assert.equal(pareceMei("JANAINA CELINA ALMEIDA 11827819693"), true);
  assert.equal(pareceMei("68.070.414 CHRISTIAN BESSA FRANCA"), true);
  assert.equal(pareceMei("DEPIL CLASS - ESTETICA FEMININA S/S LTDA"), false);
  assert.equal(pareceMei("MARIA CLARA DA SILVA"), false);
  assert.equal(pareceMei("LOJA 1234 LTDA"), false);
  assert.equal(pareceMei(null), false);
});

test("C.L.I. 'Pendente de AVCB/CLCB' conta como vencida (vermelho) e só vale para a C.L.I.", () => {
  assert.equal(interpretar("Pendente de AVCB/CLCB", HOJE).estado, "pendente_avcb");
  assert.deepEqual(validarValorLicenca("cli", "pendente de avcb/clcb"), { ok: true, valor: "Pendente de AVCB/CLCB" });
  assert.equal(validarValorLicenca("visa", "Pendente de AVCB/CLCB").ok, false);
  const s = situacaoEmpresa({ visa: "Não se aplica", cli: "Pendente de AVCB/CLCB", municipal: "C.L.I." }, HOJE);
  assert.equal(s.geral, "vencida");
  assert.equal(s.acao, "Pendente de AVCB/CLCB: regularizar");
  assert.equal(licencaEditavel(s.cli.estado), true);
});
