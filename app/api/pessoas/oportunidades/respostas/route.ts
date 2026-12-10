import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/societario/supabase";
import { enviarEmail, layoutEmail } from "@/lib/pessoas/notificar";
import {
  AVISO_OPV, BUCKET_OPV, PERGUNTAS_INDICACAO, PERGUNTAS_INTERESSE, STATUS_OPV, quemOpv,
} from "@/lib/pessoas/oportunidades";

// Manifestação de interesse / indicação (POST, qualquer pessoa com acesso ao app)
// e acompanhamento pela gestão (PATCH: status e anotação interna).
export const dynamic = "force-dynamic";

const BASE = process.env.NEXT_PUBLIC_APP_URL || "https://system-contabilidade.vercel.app";

export async function POST(req: Request) {
  const quem = await quemOpv();
  if (!quem.acesso) return NextResponse.json({ error: "Sem acesso." }, { status: 403 });

  const fd = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!fd) return NextResponse.json({ error: "Formulário inválido." }, { status: 400 });
  const vagaId = String(fd.vaga_id ?? "");
  const tipo = String(fd.tipo ?? "");
  if (tipo !== "interesse" && tipo !== "indicacao") return NextResponse.json({ error: "Tipo inválido." }, { status: 400 });

  const db = supabaseAdmin();
  const { data: vaga } = await db.from("opv_vagas").select("*").eq("id", vagaId).maybeSingle();
  if (vaga?.surpresa) return NextResponse.json({ error: "Esta vaga não recebe respostas." }, { status: 400 });
  if (!vaga || !vaga.aberta) return NextResponse.json({ error: "Vaga não encontrada ou encerrada." }, { status: 404 });

  const perguntas = tipo === "interesse" ? PERGUNTAS_INTERESSE : PERGUNTAS_INDICACAO;
  const respostas: Record<string, string> = {};
  for (const p of perguntas) {
    const v = String(fd[p.campo] ?? "").trim().slice(0, 5000);
    if (p.obrigatorio && !v) return NextResponse.json({ error: `Preencha: ${p.rotulo}` }, { status: 400 });
    if (v) respostas[p.campo] = v;
  }

  // Currículo já enviado direto ao bucket (ver ../upload): confere caminho e existência.
  let curriculo_path: string | null = null;
  let curriculo_nome: string | null = null;
  const cp = tipo === "indicacao" ? String(fd.curriculo_path ?? "") : "";
  if (cp) {
    const m = cp.match(/^([0-9a-f-]{36})\/([0-9a-f-]{36}\.(pdf|docx?))$/);
    if (!m || m[1] !== vaga.id) return NextResponse.json({ error: "Currículo inválido." }, { status: 400 });
    const { data: achou } = await db.storage.from(BUCKET_OPV).list(vaga.id, { search: m[2] });
    if (!achou?.some((o) => o.name === m[2])) return NextResponse.json({ error: "Currículo não encontrado." }, { status: 400 });
    curriculo_path = cp;
    curriculo_nome = String(fd.curriculo_nome ?? "").slice(0, 200) || m[2];
  }

  const { error } = await db.from("opv_respostas").insert({
    vaga_id: vaga.id, tipo, autor_email: quem.email, autor_nome: quem.nome, respostas, curriculo_path, curriculo_nome,
  });
  if (error) {
    if (curriculo_path) await db.storage.from(BUCKET_OPV).remove([curriculo_path]);
    return NextResponse.json({ error: "Não foi possível registrar." }, { status: 500 });
  }

  // Aviso sem conteúdo sensível: só o tipo e a vaga.
  const oque = tipo === "interesse" ? "Nova manifestação de interesse" : "Nova indicação";
  const assunto = `${oque} na vaga ${vaga.titulo}`;
  const html = layoutEmail(assunto, `${oque} na vaga <strong>${String(vaga.titulo).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)}</strong> — veja no Núcleo.`, {
    texto: "Abrir no Núcleo", url: `${BASE}/m/pessoas/oportunidades?aba=respostas`,
  });
  await Promise.all(AVISO_OPV.map((p) => enviarEmail(p, assunto, html).catch(() => false)));

  return NextResponse.json({ ok: true });
}

export async function PATCH(req: Request) {
  const quem = await quemOpv();
  if (!quem.gestor) return NextResponse.json({ error: "Sem acesso." }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const id = String(body.id ?? "");
  const upd: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (body.status !== undefined) {
    if (!(body.status in STATUS_OPV)) return NextResponse.json({ error: "Status inválido." }, { status: 400 });
    upd.status = body.status;
  }
  if (body.anotacao !== undefined) upd.anotacao = String(body.anotacao).slice(0, 5000);
  const { error } = await supabaseAdmin().from("opv_respostas").update(upd).eq("id", id);
  if (error) return NextResponse.json({ error: "Falha ao salvar." }, { status: 500 });
  return NextResponse.json({ ok: true });
}
