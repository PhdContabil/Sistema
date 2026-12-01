import { NextResponse } from "next/server";
import { db, quemSou, podeVer, type Solicitacao } from "@/lib/financeiro/solicitacoes";

export const dynamic = "force-dynamic";

/** POST { texto } — comentário/justificativa. Quem pode ver a solicitação pode comentar. */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  const q = await quemSou();
  if (!q) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const { data: s } = await db().from("fin_solicitacoes").select("id,criado_por").eq("id", Number(params.id)).maybeSingle();
  if (!s || !podeVer(q, s as Solicitacao)) return NextResponse.json({ error: "Solicitação não encontrada." }, { status: 404 });
  const b = (await req.json().catch(() => ({}))) as { texto?: string };
  const texto = String(b.texto ?? "").trim();
  if (!texto) return NextResponse.json({ error: "Escreva o comentário." }, { status: 400 });
  const { error } = await db().from("fin_solic_comentarios").insert({ solicitacao_id: s.id, autor: q.email, autor_nome: q.nome, texto: texto.slice(0, 5000) });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await db().from("fin_solicitacoes").update({ atualizado_em: new Date().toISOString() }).eq("id", s.id);
  return NextResponse.json({ ok: true });
}
