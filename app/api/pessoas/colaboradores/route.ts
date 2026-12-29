import { NextResponse } from "next/server";
import { atualizarColaborador, criarColaborador, listarColaboradores, podeGerirColaboradores, SETORES_PHD } from "@/lib/pessoas/colaboradores";

export const dynamic = "force-dynamic";

async function guarda() {
  const q = await podeGerirColaboradores();
  return q.pode ? q : null;
}

export async function GET() {
  if (!(await guarda())) return NextResponse.json({ error: "Não encontrado." }, { status: 404 });
  return NextResponse.json({ colaboradores: await listarColaboradores(true) });
}

/** Inclui um colaborador. */
export async function POST(req: Request) {
  const q = await guarda();
  if (!q) return NextResponse.json({ error: "Não encontrado." }, { status: 404 });
  const b = await req.json().catch(() => ({}));
  const nome = String(b.nome || "").trim(), email = String(b.email || "").trim().toLowerCase(), setor = String(b.setor || "");
  if (!nome || !email || !setor) return NextResponse.json({ error: "Nome, e-mail e setor são obrigatórios." }, { status: 400 });
  if (!/^[^@\s]+@phdcontabil\.com\.br$/.test(email)) return NextResponse.json({ error: "Use o e-mail da PHD (@phdcontabil.com.br)." }, { status: 400 });
  if (!SETORES_PHD.includes(setor)) return NextResponse.json({ error: "Setor inválido." }, { status: 400 });
  const erro = await criarColaborador({ nome, email, setor, funcao: b.funcao ? String(b.funcao) : undefined }, q.email);
  return erro ? NextResponse.json({ error: erro }, { status: 400 }) : NextResponse.json({ ok: true });
}

/** Edita (nome, e-mail, setor, função) ou exclui/reativa (ativo). */
export async function PATCH(req: Request) {
  if (!(await guarda())) return NextResponse.json({ error: "Não encontrado." }, { status: 404 });
  const b = await req.json().catch(() => ({}));
  const id = Number(b.id);
  if (!id) return NextResponse.json({ error: "Informe o colaborador." }, { status: 400 });
  if (b.setor !== undefined && !SETORES_PHD.includes(b.setor)) return NextResponse.json({ error: "Setor inválido." }, { status: 400 });
  if (b.email !== undefined && !/^[^@\s]+@phdcontabil\.com\.br$/.test(String(b.email).trim().toLowerCase())) return NextResponse.json({ error: "Use o e-mail da PHD (@phdcontabil.com.br)." }, { status: 400 });
  const erro = await atualizarColaborador(id, { nome: b.nome, email: b.email, setor: b.setor, funcao: b.funcao, ativo: b.ativo });
  return erro ? NextResponse.json({ error: erro }, { status: 400 }) : NextResponse.json({ ok: true });
}
