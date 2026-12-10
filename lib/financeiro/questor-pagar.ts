// Financeiro › Contas a Pagar ligado ao Questor Financeiro (API: /financeiro/contas-pagar,
// /financeiro/fornecedores, /financeiro/plano-contas). SERVIDOR: as chaves ficam aqui.
const BASE = process.env.QUESTOR_API_URL ?? "https://phdfibra.dyndns.org";
const KEY = process.env.QUESTOR_API_KEY ?? "";
const WRITE_KEY = process.env.QUESTOR_WRITE_KEY ?? "";

export interface RespQuestor { status: number; json: unknown }

/** Chamada à API do Questor. Gravações levam X-Write-Key, X-Usuario (quem clicou) e Idempotency-Key. */
export async function questor(
  metodo: "GET" | "POST" | "DELETE" | "PATCH", caminho: string,
  opts: { query?: Record<string, string | number | boolean | null | undefined>; corpo?: unknown; usuario?: string; idempotencia?: string } = {},
): Promise<RespQuestor> {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(opts.query ?? {})) if (v !== undefined && v !== null && v !== "") q.set(k, String(v));
  const h: Record<string, string> = { "X-API-Key": KEY, Accept: "application/json" };
  if (metodo !== "GET") {
    h["X-Write-Key"] = WRITE_KEY;
    if (opts.usuario) h["X-Usuario"] = opts.usuario;
    if (opts.idempotencia) h["Idempotency-Key"] = opts.idempotencia;
  }
  if (opts.corpo !== undefined) h["Content-Type"] = "application/json";
  const url = `${BASE}${caminho}${q.toString() ? `?${q}` : ""}`;
  let ultimoErro: unknown;
  for (let t = 0; t < (metodo === "GET" ? 2 : 1); t++) {
    try {
      const r = await fetch(url, { method: metodo, headers: h, body: opts.corpo === undefined ? undefined : JSON.stringify(opts.corpo), cache: "no-store" });
      const json = await r.json().catch(() => null);
      return { status: r.status, json };
    } catch (e) { ultimoErro = e; }
  }
  return { status: 502, json: { detail: `Sem conexão com a API do Questor (${(ultimoErro as Error)?.message ?? "erro"}).` } };
}

/** Mensagem legível de um erro da API (detail string, lista do FastAPI ou erro). */
export function erroQuestor(j: unknown): string {
  const o = (j ?? {}) as { detail?: unknown; erro?: string };
  if (typeof o.detail === "string") return o.detail;
  if (Array.isArray(o.detail)) return o.detail.map((d: { msg?: string; loc?: unknown[] }) => `${(d.loc ?? []).slice(-1)[0] ?? ""}: ${d.msg ?? ""}`).join("; ");
  return o.erro ?? "Erro na API do Questor.";
}

export const ID_TITULO = /^\d{1,9}-\d{1,9}$/;
