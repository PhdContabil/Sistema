// Novidades do Núcleo (sino da tela inicial) — SERVIDOR.
// Cada aviso é de um setor (ou de todos). A pessoa vê os do próprio setor + os "todos";
// T.I. e Diretoria veem todos; só a T.I. publica.
import { createClient } from "@supabase/supabase-js";
import { getCurrentUser } from "@/lib/societario/supabase-server";
import { obterNivelAcesso } from "@/lib/acesso";

export const SETORES_NOVIDADE: Record<string, string> = {
  todos: "Todos", contabil: "Contábil", fiscal: "Fiscal", trabalhista: "Trabalhista", financeiro: "Financeiro",
  paralegal: "Paralegal", mei: "MEI", ti: "T.I.",
};

export function db() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Banco indisponível.");
  return createClient(url, key, { auth: { persistSession: false } });
}

export async function quemSou(): Promise<{ email: string; setor: string | null; veTudo: boolean; publica: boolean } | null> {
  const user = await getCurrentUser().catch(() => null);
  const email = user?.email?.toLowerCase();
  if (!email) return null;
  const n = await obterNivelAcesso(email);
  return { email, setor: n.setor, veTudo: n.ti || n.diretoria, publica: n.ti };
}
