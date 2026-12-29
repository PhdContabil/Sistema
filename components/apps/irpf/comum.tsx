"use client";

// Peças comuns do Sistema IRPF.
import { COR_STATUS } from "@/lib/irpf/regras";

export interface Responsavel { id: string; nome: string; ativo: boolean }
export interface Declaracao {
  id: string; cpf: string; nome: string; ano: string; status: string; resultado: string; situacao: string;
  tipo: string; responsavelId: number | null; responsavel: string; conferenteId: number | null; conferente: string;
  validacao: boolean; obs: string; qtparc: number | null; valordarf: number | null; risco: string; documentos: string; darf: string;
  procuracao: string | null; procuracaoOk: boolean; procuracaoTexto: string; clienteAtivo: boolean | null;
  alteradoPor: string; alteradoEm: string;
}
export interface Cliente { id: string; cpf: string; nome: string; nascimento: string | null; tel: string; email: string; ativo: boolean; obs: string }
export interface Sistema {
  declaracoes: Declaracao[]; anos: string[]; responsaveis: Responsavel[]; clientes: Cliente[]; clientesSemDeclaracao: number; questor: boolean;
}

export function Chip({ s }: { s: string }) {
  const c = COR_STATUS[s] ?? "#64748b";
  return <span style={{ background: c + "26", color: c, borderRadius: 99, padding: "2px 9px", fontSize: 11.5, fontWeight: 700, whiteSpace: "nowrap" }}>{s || "—"}</span>;
}

export async function acao<T = { ok: boolean }>(corpo: Record<string, unknown>): Promise<T> {
  const r = await fetch("/api/irpf/acao", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Erro ${r.status}`);
  return j as T;
}

export const brl = (v: number | null | undefined) => (v ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const dt = (s?: string | null) => (s ? String(s).slice(0, 10).split("-").reverse().join("/") : "");
export const anoAtual = () => String(new Date().getFullYear());
