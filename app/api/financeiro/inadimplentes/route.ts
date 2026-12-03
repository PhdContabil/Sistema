import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/societario/supabase-server";
import { obterNivelAcesso, podeAcessarApp } from "@/lib/acesso";
import { getTitulosAbertos, QuestorError } from "@/lib/questor";

// Controle de Inadimplentes: títulos a receber vencidos por cliente, com juros e multa
// (API do Questor /financeiro/titulos-abertos — mesmo cálculo do relatório "Inadimplentes e Contas a Receber").
export const dynamic = "force-dynamic";
const APP_INADIMPLENTES = "Controle de Inadimplentes";

export async function GET() {
  const user = await getCurrentUser().catch(() => null);
  if (!user?.email) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (!podeAcessarApp(await obterNivelAcesso(user.email), "financeiro", APP_INADIMPLENTES)) {
    return NextResponse.json({ error: "Sem acesso ao Financeiro." }, { status: 403 });
  }
  try {
    const clientes = await getTitulosAbertos();
    return NextResponse.json({ clientes, atualizado_em: new Date().toISOString() });
  } catch (e) {
    const status = e instanceof QuestorError ? e.status : 502;
    return NextResponse.json({ error: e instanceof Error ? e.message : "Falha ao consultar o Questor." }, { status });
  }
}
