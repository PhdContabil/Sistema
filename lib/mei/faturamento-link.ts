import crypto from "node:crypto";
import { supabaseAdmin } from "@/lib/societario/supabase";

// Link público para o salão informar o faturamento do mês dos profissionais MEI.
// Guardado no bucket privado cache-nucleo (dados de clientes não vão para o repositório).
// O valor informado NUNCA vai para o Questor: serve só para a conferência do setor MEI.

const BUCKET = "cache-nucleo";
const PASTA = "mei-faturamento-links";
const indice = (sal: number, comp: string) => `${PASTA}/idx-${sal}-${comp}.json`;
const arquivo = (token: string) => `${PASTA}/${token}.json`;

export interface ProfLink { cod: number; razao: string; cnpj: string; anual: number; limite: number; mesQuestor: number }
export interface RespostaSalao {
  enviadoEm: string;
  respondente: string;
  valores: Record<string, number>;
  novos: { nome: string; cnpj: string; senhaAParte: boolean }[];
  saidas: { cod: number; data: string }[];
  obs: string;
}
export interface LinkSalao {
  token: string; salaoCod: number; salaoNome: string; comp: string;
  criadoEm: string; criadoPor: string; expira: string;
  profissionais: ProfLink[];
  resposta: RespostaSalao | null;
}

async function ler<T>(caminho: string): Promise<T | null> {
  const sb = supabaseAdmin();
  const { data } = await sb.storage.from(BUCKET).createSignedUrl(caminho, 60);
  if (!data?.signedUrl) return null;
  const r = await fetch(`${data.signedUrl}&t=${Date.now()}`, { cache: "no-store" }).catch(() => null);
  if (!r?.ok) return null;
  try { return JSON.parse(await r.text()) as T; } catch { return null; }
}

async function gravar(caminho: string, dados: unknown) {
  const { error } = await supabaseAdmin().storage.from(BUCKET).upload(caminho, new Blob([JSON.stringify(dados)], { type: "application/json" }), { upsert: true, cacheControl: "0", contentType: "application/json" });
  if (error) throw new Error(error.message);
}

/** Último dia do mês seguinte à competência: depois disso o link para de aceitar respostas. */
function expiracao(comp: string): string {
  const [a, m] = comp.split("-").map(Number);
  return new Date(Date.UTC(a, m + 1, 0, 23, 59, 59)).toISOString();
}

export const tokenValido = (t: string) => /^[A-Za-z0-9_-]{24,64}$/.test(t);

export async function linkDoSalao(sal: number, comp: string): Promise<LinkSalao | null> {
  const idx = await ler<{ token: string }>(indice(sal, comp));
  return idx?.token ? ler<LinkSalao>(arquivo(idx.token)) : null;
}

export async function lerLink(token: string): Promise<LinkSalao | null> {
  return tokenValido(token) ? ler<LinkSalao>(arquivo(token)) : null;
}

/** Cria (ou renova a lista de profissionais de) o link do salão no mês. Mantém o token e a resposta já enviada. */
export async function criarLink(p: { salaoCod: number; salaoNome: string; comp: string; profissionais: ProfLink[] }, quem: string): Promise<LinkSalao> {
  const atual = await linkDoSalao(p.salaoCod, p.comp);
  const link: LinkSalao = {
    token: atual?.token ?? crypto.randomBytes(24).toString("base64url"),
    salaoCod: p.salaoCod, salaoNome: p.salaoNome, comp: p.comp,
    criadoEm: new Date().toISOString(), criadoPor: quem, expira: expiracao(p.comp),
    profissionais: p.profissionais.map((x) => ({
      cod: Number(x.cod), razao: String(x.razao).slice(0, 150), cnpj: String(x.cnpj).slice(0, 20),
      anual: Number(x.anual) || 0, limite: Number(x.limite) || 0, mesQuestor: Number(x.mesQuestor) || 0,
    })),
    resposta: atual?.resposta ?? null,
  };
  await gravar(arquivo(link.token), link);
  await gravar(indice(p.salaoCod, p.comp), { token: link.token });
  return link;
}

/** Grava a resposta do salão (pode reenviar até o link vencer: a última vale). */
export async function responder(token: string, corpo: unknown): Promise<{ ok: true } | { erro: string; status: number }> {
  const link = await lerLink(token);
  if (!link) return { erro: "Link inválido.", status: 404 };
  if (new Date() > new Date(link.expira)) return { erro: "Este link venceu. Peça um novo ao setor MEI da PHD.", status: 410 };
  const c = (corpo ?? {}) as Record<string, unknown>;
  const cods = new Set(link.profissionais.map((p) => p.cod));
  const valores: Record<string, number> = {};
  for (const [k, v] of Object.entries((c.valores ?? {}) as Record<string, unknown>)) {
    const n = Number(v);
    if (cods.has(Number(k)) && v !== null && v !== "" && isFinite(n) && n >= 0 && n < 10_000_000) valores[k] = Math.round(n * 100) / 100;
  }
  const texto = (v: unknown, max: number) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);
  const novos = (Array.isArray(c.novos) ? c.novos : []).slice(0, 30)
    .map((x: Record<string, unknown>) => ({ nome: texto(x?.nome, 150), cnpj: texto(x?.cnpj, 20), senhaAParte: !!x?.senhaAParte }))
    .filter((x) => x.nome);
  const saidas = (Array.isArray(c.saidas) ? c.saidas : []).slice(0, 100)
    .map((x: Record<string, unknown>) => ({ cod: Number(x?.cod), data: texto(x?.data, 10) }))
    .filter((x) => cods.has(x.cod) && /^\d{4}-\d{2}-\d{2}$/.test(x.data));
  const respondente = texto(c.respondente, 100);
  if (!respondente) return { erro: "Informe o seu nome.", status: 400 };
  link.resposta = { enviadoEm: new Date().toISOString(), respondente, valores, novos, saidas, obs: texto(c.obs, 1000) };
  await gravar(arquivo(token), link);
  return { ok: true };
}

/** O que a página pública pode ver (sem quem criou). */
export function visaoPublica(l: LinkSalao) {
  return { salaoNome: l.salaoNome, comp: l.comp, expira: l.expira, profissionais: l.profissionais, resposta: l.resposta, vencido: new Date() > new Date(l.expira) };
}
