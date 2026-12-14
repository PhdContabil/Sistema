// Pessoas > Oportunidade de Emprego e Desenvolvimento.
// Vagas internas, manifestações de interesse e indicações (confidenciais).
// Tabelas opv_vagas / opv_respostas e bucket privado opv-curriculos — só pelo servidor (service role).
import { getCurrentUser } from "@/lib/societario/supabase-server";
import { supabaseAdmin } from "@/lib/societario/supabase";
import { obterNivelAcesso, podeAcessarApp } from "@/lib/acesso";

export const APP_OPV = "Oportunidade de Emprego e Desenvolvimento";
export const BUCKET_OPV = "opv-curriculos";
export const MAX_CURRICULO = 10 * 1024 * 1024;
export const EXT_CURRICULO = ["pdf", "doc", "docx"];

/** Únicos que gerenciam vagas e veem as respostas (confidencial: nem o resto da T.I.). */
export const GESTORES_OPV = ["junior@phdcontabil.com.br", "gabriel.santos@phdcontabil.com.br"];
/** Quem recebe o aviso de nova resposta. */
export const AVISO_OPV = ["junior@phdcontabil.com.br", "gabriel.santos@phdcontabil.com.br"];

export type StatusResposta = "novo" | "em_analise" | "contatado" | "encerrado";
export const STATUS_OPV: Record<StatusResposta, string> = {
  novo: "Novo", em_analise: "Em análise", contatado: "Contatado", encerrado: "Encerrado",
};

export interface Vaga {
  id: string; titulo: string; area: string; nivel: string; descricao: string;
  atribuicoes: string[]; conhecimentos: string[]; habilidades: string[];
  aberta: boolean; created_at: string;
  total_respostas?: number;
  confidencial?: boolean; divulgada_em?: string | null; divulgacao_erro?: string | null;
  regime?: string | null; modalidade?: string | null; horario?: string | null;
  local_trabalho?: string | null; remuneracao?: string | null;
  beneficios?: string[] | null; beneficios_obs?: string | null;
  /** Vaga chamariz: ao abrir, revela o prêmio de fim de ano (lib/pessoas/premio.ts). */
  surpresa?: boolean;
  surpresa_chave?: string | null;
}
export interface Resposta {
  id: string; vaga_id: string; tipo: "interesse" | "indicacao";
  autor_email: string; autor_nome: string | null;
  respostas: Record<string, string>;
  curriculo_path: string | null; curriculo_nome: string | null;
  status: StatusResposta; anotacao: string | null; created_at: string;
}

export const PERGUNTAS_INTERESSE = [
  { campo: "motivo", rotulo: "Por que essa oportunidade despertou seu interesse?", obrigatorio: true },
  { campo: "contribuicao", rotulo: "O que você acredita que poderia contribuir para essa área?", obrigatorio: true },
  { campo: "situacao", rotulo: "Existe alguma situação, dificuldade ou aspecto do trabalho atual que gostaria de compartilhar conosco e que seja importante considerarmos?", obrigatorio: false },
] as const;

export const PERGUNTAS_INDICACAO = [
  { campo: "nome", rotulo: "Nome do profissional", obrigatorio: true, longo: false },
  { campo: "relacao", rotulo: "Qual é sua relação com essa pessoa?", obrigatorio: true, longo: false },
  { campo: "perfil", rotulo: "Por que você acredita que ela tem o perfil para essa oportunidade? Quais conhecimentos, habilidades ou atitudes você destacaria?", obrigatorio: true, longo: true },
  { campo: "cultura", rotulo: "Na sua opinião, quais características dessa pessoa têm afinidade com a cultura e os valores da PHD?", obrigatorio: true, longo: true },
  { campo: "telefone", rotulo: "Telefone/WhatsApp para contato", obrigatorio: true, longo: false },
] as const;

export interface QuemOpv { email: string; nome: string; acesso: boolean; gestor: boolean }

/** Quem está logado e o que pode fazer no app. */
export async function quemOpv(): Promise<QuemOpv> {
  const user = await getCurrentUser().catch(() => null);
  const email = user?.email?.toLowerCase() ?? "";
  if (!email) return { email: "", nome: "", acesso: false, gestor: false };
  const nivel = await obterNivelAcesso(email);
  const acesso = podeAcessarApp(nivel, "pessoas", APP_OPV);
  const gestor = acesso && GESTORES_OPV.includes(email);
  const meta = (user?.user_metadata ?? {}) as Record<string, string>;
  return { email, nome: meta.full_name || meta.name || email.split("@")[0], acesso, gestor };
}

/** Limpa listas vindas do formulário (uma por linha ou array). */
export function normalizarLista(v: unknown): string[] {
  const arr = Array.isArray(v) ? v : String(v ?? "").split(/\r?\n/);
  return arr.map((s) => String(s).trim()).filter(Boolean).slice(0, 50);
}

export function extensaoValida(nome: string): string | null {
  const ext = nome.split(".").pop()?.toLowerCase() ?? "";
  return EXT_CURRICULO.includes(ext) ? ext : null;
}

export async function listarVagas(todas: boolean): Promise<Vaga[]> {
  let q = supabaseAdmin().from("opv_vagas").select("*").order("created_at", { ascending: false });
  if (!todas) q = q.eq("aberta", true);
  const { data } = await q;
  // Só a QUANTIDADE de respostas por vaga (pública); o conteúdo segue restrito aos gestores.
  const { data: r } = await supabaseAdmin().from("opv_respostas").select("vaga_id");
  const cont: Record<string, number> = {};
  for (const x of (r ?? []) as { vaga_id: string }[]) cont[x.vaga_id] = (cont[x.vaga_id] ?? 0) + 1;
  return ((data ?? []) as Vaga[]).map((v) => ({ ...v, total_respostas: cont[v.id] ?? 0 }));
}

export async function listarRespostas(): Promise<Resposta[]> {
  const { data } = await supabaseAdmin().from("opv_respostas").select("*").order("created_at", { ascending: false });
  return (data ?? []) as Resposta[];
}
