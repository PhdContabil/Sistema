// Financeiro › Contas a Pagar — SERVIDOR. Só Financeiro, T.I. e Diretoria (regra do módulo).
import { createClient } from "@supabase/supabase-js";
import { getCurrentUser } from "@/lib/societario/supabase-server";
import { obterNivelAcesso, podeAcessarApp } from "@/lib/acesso";

export const APP_CONTAS_PAGAR = "Contas a Pagar";
export const BUCKET = "ticket-anexos";
export const PASTA = "fin-contas-pagar";

export function db() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Banco indisponível.");
  return createClient(url, key, { auth: { persistSession: false } });
}

/** E-mail de quem pode usar; null = sem acesso. */
export async function autorizado(): Promise<string | null> {
  const user = await getCurrentUser().catch(() => null);
  const email = user?.email?.toLowerCase();
  if (!email) return null;
  return podeAcessarApp(await obterNivelAcesso(email), "financeiro", APP_CONTAS_PAGAR) ? email : null;
}
