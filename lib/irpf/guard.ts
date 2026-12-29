// Quem pode usar o IRPF: só T.I. por enquanto (módulo oculto). Sem acesso -> 404, sem dar pista de que existe.
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/societario/supabase-server";
import { obterNivelAcesso, podeAcessarModulo } from "@/lib/acesso";

export async function emailIrpf(): Promise<string | null> {
  const user = await getCurrentUser().catch(() => null);
  const email = user?.email?.toLowerCase();
  if (!email) return null;
  const nivel = await obterNivelAcesso(email).catch(() => null);
  return nivel && podeAcessarModulo(nivel, "irpf") ? email : null;
}

export const naoEncontrado = () => NextResponse.json({ error: "Não encontrado." }, { status: 404 });
export const erro = (e: unknown, status = 400) =>
  NextResponse.json({ error: e instanceof Error ? e.message : "Falha." }, { status: (e as { status?: number })?.status ?? status });
