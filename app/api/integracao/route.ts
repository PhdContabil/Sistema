// Integração (onboarding de clientes)
//   GET            -> integrações + checklist + CRM + modelo
//   POST { acao }  -> criar | salvar | excluir | checklist | crm_add | crm_del
//                     | paralegal_buscar | vincular | desvincular | paralegal (leitura do Paralegal, ver lib/integracao/paralegal.ts)
import { NextResponse } from "next/server";
import { unstable_noStore as noStore } from "next/cache";
import { carregarTudo, executarAcao, exigirAcessoIntegracao } from "@/lib/integracao/dados";

export const dynamic = "force-dynamic";

export async function GET() {
  noStore();
  const u = await exigirAcessoIntegracao();
  if (u instanceof NextResponse) return u;
  try {
    return NextResponse.json(await carregarTudo());
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Falha ao carregar." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const u = await exigirAcessoIntegracao();
  if (u instanceof NextResponse) return u;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  try {
    return NextResponse.json(await executarAcao(body, u.email));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Falha." }, { status: 400 });
  }
}
