"use client";
// Peças comuns das telas de lote do Financeiro (Cobrança bancária, Faturamento em lote, Reajuste).
import type React from "react";

export const brl = (v: number | null | undefined) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const dt = (s?: string | null) => (s ? s.slice(0, 10).split("-").reverse().join("/") : "—");
export const th: React.CSSProperties = { padding: "6px 8px", fontWeight: 500, textAlign: "left", whiteSpace: "nowrap", color: "var(--muted)" };
export const td: React.CSSProperties = { padding: "6px 8px", borderTop: "1px solid var(--border, #2a3756)", verticalAlign: "top" };
export const campo: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 4, fontSize: 12 };
export const ESCRITORIOS = [{ v: 1, n: "PHD Contábil (1)" }, { v: 893, n: "PHD Digital (893)" }, { v: 2, n: "PHD Negócios (2)" }];

/** Chama a ponte /api/financeiro/lote. GET com query; POST com corpo (simular: true|false). */
export async function api<T = Record<string, unknown>>(rota: string, opts: { query?: Record<string, string | number>; corpo?: Record<string, unknown> } = {}): Promise<T & { error?: string; aguardandoApi?: boolean }> {
  const q = new URLSearchParams({ rota, ...Object.fromEntries(Object.entries(opts.query ?? {}).map(([k, v]) => [k, String(v)])) });
  const r = await fetch(`/api/financeiro/lote?${q}`, opts.corpo ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(opts.corpo) } : undefined);
  const j = await r.json().catch(() => ({ error: `Erro ${r.status}` }));
  return { ...(j as T), ...(r.ok ? {} : { error: (j as { error?: string }).error ?? `Erro ${r.status}` }) } as T & { error?: string; aguardandoApi?: boolean };
}

export function Aviso({ erro, aguardando }: { erro?: string; aguardando?: boolean }) {
  if (!erro) return null;
  return <div className={`banner ${aguardando ? "" : "error"}`} style={{ fontSize: 13 }}>{aguardando ? "⏳ Prévia da tela: " : ""}{erro}</div>;
}

export function Abas<T extends string>({ abas, atual, set }: { abas: [T, string][]; atual: T; set: (a: T) => void }) {
  return (
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", borderBottom: "1px solid var(--border)", paddingBottom: 8 }}>
      {abas.map(([id, nome]) => <button key={id} className={atual === id ? "btn primary" : "btn"} onClick={() => set(id)}>{nome}</button>)}
    </div>
  );
}

export function baixarBase64(b64: string, nome: string, tipo = "text/plain") {
  const bin = atob(b64); const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([u8], { type: tipo }));
  const a = document.createElement("a"); a.href = url; a.download = nome; a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000);
}
export function lerArquivoBase64(f: File): Promise<string> {
  return new Promise((ok, err) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1] ?? ""); r.onerror = () => err(r.error); r.readAsDataURL(f); });
}
