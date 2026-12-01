import { NextResponse } from "next/server";
import { db, autorizado, BUCKET } from "@/lib/financeiro/contas-pagar";

export const dynamic = "force-dynamic";

/** GET ?id=<conta> — abre o PDF do boleto (link assinado de 1 hora). */
export async function GET(req: Request) {
  if (!(await autorizado())) return NextResponse.json({ error: "Sem acesso ao Financeiro." }, { status: 403 });
  const id = Number(new URL(req.url).searchParams.get("id"));
  const { data } = await db().from("fin_contas_pagar").select("anexo").eq("id", id).maybeSingle();
  if (!data?.anexo) return NextResponse.json({ error: "Sem anexo." }, { status: 404 });
  const { data: u } = await db().storage.from(BUCKET).createSignedUrl(data.anexo, 3600);
  if (!u?.signedUrl) return NextResponse.json({ error: "Arquivo não encontrado." }, { status: 404 });
  return NextResponse.redirect(u.signedUrl, 302);
}
