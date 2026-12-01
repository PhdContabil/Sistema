import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/societario/supabase";
import { BUCKET_OPV, quemOpv } from "@/lib/pessoas/oportunidades";

// Download do currículo anexado a uma indicação: só a gestão, por URL assinada de curta duração.
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const quem = await quemOpv();
  if (!quem.gestor) return NextResponse.json({ error: "Sem acesso." }, { status: 403 });
  const id = new URL(req.url).searchParams.get("id") ?? "";
  const db = supabaseAdmin();
  const { data } = await db.from("opv_respostas").select("curriculo_path,curriculo_nome").eq("id", id).maybeSingle();
  if (!data?.curriculo_path) return NextResponse.json({ error: "Sem currículo." }, { status: 404 });
  const { data: s, error } = await db.storage.from(BUCKET_OPV)
    .createSignedUrl(data.curriculo_path, 60, { download: data.curriculo_nome || true });
  if (error || !s) return NextResponse.json({ error: "Falha ao gerar o link." }, { status: 500 });
  return NextResponse.redirect(s.signedUrl);
}
