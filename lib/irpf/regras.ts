// IRPF — regras puras (sem servidor), usadas pela API e pela tela.

export const STATUS_IRPF = ["NÃO INICIADO", "EM DIGITAÇÃO", "EM VALIDAÇÃO", "AG. CLIENTE", "CONFERIDA", "ENTREGUE"] as const;
export const RISCOS = ["SEM RISCO", "BAIXO", "MÉDIO", "ALTO"] as const;
export const DOCUMENTOS = ["SOLICITADO", "PARCIAL", "RECEBIDO"] as const;
export const RESULTADOS = ["A RESTITUIR", "A PAGAR", "SEM IMPOSTO"] as const;

export const COR_STATUS: Record<string, string> = {
  "NÃO INICIADO": "#64748b", "EM DIGITAÇÃO": "#2563eb", "EM VALIDAÇÃO": "#7c3aed",
  "AG. CLIENTE": "#d97706", CONFERIDA: "#0891b2", ENTREGUE: "#16a34a",
};

export const soDig = (s: unknown) => String(s ?? "").replace(/\D/g, "");

/** CPF no formato 000.000.000-00 (o Access grava assim). */
export function fmtCpf(s: unknown): string {
  const d = soDig(s).padStart(11, "0").slice(-11);
  if (!soDig(s)) return "";
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

export function cpfValido(s: unknown): boolean {
  const d = soDig(s);
  if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
  const dv = (n: number) => {
    let soma = 0;
    for (let i = 0; i < n; i++) soma += Number(d[i]) * (n + 1 - i);
    const r = (soma * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10]);
}

/** Normaliza o status gravado no Access (há "EM DIGITAÇAO" sem til). */
export function normStatus(s: unknown): string {
  const t = String(s ?? "").trim().toUpperCase();
  if (!t) return "NÃO INICIADO";
  if (t.startsWith("EM DIGITA")) return "EM DIGITAÇÃO";
  if (t.startsWith("EM VALIDA")) return "EM VALIDAÇÃO";
  if (t.startsWith("N") && t.includes("INICIADO")) return "NÃO INICIADO";
  if (t.startsWith("AG")) return "AG. CLIENTE";
  return t;
}

export interface Aplicacoes {
  contpo: number; contpoa: number; contpc: number; dependentes: number; despinst: number; despmedicas: number;
  pensa: number; pensaa: number; bensdanoanterior: number; bensdano: number; pagd: number; doranoanterior: number; dorano: number;
}
export interface Origens { recpj: number; recpf: number; reca: number; resativru: number; renint: number; rensted: number }

export const CAMPOS_ORIGENS: [keyof Origens, string][] = [
  ["recpj", "Rendimentos recebidos de PJ"],
  ["recpf", "Rendimentos recebidos de PF / exterior"],
  ["reca", "Rendimentos da atividade rural"],
  ["resativru", "Resultado da atividade rural"],
  ["renint", "Rendimentos isentos e não tributáveis"],
  ["rensted", "Rendimentos sujeitos à tributação exclusiva/definitiva"],
];
export const CAMPOS_APLICACOES: [keyof Aplicacoes, string][] = [
  ["contpo", "Contribuição previdência oficial"],
  ["contpoa", "Contribuição previdência oficial (outros)"],
  ["contpc", "Contribuição previdência complementar"],
  ["dependentes", "Despesas com dependentes"],
  ["despinst", "Despesas com instrução"],
  ["despmedicas", "Despesas médicas"],
  ["pensa", "Pensão alimentícia paga"],
  ["pensaa", "Pensão alimentícia (outras)"],
  ["bensdanoanterior", "Bens e direitos — ano anterior"],
  ["bensdano", "Bens e direitos — ano atual"],
  ["pagd", "Pagamentos e doações efetuados"],
  ["doranoanterior", "Dívidas e ônus — ano anterior"],
  ["dorano", "Dívidas e ônus — ano atual"],
];

const n = (v: unknown) => (typeof v === "number" ? v : Number(String(v ?? "").replace(",", ".")) || 0);

/**
 * Variação patrimonial — mesma fórmula da consulta con_variacao do Access:
 * origens − (aplicações + acréscimo de bens + redução de dívidas).
 */
export function variacao(o: Partial<Origens>, a: Partial<Aplicacoes>) {
  const origens = n(o.recpj) + n(o.recpf) + n(o.reca) + n(o.resativru) + n(o.renint) + n(o.rensted);
  const aplicacoes = n(a.contpo) + n(a.contpoa) + n(a.contpc) + n(a.dependentes) + n(a.despinst) + n(a.despmedicas)
    + n(a.pensa) + n(a.pensaa) + (n(a.bensdano) - n(a.bensdanoanterior)) + n(a.pagd) + (n(a.doranoanterior) - n(a.dorano));
  const saldo = Math.round((origens - aplicacoes) * 100) / 100;
  return { origens, aplicacoes, saldo, descoberto: saldo < 0 };
}

/** Último dia útil (seg–sex) do mês. Feriados nacionais fixos considerados. */
export function ultimoDiaUtil(ano: number, mes1a12: number): string {
  const feriados = new Set(["01-01", "04-21", "05-01", "09-07", "10-12", "11-02", "11-15", "11-20", "12-25"]);
  const d = new Date(Date.UTC(ano, mes1a12, 0));
  for (;;) {
    const dow = d.getUTCDay();
    const mmdd = d.toISOString().slice(5, 10);
    if (dow !== 0 && dow !== 6 && !feriados.has(mmdd)) return d.toISOString().slice(0, 10);
    d.setUTCDate(d.getUTCDate() - 1);
  }
}

/**
 * Quotas do IRPF: até 8, nenhuma abaixo de R$ 50 (imposto < R$ 100 = quota única).
 * 1ª quota vence no prazo de entrega (último dia útil de maio do exercício) sem juros;
 * as demais, no último dia útil de cada mês seguinte, com Selic + 1% (calculado pela Receita no Sicalc).
 */
export function quotas(valor: number, qtparc: number, exercicio: number) {
  const v = Math.round((valor || 0) * 100) / 100;
  let q = Math.max(1, Math.min(8, Math.floor(qtparc || 1)));
  if (v < 100) q = 1;
  while (q > 1 && v / q < 50) q--;
  const base = Math.floor((v / q) * 100) / 100;
  const resto = Math.round((v - base * q) * 100) / 100;
  return Array.from({ length: q }, (_, i) => ({
    numero: i + 1,
    valor: i === 0 ? Math.round((base + resto) * 100) / 100 : base,
    vencimento: ultimoDiaUtil(exercicio, 5 + i),
    comJuros: i > 0,
  }));
}

/** Situação da procuração e-CAC pela validade. */
export function situacaoProcuracao(validade: string | null | undefined, hoje = new Date().toISOString().slice(0, 10)) {
  if (!validade) return { texto: "Sem procuração", ok: false };
  const v = String(validade).slice(0, 10);
  if (v < hoje) return { texto: "Vencida", ok: false };
  const dias = Math.round((Date.parse(v) - Date.parse(hoje)) / 864e5);
  return { texto: dias <= 30 ? `Vence em ${dias} dia(s)` : "Válida", ok: true, vencendo: dias <= 30 };
}

export function mascararCpf(cpf: string): string {
  const f = fmtCpf(cpf);
  return f ? `${f.slice(0, 3)}.***.***-${f.slice(-2)}` : "";
}
