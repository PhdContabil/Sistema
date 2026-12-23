// node --experimental-strip-types --test lib/pessoas/datas-plano.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  conviteDevido, diasEntre, lembreteConviteDevido, lerValor, reais, tarefaPrecisaLembrete, temaDaData,
} from "./datas-plano-regras.ts";

test("diasEntre conta dias de calendário, inclusive na virada de mês e de ano", () => {
  assert.equal(diasEntre("2026-12-30", "2027-01-02"), 3);
  assert.equal(diasEntre("2027-03-01", "2027-02-28"), -1);
  assert.equal(diasEntre("2027-05-10", "2027-05-10"), 0);
});

test("cores do folder: pelo nome da data, sem acento e sem depender de maiúsculas", () => {
  assert.equal(temaDaData("Outubro Rosa", null).c1, "#ec4899");
  assert.equal(temaDaData("Novembro Azul", null).c1, "#1d4ed8");
  assert.equal(temaDaData("Setembro Amarelo", null).texto, "#3a2600"); // texto escuro sobre amarelo
  assert.equal(temaDaData("Dia das Mães", null).emoji, "🌷");
  assert.equal(temaDaData("Dia dos Pais", null).emoji, "👔");
  assert.equal(temaDaData("Dia do Contador", null).emoji, "🧮");
  assert.equal(temaDaData("Dia do Contabilista", null).emoji, "📊");
  assert.equal(temaDaData("Aniversário PHD — 18 anos", null).emoji, "🎂");
  assert.equal(temaDaData("Confraternização de fim de ano", null).emoji, "🎄");
  assert.equal(temaDaData("Confraternização do 1º semestre", null).emoji, "🥂");
  assert.equal(temaDaData("PÁSCOA", null).emoji, "🐰");
});

test("sem tema conhecido: usa a cor cadastrada (e escurece o segundo tom); sem cor, o verde padrão", () => {
  const t = temaDaData("Campanha nova", "#336699");
  assert.equal(t.c1, "#336699");
  assert.notEqual(t.c2, t.c1);
  assert.match(t.c2, /^#[0-9a-f]{6}$/);
  assert.equal(temaDaData("Campanha nova", null).c1, "#16a34a");
  assert.equal(temaDaData("Campanha nova", "cor-invalida").c1, "#16a34a");
});

test("convite automático: só se a gestão ligou, uma vez só, dentro da janela e antes da data", () => {
  const base = { auto: true, dias: 45, dataEvento: "2027-03-28", enviadoEm: null, hoje: "2027-02-12" };
  assert.equal(conviteDevido(base), true);                                   // faltam 44 dias
  assert.equal(conviteDevido({ ...base, hoje: "2027-02-11" }), true);        // faltam 45: no limite
  assert.equal(conviteDevido({ ...base, hoje: "2027-02-10" }), false);       // faltam 46: ainda cedo
  assert.equal(conviteDevido({ ...base, auto: false }), false);              // desligado (o padrão)
  assert.equal(conviteDevido({ ...base, enviadoEm: "2027-02-12T11:30:00Z" }), false); // já enviado
  assert.equal(conviteDevido({ ...base, hoje: "2027-03-29" }), false);       // a data já passou
  assert.equal(conviteDevido({ ...base, dataEvento: null }), false);
});

test("lembrete do convite: 7 dias antes do fim do prazo, só depois do convite e uma vez só", () => {
  const base = { prazoIdeias: "2027-03-01", dataEvento: "2027-03-28", conviteEnviado: true, lembreteEm: null, hoje: "2027-02-22" };
  assert.equal(lembreteConviteDevido(base), true);                           // faltam 7 dias para o prazo
  assert.equal(lembreteConviteDevido({ ...base, hoje: "2027-02-21" }), false);
  assert.equal(lembreteConviteDevido({ ...base, hoje: "2027-03-01" }), true);  // último dia do prazo
  assert.equal(lembreteConviteDevido({ ...base, hoje: "2027-03-02" }), false); // prazo passou
  assert.equal(lembreteConviteDevido({ ...base, conviteEnviado: false }), false);
  assert.equal(lembreteConviteDevido({ ...base, lembreteEm: "2027-02-22T11:30:00Z" }), false);
  // sem prazo de ideias, vale a própria data
  assert.equal(lembreteConviteDevido({ ...base, prazoIdeias: null, hoje: "2027-03-21" }), true);
});

test("tarefa sem resposta: lembra 3 dias antes do prazo, só se o aviso saiu, e não depois de feita", () => {
  const base = { prazo: "2027-12-10", confirmacao: null, status: "a_fazer" as const, lembreteEm: null, avisoEnviado: true, hoje: "2027-12-07" };
  assert.equal(tarefaPrecisaLembrete(base), true);
  assert.equal(tarefaPrecisaLembrete({ ...base, hoje: "2027-12-06" }), false);
  assert.equal(tarefaPrecisaLembrete({ ...base, hoje: "2027-12-11" }), false);          // prazo passou
  assert.equal(tarefaPrecisaLembrete({ ...base, avisoEnviado: false }), false);
  assert.equal(tarefaPrecisaLembrete({ ...base, confirmacao: "aceito" }), false);
  assert.equal(tarefaPrecisaLembrete({ ...base, confirmacao: "ajuda" }), false);
  assert.equal(tarefaPrecisaLembrete({ ...base, status: "feita" }), false);
  assert.equal(tarefaPrecisaLembrete({ ...base, lembreteEm: "2027-12-07T11:30:00Z" }), false);
  assert.equal(tarefaPrecisaLembrete({ ...base, prazo: null }), false);
});

test("valores em reais: aceita 1.234,50 / 1234,5 / 1234.5 / R$ 600 e recusa o resto", () => {
  assert.equal(lerValor("1.234,50"), 1234.5);
  assert.equal(lerValor("1234,5"), 1234.5);
  assert.equal(lerValor("1234.5"), 1234.5);
  assert.equal(lerValor("R$ 600"), 600);
  assert.equal(lerValor("0"), 0);
  assert.equal(lerValor(""), null);
  assert.equal(lerValor("abc"), null);
  assert.equal(lerValor("-5"), null);
  assert.equal(reais(4200), "R$ 4.200,00");
});
