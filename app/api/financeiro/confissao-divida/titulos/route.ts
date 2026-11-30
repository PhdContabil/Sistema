import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/societario/supabase-server";
import { obterNivelAcesso, podeAcessarApp } from "@/lib/acesso";
import { getTitulosAbertos, QuestorError } from "@/lib/questor";

// Boletos em aberto de uma empresa para o Termo de Confissão de Dívida
// (API do Questor: /financeiro/titulos-abertos, mesmo cálculo do relatório).
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const user = await getCurrentUser().catch(() => null);
  if (!user?.email) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const nivel = await obterNivelAcesso(user.email);
  if (!podeAcessarApp(nivel, "financeiro", "Termo de Confissão de Dívida")) {
    return NextResponse.json({ error: "Sem acesso ao Financeiro." }, { status: 403 });
  }
  const cod = new URL(req.url).searchParams.get("codigoempresa")?.trim() ?? "";
  if (!/^\d+$/.test(cod)) return NextResponse.json({ error: "Empresa inválida." }, { status: 400 });
  try {
    const clientes = await getTitulosAbertos({ codigoempresa: Number(cod) });
    return NextResponse.json({ titulos: clientes.flatMap((c) => c.titulos ?? []) });
  } catch (e) {
    const status = e instanceof QuestorError ? e.status : 502;
    return NextResponse.json({ error: e instanceof Error ? e.message : "Falha ao consultar o Questor." }, { status });
  }
}
