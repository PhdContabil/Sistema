import { NextResponse } from "next/server";
import { db, quemSou, podeVer, STATUS_SOLIC, type Solicitacao } from "@/lib/financeiro/solicitacoes";

export const dynamic = "force-dynamic";

async function carregar(id: number) {
  const { data } = await db().from("fin_solicitacoes").select("*").eq("id", id).maybeSingle();
  return data as Solicitacao | null;
}

/** GET: a solicitação com anexos e comentários (histórico). */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const q = await quemSou();
  if (!q) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const s = await carregar(Number(params.id));
  if (!s || !podeVer(q, s)) return NextResponse.json({ error: "Solicitação não encontrada." }, { status: 404 });
  const [a, c] = await Promise.all([
    db().from("fin_solic_anexos").select("*").eq("solicitacao_id", s.id).order("criado_em"),
    db().from("fin_solic_comentarios").select("*").eq("solicitacao_id", s.id).order("criado_em"),
  ]);
  return NextResponse.json({ solicitacao: s, anexos: a.data ?? [], comentarios: c.data ?? [], gestor: q.gestor, eu: q.email });
}

/** PATCH { status } — só gestor (Financeiro/T.I./Diretoria). Registra no histórico como comentário. */
export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const q = await quemSou();
  if (!q) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (!q.gestor) return NextResponse.json({ error: "Só o Financeiro altera o status." }, { status: 403 });
  const s = await carregar(Number(params.id));
  if (!s) return NextResponse.json({ error: "Solicitação não encontrada." }, { status: 404 });
  const b = (await req.json().catch(() => ({}))) as { status?: string };
  const st = STATUS_SOLIC.find((x) => x.id === b.status);
  if (!st) return NextResponse.json({ error: "Status inválido." }, { status: 400 });
  if (st.id === s.status) return NextResponse.json({ ok: true });
  const agora = new Date().toISOString();
  const { error } = await db().from("fin_solicitacoes").update({ status: st.id, status_por: q.email, status_em: agora, atualizado_em: agora }).eq("id", s.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const de = STATUS_SOLIC.find((x) => x.id === s.status)?.nome ?? s.status;
  await db().from("fin_solic_comentarios").insert({ solicitacao_id: s.id, autor: q.email, autor_nome: q.nome, texto: `Status: ${de} → ${st.nome}` });
  return NextResponse.json({ ok: true });
}
