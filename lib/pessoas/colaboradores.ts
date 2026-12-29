// Gerenciar colaboradores (Pessoas): incluir, editar e desativar pessoas.
// Só Júnior, Eduardo e T.I. veem e usam — para os demais a tela não existe (404) e o atalho não aparece.
// O cadastro é a tabela pessoas_perfil: Hierarquia, "Setor e Nome", Meu perfil e os demais apps leem dela.
import { createClient } from "@supabase/supabase-js";
import { getCurrentUser } from "@/lib/societario/supabase-server";
import { obterNivelAcesso } from "@/lib/acesso";

export const GESTORES_COLABORADORES = ["junior@phdcontabil.com.br", "eduardo@phdcontabil.com.br"];

/** Ordem dos setores na Hierarquia e nas listas (o nome é o gravado em pessoas_perfil.setor). */
export const SETORES_PHD = [
  "Gestores",
  "Setor Trabalhista",
  "Setor Tributário",
  "Setor Contábil",
  "Setor MEI",
  "Setor Paralegal",
  "Setor Financeiro",
  "Tecnologia e Inovação",
  "Integração de Novos Clientes",
  "Manutenção, Copa e Cozinha",
];

export const FUNCOES_PHD = ["Encarregado(a)", "Líder", "Analista", "Assistente", "Auxiliar", "Estagiário(a)", "Jovem Aprendiz"];

/** Peso para ordenar por função dentro do setor (líderes primeiro). */
export function pesoFuncao(f: string | null | undefined): number {
  const s = (f || "").toLowerCase();
  if (s.startsWith("encarregad") || s.startsWith("líder") || s.startsWith("lider")) return 0;
  if (s.startsWith("analista")) return 1;
  if (s.startsWith("assistente")) return 2;
  if (s.startsWith("auxiliar")) return 3;
  if (s.startsWith("estagi")) return 4;
  if (s.startsWith("jovem")) return 5;
  return 6;
}

export interface Colaborador {
  id: number; slug: string; nome: string; email: string | null; setor: string; funcao: string | null; ativo: boolean; foto_url: string | null;
}

function sb() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("Banco não configurado.");
  return createClient(url, key, { auth: { persistSession: false } });
}

/** Júnior, Eduardo ou alguém da T.I. */
export async function podeGerirColaboradores(): Promise<{ pode: boolean; email: string }> {
  const user = await getCurrentUser().catch(() => null);
  const email = (user?.email || "").toLowerCase();
  if (!email) return { pode: false, email };
  if (GESTORES_COLABORADORES.includes(email)) return { pode: true, email };
  const nivel = await obterNivelAcesso(email).catch(() => null);
  return { pode: !!nivel?.ti, email };
}

export async function listarColaboradores(incluirInativos = true): Promise<Colaborador[]> {
  let q = sb().from("pessoas_perfil").select("id,slug,nome,email,setor,funcao,ativo,foto_url");
  if (!incluirInativos) q = q.eq("ativo", true);
  const { data } = await q;
  return ((data ?? []) as Colaborador[]).sort((a, b) =>
    (SETORES_PHD.indexOf(a.setor) + 1 || 99) - (SETORES_PHD.indexOf(b.setor) + 1 || 99)
    || pesoFuncao(a.funcao) - pesoFuncao(b.funcao) || a.nome.localeCompare(b.nome, "pt-BR"));
}

function slugifica(nome: string) {
  return nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "pessoa";
}

export async function criarColaborador(input: { nome: string; email: string; setor: string; funcao?: string }, por: string): Promise<string | null> {
  const c = sb();
  const email = input.email.trim().toLowerCase();
  const { data: ja } = await c.from("pessoas_perfil").select("id,ativo").eq("email", email).maybeSingle();
  if (ja) {
    // Já existiu: reativa e atualiza em vez de duplicar.
    const { error } = await c.from("pessoas_perfil").update({ nome: input.nome.trim(), setor: input.setor, funcao: input.funcao || null, ativo: true, atualizado_em: new Date().toISOString() }).eq("id", (ja as { id: number }).id);
    return error ? error.message : null;
  }
  let slug = slugifica(input.nome);
  const { data: existentes } = await c.from("pessoas_perfil").select("slug").like("slug", `${slug}%`);
  const usados = new Set((existentes ?? []).map((e) => (e as { slug: string }).slug));
  if (usados.has(slug)) { let n = 2; while (usados.has(`${slug}-${n}`)) n++; slug = `${slug}-${n}`; }
  const { error } = await c.from("pessoas_perfil").insert({
    slug, nome: input.nome.trim(), email, setor: input.setor, funcao: input.funcao || null, ativo: true, encarregado: false, modelo: false,
  });
  void por;
  return error ? error.message : null;
}

export async function atualizarColaborador(id: number, patch: { nome?: string; email?: string; setor?: string; funcao?: string | null; ativo?: boolean }): Promise<string | null> {
  const p: Record<string, unknown> = { atualizado_em: new Date().toISOString() };
  if (patch.nome !== undefined) p.nome = patch.nome.trim();
  if (patch.email !== undefined) p.email = patch.email.trim().toLowerCase();
  if (patch.setor !== undefined) p.setor = patch.setor;
  if (patch.funcao !== undefined) p.funcao = patch.funcao || null;
  if (patch.ativo !== undefined) p.ativo = !!patch.ativo;
  const { error } = await sb().from("pessoas_perfil").update(p).eq("id", id);
  return error ? error.message : null;
}
