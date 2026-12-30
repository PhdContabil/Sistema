import { NextResponse } from "next/server";
import { db, quemSou, podeVer, podeEditar, montarItens, montarReembolso, CATEGORIAS, STATUS_SOLIC, BUCKET, type Solicitacao } from "@/lib/financeiro/solicitacoes";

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
  return NextResponse.json({ solicitacao: s, anexos: a.data ?? [], comentarios: c.data ?? [], gestor: q.gestor, eu: q.email, podeEditar: podeEditar(q, s) });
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

/** PUT { categoria, itens } — edita a solicitação (gestor sempre; quem abriu, enquanto Aberta). */
export async function PUT(req: Request, { params }: { params: { id: string } }) {
  const q = await quemSou();
  if (!q) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const s = await carregar(Number(params.id));
  if (!s || !podeVer(q, s)) return NextResponse.json({ error: "Solicitação não encontrada." }, { status: 404 });
  if (!podeEditar(q, s)) return NextResponse.json({ error: "Só dá para editar enquanto a solicitação está Aberta." }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as { categoria?: string; itens?: unknown; reembolso?: unknown };
  const m = montarItens(b.itens);
  if ("erro" in m) return NextResponse.json({ error: m.erro }, { status: 400 });
  const categoria = CATEGORIAS.some((c) => c.id === b.categoria) ? b.categoria! : s.categoria;
  const rb = montarReembolso(categoria, b.reembolso);
  if ("erro" in rb) return NextResponse.json({ error: rb.erro }, { status: 400 });
  // Recibo já salvo guardava o valor e a referência antigos: editar a solicitação faz o recibo
  // voltar a usar o valor/descrição atuais (pagadora, colaborador e CPF continuam).
  const reciboAnt = (s as { recibo?: Record<string, unknown> | null }).recibo;
  const recibo = reciboAnt ? (({ valor: _v, proveniente: _p, ...resto }) => resto)(reciboAnt) : reciboAnt;
  const { error } = await db().from("fin_solicitacoes").update({ categoria, ...m.campos, reembolso: rb.dados, ...(reciboAnt ? { recibo } : {}), atualizado_em: new Date().toISOString() }).eq("id", s.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await db().from("fin_solic_comentarios").insert({ solicitacao_id: s.id, autor: q.email, autor_nome: q.nome, texto: "Solicitação editada." });
  return NextResponse.json({ ok: true });
}

/** DELETE — exclui a solicitação, anexos e comentários (mesma regra do editar). */
export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const q = await quemSou();
  if (!q) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const s = await carregar(Number(params.id));
  if (!s || !podeVer(q, s)) return NextResponse.json({ error: "Solicitação não encontrada." }, { status: 404 });
  if (!podeEditar(q, s)) return NextResponse.json({ error: "Só dá para excluir enquanto a solicitação está Aberta." }, { status: 403 });
  const { data: anx } = await db().from("fin_solic_anexos").select("caminho").eq("solicitacao_id", s.id);
  const caminhos = (anx ?? []).map((a) => a.caminho);
  if (caminhos.length) await db().storage.from(BUCKET).remove(caminhos);
  const { error } = await db().from("fin_solicitacoes").delete().eq("id", s.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
