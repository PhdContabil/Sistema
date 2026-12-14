import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/societario/supabase";
import { normalizarLista, quemOpv } from "@/lib/pessoas/oportunidades";
import { divulgarVaga, enviarDivulgacao } from "@/lib/pessoas/oportunidades-divulgacao";

// Cadastro de vagas (gestão: T.I. e Junior). POST cria, PATCH edita / abre / fecha,
// PUT reenvia a divulgação por e-mail (manual).
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function dados(body: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const k of ["titulo", "area", "nivel", "descricao"]) {
    if (body[k] !== undefined) out[k] = String(body[k] ?? "").trim().slice(0, k === "descricao" ? 5000 : 200);
  }
  for (const k of ["regime", "modalidade", "horario", "local_trabalho", "remuneracao", "beneficios_obs"]) {
    if (body[k] !== undefined) out[k] = String(body[k] ?? "").trim().slice(0, 200) || null;
  }
  for (const k of ["atribuicoes", "conhecimentos", "habilidades", "beneficios"]) {
    if (body[k] !== undefined) out[k] = normalizarLista(body[k]);
  }
  if (body.aberta !== undefined) out.aberta = !!body.aberta;
  if (body.confidencial !== undefined) out.confidencial = !!body.confidencial;
  if (body.surpresa !== undefined) out.surpresa = !!body.surpresa;
  if (body.surpresa_chave !== undefined) out.surpresa_chave = body.surpresa_chave ? String(body.surpresa_chave).slice(0, 40) : null;
  return out;
}

export async function POST(req: Request) {
  const quem = await quemOpv();
  if (!quem.gestor) return NextResponse.json({ error: "Sem acesso." }, { status: 403 });
  const d = dados(await req.json().catch(() => ({})));
  if (!d.titulo) return NextResponse.json({ error: "Informe o título." }, { status: 400 });
  const { data, error } = await supabaseAdmin().from("opv_vagas").insert({ ...d, criado_por: quem.email }).select("id, aberta, confidencial").single();
  if (error || !data) return NextResponse.json({ error: "Falha ao salvar." }, { status: 500 });
  // Vaga nova não confidencial e aberta: divulga uma vez.
  const div = data.confidencial === false && data.aberta ? await divulgarVaga(data.id) : null;
  return NextResponse.json({ ok: true, divulgacao: div });
}

export async function PATCH(req: Request) {
  const quem = await quemOpv();
  if (!quem.gestor) return NextResponse.json({ error: "Sem acesso." }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const d = dados(body);
  if (d.titulo !== undefined && !d.titulo) return NextResponse.json({ error: "Informe o título." }, { status: 400 });
  const { data, error } = await supabaseAdmin().from("opv_vagas")
    .update({ ...d, updated_at: new Date().toISOString() }).eq("id", String(body.id ?? ""))
    .select("id, aberta, confidencial, divulgada_em").maybeSingle();
  if (error) return NextResponse.json({ error: "Falha ao salvar." }, { status: 500 });
  // Deixou de ser confidencial (e nunca foi divulgada): divulga uma única vez.
  const div = data && data.confidencial === false && data.aberta && !data.divulgada_em ? await divulgarVaga(data.id) : null;
  return NextResponse.json({ ok: true, divulgacao: div });
}

/** Reenvio manual. { id } => geral@ ; { id, teste: true } => só para o próprio gestor (não marca divulgada_em). */
export async function PUT(req: Request) {
  const quem = await quemOpv();
  if (!quem.gestor) return NextResponse.json({ error: "Sem acesso." }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const id = String(body.id ?? "");
  if (body.teste) {
    const { data: v } = await supabaseAdmin().from("opv_vagas").select("*").eq("id", id).maybeSingle();
    if (!v) return NextResponse.json({ error: "Vaga não encontrada." }, { status: 404 });
    const ok = await enviarDivulgacao(v, quem.email);
    return ok ? NextResponse.json({ ok, para: quem.email }) : NextResponse.json({ error: "Falha ao enviar." }, { status: 502 });
  }
  const r = await divulgarVaga(id, true);
  if (!r.ok) return NextResponse.json({ error: r.erro || "Falha ao divulgar." }, { status: 400 });
  return NextResponse.json({ ok: true });
}
