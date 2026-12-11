// Guarda de crédito da Vercel: mede o uso do mês e avisa / pausa deploys antes de estourar.
// Níveis (crédito restante): ≤15% aviso, ≤10% reforço, ≤7% pausa os deploys (DEPLOYS_PAUSADOS=sim) até o dia 1.
const API = "https://api.vercel.com";
const TOKEN = () => process.env.VERCEL_API_TOKEN ?? "";
const TEAM = () => process.env.VERCEL_TEAM_ID ?? "";
const PROJETO = () => process.env.VERCEL_PROJECT_ID_NUCLEO ?? process.env.VERCEL_PROJECT_ID ?? "";
/** Limite do ciclo (USD): crédito incluso do Pro (20) + quanto aceitamos pagar a mais (VERCEL_EXTRA_MAX_USD). */
export const CREDITO_USD = () => Number(process.env.VERCEL_CREDITO_USD || 20) + Number(process.env.VERCEL_EXTRA_MAX_USD || 0);
/** Dia em que o ciclo de cobrança da Vercel vira (o time fecha no dia 22). */
const DIA_CICLO = () => Number(process.env.VERCEL_CICLO_DIA || 22);
/** Início e fim do ciclo de cobrança atual, e um rótulo "AAAA-MM-DD" do início (usado como "mês" nos avisos). */
export function cicloAtual(agora = new Date()) {
  const d = DIA_CICLO();
  let ini = new Date(Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth(), d));
  if (ini > agora) ini = new Date(Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth() - 1, d));
  const fim = new Date(Date.UTC(ini.getUTCFullYear(), ini.getUTCMonth() + 1, d));
  return { ini, fim, rotulo: ini.toISOString().slice(0, 10) };
}

export type Nivel = "ok" | "aviso" | "reforco" | "pausa";
export function nivelDe(restantePct: number): Nivel {
  return restantePct <= 7 ? "pausa" : restantePct <= 10 ? "reforco" : restantePct <= 15 ? "aviso" : "ok";
}

async function v(path: string, init?: RequestInit) {
  const sep = path.includes("?") ? "&" : "?";
  const r = await fetch(`${API}${path}${TEAM() ? `${sep}teamId=${TEAM()}` : ""}`, { ...init, headers: { Authorization: `Bearer ${TOKEN()}`, "Content-Type": "application/json", ...(init?.headers ?? {}) }, cache: "no-store" });
  return r;
}

/** Uso do ciclo de cobrança atual em USD (custo efetivo, sem a assinatura do plano). Lê /v1/billing/charges (FOCUS, JSON ou JSONL). */
export async function usoDoMes(agora = new Date()): Promise<{ usado: number; credito: number; restantePct: number; porServico: Record<string, number> }> {
  const { ini: i0, fim: f0 } = cicloAtual(agora);
  const ini = i0.toISOString(), fim = f0.toISOString();
  const r = await v(`/v1/billing/charges?from=${encodeURIComponent(ini)}&to=${encodeURIComponent(fim)}`);
  if (!r.ok) throw new Error(`Vercel billing ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const txt = await r.text();
  let linhas: Record<string, unknown>[] = [];
  try { const j = JSON.parse(txt); linhas = Array.isArray(j) ? j : (j.records ?? j.charges ?? j.data ?? []); }
  catch { linhas = txt.split("\n").filter((l) => l.trim()).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean) as Record<string, unknown>[]; }
  const porServico: Record<string, number> = {};
  let usado = 0;
  for (const l of linhas) {
    const servico = String(l.ServiceName ?? l.serviceName ?? "");
    if (/^(pro|enterprise|hobby)$/i.test(servico)) continue; // assinatura, não consome crédito
    const c = Number(l.EffectiveCost ?? l.effectiveCost ?? 0) || 0;
    usado += c; porServico[servico] = (porServico[servico] ?? 0) + c;
  }
  const credito = CREDITO_USD();
  return { usado, credito, restantePct: Math.max(0, (1 - usado / credito) * 100), porServico };
}

/** Lê/grava uma variável de ambiente do projeto (production + preview). */
export async function lerEnv(chave: string): Promise<{ id: string; value: string } | null> {
  const r = await v(`/v9/projects/${PROJETO()}/env?decrypt=true`);
  if (!r.ok) return null;
  const j = (await r.json()) as { envs?: { id: string; key: string; value: string }[] };
  const e = (j.envs ?? []).find((x) => x.key === chave);
  return e ? { id: e.id, value: e.value } : null;
}
export async function gravarEnv(chave: string, valor: string) {
  const r = await v(`/v10/projects/${PROJETO()}/env?upsert=true`, { method: "POST", body: JSON.stringify({ key: chave, value: valor, type: "plain", target: ["production", "preview"] }) });
  if (!r.ok) throw new Error(`Vercel env ${chave} ${r.status}: ${(await r.text()).slice(0, 200)}`);
}
export function configurado() { return !!(TOKEN() && PROJETO()); }
