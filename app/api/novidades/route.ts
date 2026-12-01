import { NextResponse } from "next/server";
import { db, quemSou, SETORES_NOVIDADE } from "@/lib/novidades";

export const dynamic = "force-dynamic";

/** GET: avisos que a pessoa pode ver (últimos 60), com "lida" e se ela pode publicar. */
export async function GET() {
  const q = await quemSou();
  if (!q) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  let qy = db().from("nucleo_novidades").select("*").order("criado_em", { ascending: false }).limit(60);
  if (!q.veTudo) qy = qy.in("setor", q.setor ? ["todos", q.setor] : ["todos"]);
  const { data, error } = await qy;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const ids = (data ?? []).map((n) => n.id);
  const { data: lidas } = ids.length ? await db().from("nucleo_novidades_lidas").select("novidade_id").eq("email", q.email).in("novidade_id", ids) : { data: [] };
  const set = new Set((lidas ?? []).map((l) => l.novidade_id));
  return NextResponse.json({
    novidades: (data ?? []).map((n) => ({ ...n, setor_nome: SETORES_NOVIDADE[n.setor] ?? n.setor, lida: set.has(n.id) })),
    podePublicar: q.veTudo,
  });
}

/** POST { setor, titulo, resumo, link? } — publica um aviso (só T.I./Diretoria). */
export async function POST(req: Request) {
  const q = await quemSou();
  if (!q) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (!q.veTudo) return NextResponse.json({ error: "Só a T.I. publica novidades." }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as { setor?: string; titulo?: string; resumo?: string; link?: string };
  const setor = b.setor && SETORES_NOVIDADE[b.setor] ? b.setor : "todos";
  const titulo = String(b.titulo ?? "").trim(), resumo = String(b.resumo ?? "").trim();
  if (!titulo || !resumo) return NextResponse.json({ error: "Preencha o título e o resumo." }, { status: 400 });
  const link = String(b.link ?? "").trim();
  const { data, error } = await db().from("nucleo_novidades").insert({
    criado_por: q.email, setor, titulo: titulo.slice(0, 150), resumo: resumo.slice(0, 4000), link: link.startsWith("/") ? link.slice(0, 300) : null,
  }).select("id").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, id: data.id });
}

/** PATCH { id } ou { todas: true } — marca como lida. */
export async function PATCH(req: Request) {
  const q = await quemSou();
  if (!q) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as { id?: number; ids?: number[] };
  const ids = (b.ids ?? (b.id ? [b.id] : [])).map(Number).filter((n) => n > 0).slice(0, 100);
  if (!ids.length) return NextResponse.json({ ok: true });
  const { error } = await db().from("nucleo_novidades_lidas").upsert(ids.map((id) => ({ novidade_id: id, email: q.email })), { onConflict: "novidade_id,email", ignoreDuplicates: true });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
