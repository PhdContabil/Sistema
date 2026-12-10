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
    // Escritório 1 = PHD Contábil; 893 = PHD Digital e Legalização; 2 = PHD Negócios e Investimentos.
    const [c1, c893, c2] = await Promise.all([getTitulosAbertos({ escritorio: 1 }), getTitulosAbertos({ escritorio: 893 }), getTitulosAbertos({ escritorio: 2 })]);
    const clientes = [...c1.map((c) => ({ ...c, escritorio: 1 })), ...c893.map((c) => ({ ...c, escritorio: 893 })), ...c2.map((c) => ({ ...c, escritorio: 2 }))];
    return NextResponse.json({ clientes, atualizado_em: new Date().toISOString() });
  } catch (e) {
    const status = e instanceof QuestorError ? e.status : 502;
    return NextResponse.json({ error: e instanceof Error ? e.message : "Falha ao consultar o Questor." }, { status });
  }
}
