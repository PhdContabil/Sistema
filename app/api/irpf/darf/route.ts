// IRPF — DARF da quota via SICALC (Integra Contador). PAGO: só por clique.
import { NextResponse } from "next/server";
import { gerarDarfIrpf } from "@/lib/irpf/darf";
import { emailIrpf, erro, naoEncontrado } from "@/lib/irpf/guard";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  const email = await emailIrpf();
  if (!email) return naoEncontrado();
  try {
    const r = await gerarDarfIrpf(await req.json(), email);
    if (!r.ok) return NextResponse.json({ error: r.mensagem }, { status: 422 });
    return new NextResponse(Buffer.from(r.pdf, "base64"), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${r.nome}"` },
    });
  } catch (e) { return erro(e); }
}
