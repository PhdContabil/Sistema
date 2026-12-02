import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/societario/supabase";
import { normalizarLista, quemOpv } from "@/lib/pessoas/oportunidades";

// Cadastro de vagas (gestão: T.I. e Junior). POST cria, PATCH edita / abre / fecha.
export const dynamic = "force-dynamic";

function dados(body: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const k of ["titulo", "area", "nivel", "descricao"]) {
    if (body[k] !== undefined) out[k] = String(body[k] ?? "").trim().slice(0, k === "descricao" ? 5000 : 200);
  }
  for (const k of ["atribuicoes", "conhecimentos", "habilidades"]) {
    if (body[k] !== undefined) out[k] = normalizarLista(body[k]);
  }
  if (body.aberta !== undefined) out.aberta = !!body.aberta;
  return out;
}

export async function POST(req: Request) {
  const quem = await quemOpv();
  if (!quem.gestor) return NextResponse.json({ error: "Sem acesso." }, { status: 403 });
  const d = dados(await req.json().catch(() => ({})));
  if (!d.titulo) return NextResponse.json({ error: "Informe o título." }, { status: 400 });
  const { error } = await supabaseAdmin().from("opv_vagas").insert({ ...d, criado_por: quem.email });
  if (error) return NextResponse.json({ error: "Falha ao salvar." }, { status: 500 });
  return NextResponse.json({ ok: true });
}

export async function PATCH(req: Request) {
  const quem = await quemOpv();
  if (!quem.gestor) return NextResponse.json({ error: "Sem acesso." }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const d = dados(body);
  if (d.titulo !== undefined && !d.titulo) return NextResponse.json({ error: "Informe o título." }, { status: 400 });
  const { error } = await supabaseAdmin().from("opv_vagas")
    .update({ ...d, updated_at: new Date().toISOString() }).eq("id", String(body.id ?? ""));
  if (error) return NextResponse.json({ error: "Falha ao salvar." }, { status: 500 });
  return NextResponse.json({ ok: true });
}
