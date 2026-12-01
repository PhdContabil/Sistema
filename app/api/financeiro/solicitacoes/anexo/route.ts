import { NextResponse } from "next/server";
import { db, quemSou, podeVer, BUCKET, type Solicitacao } from "@/lib/financeiro/solicitacoes";

export const dynamic = "force-dynamic";

/** GET ?id=<anexo> — confere o acesso e redireciona para um link assinado de 1 hora. */
export async function GET(req: Request) {
  const q = await quemSou();
  if (!q) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const id = Number(new URL(req.url).searchParams.get("id"));
  const { data: a } = await db().from("fin_solic_anexos").select("caminho,solicitacao_id").eq("id", id).maybeSingle();
  if (!a) return NextResponse.json({ error: "Anexo não encontrado." }, { status: 404 });
  const { data: s } = await db().from("fin_solicitacoes").select("criado_por").eq("id", a.solicitacao_id).maybeSingle();
  if (!s || !podeVer(q, s as Solicitacao)) return NextResponse.json({ error: "Anexo não encontrado." }, { status: 404 });
  const { data, error } = await db().storage.from(BUCKET).createSignedUrl(a.caminho, 3600);
  if (error || !data?.signedUrl) return NextResponse.json({ error: "Arquivo não encontrado." }, { status: 404 });
  return NextResponse.redirect(data.signedUrl, 302);
}
