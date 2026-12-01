// Financeiro › Solicitações Financeiras — SERVIDOR.
// Qualquer pessoa da PHD abre uma solicitação (compra, reembolso, VT, outros) e acompanha as suas.
// Financeiro (Débora, Graciele, Eloiza), T.I. e Diretoria veem todas e mudam o status.
import { createClient } from "@supabase/supabase-js";
import { getCurrentUser } from "@/lib/societario/supabase-server";
import { obterNivelAcesso } from "@/lib/acesso";

export const GESTORES_FINANCEIRO = [
  "debora@phdcontabil.com.br",
  "graciele@phdcontabil.com.br",
  "eloiza.garcia@phdcontabil.com.br",
];

export const CATEGORIAS = [
  { id: "compra", nome: "Compra" },
  { id: "reembolso", nome: "Reembolso" },
  { id: "vt", nome: "Vale-transporte" },
  { id: "outros", nome: "Outros" },
] as const;

export const STATUS_SOLIC = [
  { id: "aberta", nome: "Aberta" },
  { id: "em_analise", nome: "Em análise" },
  { id: "aprovada", nome: "Aprovada" },
  { id: "recusada", nome: "Recusada" },
  { id: "concluida", nome: "Concluída" },
] as const;

export const BUCKET = "ticket-anexos";
export const PASTA = "fin-solicitacoes";

export interface ItemSolic { item: string; quantidade: number; valor: number | null; link: string | null; descricao: string | null }

export interface Solicitacao {
  id: number; criado_em: string; atualizado_em: string; criado_por: string; criado_por_nome: string | null;
  categoria: string; item: string; descricao: string | null; valor: number | null; link: string | null;
  status: string; status_por: string | null; status_em: string | null;
  /** Itens da solicitação. `item`/`valor` da linha guardam o resumo (1º item, total). */
  itens: ItemSolic[];
}
export interface Anexo { id: number; solicitacao_id: number; criado_em: string; criado_por: string; caminho: string; nome: string | null; tipo: string | null }
export interface Comentario { id: number; solicitacao_id: number; criado_em: string; autor: string; autor_nome: string | null; texto: string }

export function db() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Banco indisponível.");
  return createClient(url, key, { auth: { persistSession: false } });
}

export interface Quem { email: string; nome: string; gestor: boolean }

/** Pessoa logada e se é gestora (vê tudo). null = não autenticado. */
export async function quemSou(): Promise<Quem | null> {
  const user = await getCurrentUser().catch(() => null);
  const email = user?.email?.toLowerCase();
  if (!email) return null;
  const nivel = await obterNivelAcesso(email);
  const meta = (user?.user_metadata ?? {}) as Record<string, unknown>;
  const nome = String(meta.full_name ?? meta.name ?? email.split("@")[0]);
  return { email, nome, gestor: GESTORES_FINANCEIRO.includes(email) || nivel.ti || nivel.diretoria };
}

/** A pessoa pode ver esta solicitação? (gestor: todas; demais: só as próprias) */
export function podeVer(q: Quem, s: Pick<Solicitacao, "criado_por">): boolean {
  return q.gestor || s.criado_por.toLowerCase() === q.email;
}
