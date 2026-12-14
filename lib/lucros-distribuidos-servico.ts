// Lucros Distribuídos — orquestração no SERVIDOR: valida a entrada, confere que
// o sócio pertence à empresa e devolve os nomes para o log. Compartilhado pelas
// rotas de calcular, lançar, ajustar e excluir.

import { getEmpresas, getSocios } from "./questor";
import {
  LucroInvalido, ehCompetencia, ehData, montarAjuste, montarPlano, socioNaCompetencia,
  type EntradaAjuste, type EntradaLucro, type PlanoAjuste, type PlanoLucro,
} from "./lucros-distribuidos";

export class ErroLucro extends Error {
  status: number;
  constructor(mensagem: string, status: number) {
    super(mensagem);
    this.status = status;
  }
}

function numero(v: unknown): number {
  if (v === null || v === undefined || v === "") return 0;
  if (typeof v === "number") return v;
  // Aceita "1.234,56" e "1234.56".
  const s = String(v).trim();
  return s.includes(",") ? Number(s.replace(/\./g, "").replace(",", ".")) : Number(s);
}

export function lerEntrada(c: Record<string, unknown>): EntradaLucro {
  return {
    codigoempresa: Number(c.codigoempresa),
    codigosocio: Number(c.codigosocio),
    competencia: String(c.competencia ?? ""),
    dataPagamento: String(c.dataPagamento ?? ""),
    rendimento: numero(c.rendimento),
    baseIrrf: numero(c.baseIrrf),
    imposto: numero(c.imposto),
    tisencao: Number(c.tisencao ?? 0),
  };
}

export interface Nomes { nomeEmpresa: string | null; nomeSocio: string | null }

/**
 * Confere o sócio no quadro societário da COMPETÊNCIA (quem já saiu da empresa ainda
 * pode receber retiradas de um período em que fazia parte). Sem competência, vale só
 * o sócio atual (DATAFIMSOCIO em aberto), como no Access.
 */
export async function resolverNomes(codigoempresa: number, codigosocio: number, competencia?: string): Promise<Nomes> {
  const porCompetencia = ehCompetencia(competencia);
  const [emp, soc] = await Promise.all([getEmpresas(true), getSocios(porCompetencia)]);
  const empresa = (emp.dados ?? []).find((e) => e.codigoempresa === codigoempresa);
  if (!empresa) throw new ErroLucro(`Empresa ${codigoempresa} não encontrada no Questor.`, 404);
  const doSocio = (soc.dados ?? []).filter((s) => s.codigoempresa === codigoempresa && s.codigosocio === codigosocio);
  const socio = porCompetencia ? doSocio.find((s) => socioNaCompetencia(s, competencia)) : doSocio[0];
  if (!socio) {
    const quando = porCompetencia ? `na competência ${competencia.split("-").reverse().join("/")}` : "atual";
    throw new ErroLucro(`O sócio ${codigosocio} não é sócio da empresa ${codigoempresa} ${quando}.`, 422);
  }
  return { nomeEmpresa: empresa.nome ?? null, nomeSocio: socio.nomesocio ?? null };
}

function traduzir<T>(fn: () => T): T {
  try {
    return fn();
  } catch (e) {
    if (e instanceof LucroInvalido) throw new ErroLucro(e.message, 400);
    throw e;
  }
}

export async function prepararLancamento(c: Record<string, unknown>): Promise<{ plano: PlanoLucro } & Nomes> {
  const plano = traduzir(() => montarPlano(lerEntrada(c)));
  const nomes = await resolverNomes(plano.entrada.codigoempresa, plano.entrada.codigosocio, plano.entrada.competencia);
  return { plano, ...nomes };
}

export async function prepararAjuste(c: Record<string, unknown>): Promise<{ plano: PlanoAjuste } & Nomes> {
  if (!ehData(String(c.dataAtual ?? ""))) throw new ErroLucro("Data atual do lançamento inválida.", 400);
  const entrada: EntradaAjuste = { ...lerEntrada(c), chave: Number(c.chave), dataAtual: String(c.dataAtual) };
  const plano = traduzir(() => montarAjuste(entrada));
  const nomes = await resolverNomes(entrada.codigoempresa, entrada.codigosocio, entrada.competencia);
  return { plano, ...nomes };
}
