import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/societario/supabase";
import { BUCKET_OPV, MAX_CURRICULO, extensaoValida, quemOpv } from "@/lib/pessoas/oportunidades";

// Gera uma URL assinada de UPLOAD (uso único) para o currículo da indicação.
// O arquivo vai direto do navegador ao bucket privado — evita o limite de corpo
// das funções da Vercel (4,5 MB). Leitura continua só pela gestão (ver ../curriculo).
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const quem = await quemOpv();
  if (!quem.acesso) return NextResponse.json({ error: "Sem acesso." }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const ext = extensaoValida(String(body.nome ?? ""));
  if (!ext) return NextResponse.json({ error: "Currículo deve ser PDF, DOC ou DOCX." }, { status: 400 });
  if (!(Number(body.tamanho) > 0) || Number(body.tamanho) > MAX_CURRICULO) {
    return NextResponse.json({ error: "Currículo acima de 10 MB." }, { status: 400 });
  }
  const db = supabaseAdmin();
  const { data: vaga } = await db.from("opv_vagas").select("id,aberta").eq("id", String(body.vaga_id ?? "")).maybeSingle();
  if (!vaga?.aberta) return NextResponse.json({ error: "Vaga não encontrada ou encerrada." }, { status: 404 });

  const path = `${vaga.id}/${crypto.randomUUID()}.${ext}`;
  const { data, error } = await db.storage.from(BUCKET_OPV).createSignedUploadUrl(path);
  if (error || !data) return NextResponse.json({ error: "Falha ao preparar o envio." }, { status: 500 });
  return NextResponse.json({ path, token: data.token });
}
