// Vercel Cron, todo dia 15 às 8h (11:00 UTC): e-mail com as licenças que vencem nos próximos 30 dias.
// Só roda com o CRON_SECRET. O POST (usuário do Paralegal logado) manda um teste SÓ para quem clicou.
import { NextRequest, NextResponse } from "next/server";
import { ehResposta, exigirAcessoParalegal } from "@/lib/robo-zen/guard";
import { enviarRelatorioVencimentos } from "@/lib/licencas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  try {
    return NextResponse.json({ ok: true, ...(await enviarRelatorioVencimentos()) });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "falha" }, { status: 500 });
  }
}

export async function POST() {
  const u = await exigirAcessoParalegal();
  if (ehResposta(u)) return u;
  try {
    return NextResponse.json({ ok: true, ...(await enviarRelatorioVencimentos({ para: [u.email] })) });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "falha" }, { status: 500 });
  }
}
