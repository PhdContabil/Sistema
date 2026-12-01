// Integração · pontuação do checklist (lógica pura, sem imports — testável com node --test).
//
// Regra:
//  - Por departamento: (itens ok / total de itens do departamento) × 100, de 0 a 100.
//  - Item tipo "contrato" só conta ok quando "assinado".
//  - Geral: média das notas dos departamentos que têm itens.

export type TipoItem = "status" | "contrato";
export type ValorStatus = "pend" | "ok" | "urgente";
export type ValorContrato = "em_andamento" | "enviado" | "assinado";
export type ValorItem = ValorStatus | ValorContrato;

export interface ItemPontuavel {
  departamento: string;
  tipo: TipoItem | string;
  valor: string;
}

/** Departamentos na ordem de exibição (PARA fica sem itens até alguém cadastrar no modelo). */
export const DEPARTAMENTOS = ["COM", "FIN", "DP", "FSC", "CTB", "PARA", "IRPF"] as const;
export const NOME_DEPARTAMENTO: Record<string, string> = {
  COM: "Comercial/Integração", FIN: "Financeiro", DP: "Trabalhista (DP)", FSC: "Tributário (Fiscal)",
  CTB: "Contábil", PARA: "Paralegal", IRPF: "IRPF",
};
export const SIGLA_DEPARTAMENTO: Record<string, string> = {
  COM: "COM", FIN: "FINANC", DP: "DP", FSC: "FSC", CTB: "CTB", PARA: "PARA", IRPF: "IRPF",
};

export function itemOk(item: { tipo: string; valor: string }): boolean {
  return item.tipo === "contrato" ? item.valor === "assinado" : item.valor === "ok";
}

/** Cor da célula: ok (verde), pend (laranja), urgente (vermelho). Contrato: assinado = ok, enviado/em andamento = pend. */
export function corItem(item: { tipo: string; valor: string }): "ok" | "pend" | "urgente" {
  if (itemOk(item)) return "ok";
  return item.valor === "urgente" ? "urgente" : "pend";
}

/** Próximo valor ao clicar: pend → ok → urgente → pend; contrato: em_andamento → enviado → assinado → em_andamento. */
export function proximoValor(tipo: string, valor: string): ValorItem {
  if (tipo === "contrato") {
    if (valor === "em_andamento") return "enviado";
    if (valor === "enviado") return "assinado";
    return "em_andamento";
  }
  if (valor === "pend") return "ok";
  if (valor === "ok") return "urgente";
  return "pend";
}

/** Nota 0–100 por departamento; null quando o departamento não tem itens. */
export function notasPorDepartamento(itens: ItemPontuavel[]): Record<string, number | null> {
  const tot: Record<string, number> = {};
  const ok: Record<string, number> = {};
  for (const i of itens) {
    tot[i.departamento] = (tot[i.departamento] ?? 0) + 1;
    if (itemOk(i)) ok[i.departamento] = (ok[i.departamento] ?? 0) + 1;
  }
  const out: Record<string, number | null> = {};
  for (const d of DEPARTAMENTOS) out[d] = null;
  for (const d of Object.keys(tot)) out[d] = Math.round(((ok[d] ?? 0) / tot[d]) * 100);
  return out;
}

/** Média das notas dos departamentos com itens; null se nenhum. */
export function notaGeral(notas: Record<string, number | null>): number | null {
  const v = Object.values(notas).filter((n): n is number => typeof n === "number");
  if (!v.length) return null;
  return Math.round(v.reduce((a, b) => a + b, 0) / v.length);
}

/** Média de várias notas (visão geral por departamento entre clientes). */
export function media(valores: (number | null)[]): number | null {
  const v = valores.filter((n): n is number => typeof n === "number");
  return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
}

export interface LinhaRanking { id: number; empresa: string; geral: number | null; notas: Record<string, number | null> }

/** Ranking pela nota geral (desc por padrão); sem nota vai pro fim. */
export function ranking<T extends LinhaRanking>(linhas: T[], chave: string = "geral", desc = true): T[] {
  const val = (l: T) => (chave === "geral" ? l.geral : l.notas[chave] ?? null);
  return [...linhas].sort((a, b) => {
    const x = val(a), y = val(b);
    if (x == null && y == null) return a.empresa.localeCompare(b.empresa);
    if (x == null) return 1;
    if (y == null) return -1;
    return desc ? y - x : x - y;
  });
}

/** Progresso do cliente (Integração Externa): % de marcadores verdadeiros. */
export function progressoCliente(externa: Record<string, unknown>, chaves: string[]): number {
  if (!chaves.length) return 0;
  return Math.round((chaves.filter((k) => externa[k] === true).length / chaves.length) * 100);
}
