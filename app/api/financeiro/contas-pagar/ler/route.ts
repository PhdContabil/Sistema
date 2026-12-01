import { NextResponse } from "next/server";
import { db, autorizado, BUCKET, PASTA } from "@/lib/financeiro/contas-pagar";
import { lerBoleto, acharLinhaNoTexto, acharBeneficiario } from "@/lib/financeiro/boleto";
import { extrairTextoNativo } from "@/lib/robo-zen/certidao-parser";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Lê o boleto: JSON { linha } (digitada/colada ou do leitor) ou multipart { arquivo } (PDF do boleto).
 * Devolve os dados (banco, valor, vencimento, fornecedor quando achar) e, para PDF, o anexo já guardado.
 */
export async function POST(req: Request) {
  if (!(await autorizado())) return NextResponse.json({ error: "Sem acesso ao Financeiro." }, { status: 403 });
  if ((req.headers.get("content-type") ?? "").includes("application/json")) {
    const b = (await req.json().catch(() => ({}))) as { linha?: string };
    const d = lerBoleto(String(b.linha ?? ""));
    if (!d) return NextResponse.json({ error: "Não reconheci como boleto. A linha tem 47 números (ou 48, em contas de consumo)." }, { status: 422 });
    return NextResponse.json({ boleto: d });
  }
  const form = await req.formData().catch(() => null);
  const f = form?.get("arquivo");
  if (!(f instanceof File)) return NextResponse.json({ error: "Envie o PDF do boleto." }, { status: 400 });
  if (f.type !== "application/pdf" && !/\.pdf$/i.test(f.name)) return NextResponse.json({ error: "Envie o boleto em PDF." }, { status: 400 });
  if (f.size > 10 * 1024 * 1024) return NextResponse.json({ error: "PDF acima de 10 MB." }, { status: 400 });
  const bytes = Buffer.from(await f.arrayBuffer());
  let texto = "";
  try { texto = await extrairTextoNativo(bytes); } catch { /* PDF ilegível */ }
  const d = texto ? acharLinhaNoTexto(texto) : null;
  const caminho = `${PASTA}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.pdf`;
  const up = await db().storage.from(BUCKET).upload(caminho, bytes, { contentType: "application/pdf", upsert: false });
  return NextResponse.json({
    boleto: d, fornecedor: texto ? acharBeneficiario(texto) : null,
    anexo: up.error ? null : caminho, anexo_nome: f.name.slice(0, 200),
    aviso: d ? undefined : "Não achei o código de barras neste PDF (pode ser um PDF escaneado). Digite ou cole a linha do boleto.",
  });
}
