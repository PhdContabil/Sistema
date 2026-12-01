import { NextResponse } from "next/server";
import { db, quemSou, podeVer, BUCKET, PASTA, type Solicitacao } from "@/lib/financeiro/solicitacoes";

export const dynamic = "force-dynamic";

const TIPOS = /^(image\/(png|jpe?g|gif|webp)|application\/pdf)$/;

/** POST multipart (arquivo) — imagem/print ou PDF da compra, até 8 MB. */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  const q = await quemSou();
  if (!q) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const { data: s } = await db().from("fin_solicitacoes").select("id,criado_por").eq("id", Number(params.id)).maybeSingle();
  if (!s || !podeVer(q, s as Solicitacao)) return NextResponse.json({ error: "Solicitação não encontrada." }, { status: 404 });
  const form = await req.formData().catch(() => null);
  const f = form?.get("arquivo");
  if (!(f instanceof File)) return NextResponse.json({ error: "Envie o arquivo." }, { status: 400 });
  if (!TIPOS.test(f.type)) return NextResponse.json({ error: "Só imagem (PNG, JPG, GIF, WEBP) ou PDF." }, { status: 400 });
  if (f.size > 8 * 1024 * 1024) return NextResponse.json({ error: "Arquivo acima de 8 MB." }, { status: 400 });
  const ext = (f.name.split(".").pop() || f.type.split("/")[1] || "bin").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5);
  const caminho = `${PASTA}/${s.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const up = await db().storage.from(BUCKET).upload(caminho, Buffer.from(await f.arrayBuffer()), { contentType: f.type, upsert: false });
  if (up.error) return NextResponse.json({ error: up.error.message }, { status: 500 });
  const { error } = await db().from("fin_solic_anexos").insert({ solicitacao_id: s.id, criado_por: q.email, caminho, nome: f.name.slice(0, 200), tipo: f.type });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
