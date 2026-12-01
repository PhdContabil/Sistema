import { NextResponse } from "next/server";
import { db, quemSou, enviarEmailSolicitacao } from "@/lib/financeiro/solicitacoes";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** POST — envia o e-mail da solicitação ao Financeiro (uma vez; chamado depois de subir os anexos). */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  const q = await quemSou();
  if (!q) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const { data: s } = await db().from("fin_solicitacoes").select("id,criado_por,email_enviado_em").eq("id", Number(params.id)).maybeSingle();
  if (!s || s.criado_por.toLowerCase() !== q.email) return NextResponse.json({ error: "Solicitação não encontrada." }, { status: 404 });
  if (s.email_enviado_em) return NextResponse.json({ ok: true, jaEnviado: true });
  const r = await enviarEmailSolicitacao(s.id, new URL(req.url).origin);
  if (!r.ok) return NextResponse.json({ error: r.erro }, { status: 502 });
  await db().from("fin_solicitacoes").update({ email_enviado_em: new Date().toISOString(), email_de: r.de }).eq("id", s.id);
  return NextResponse.json({ ok: true, de: r.de });
}
