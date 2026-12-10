import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/societario/supabase";
import { quemOpv } from "@/lib/pessoas/oportunidades";
import { gerarPdfVaga, nomeArquivoVaga } from "@/lib/pessoas/oportunidades-pdf";
import { gerarPngVaga } from "@/lib/pessoas/oportunidades-arte";

// Arte da vaga para compartilhar (LinkedIn): ?formato=png|pdf. Só quem tem acesso ao app;
// vaga confidencial ou fechada só para gestores.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(req: Request, { params }: { params: { id: string } }) {
  const quem = await quemOpv();
  if (!quem.acesso) return NextResponse.json({ error: "Sem acesso." }, { status: 403 });
  const { data: v } = await supabaseAdmin().from("opv_vagas").select("*").eq("id", params.id).maybeSingle();
  if (!v) return NextResponse.json({ error: "Vaga não encontrada." }, { status: 404 });
  if (!quem.gestor && (v.confidencial !== false || !v.aberta || v.surpresa)) return NextResponse.json({ error: "Vaga não divulgável." }, { status: 403 });
  const png = new URL(req.url).searchParams.get("formato") === "png";
  const nome = nomeArquivoVaga(v.titulo).replace(/\.pdf$/, png ? ".png" : ".pdf");
  const buf = png ? await gerarPngVaga(v) : gerarPdfVaga(v);
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": png ? "image/png" : "application/pdf",
      "Content-Disposition": `attachment; filename="${nome}"`,
      "Cache-Control": "no-store",
    },
  });
}
