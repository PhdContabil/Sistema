import { NextResponse } from "next/server";
import { gravar, tokenValido } from "@/lib/fiscal/caixa-postal";

// Webhook da Caixa Postal (DEC) do Questor Novo Zen. Rota pública no middleware;
// a proteção é o token (ZEN_WEBHOOK_TOKEN), o mesmo informado no Zen.
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!process.env.ZEN_WEBHOOK_TOKEN) {
    return NextResponse.json({ error: "Webhook ainda não configurado no Núcleo." }, { status: 503 });
  }
  if (!tokenValido(req)) {
    console.warn("[zen caixa-postal] token inválido; headers recebidos:", Array.from(req.headers.keys()).join(","));
    return NextResponse.json({ error: "Token inválido." }, { status: 401 });
  }
  let corpo: unknown;
  try {
    corpo = await req.json();
  } catch {
    // "Teste de Requisição" do Zen pode vir sem corpo: responde OK.
    return NextResponse.json({ ok: true, gravadas: 0 });
  }
  try {
    const r = await gravar(corpo);
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    console.error("[zen caixa-postal] falha ao gravar:", e);
    return NextResponse.json({ error: "Falha ao gravar a mensagem." }, { status: 500 });
  }
}

/** Alguns testes de conexão fazem GET: só confirma que a rota existe. */
export async function GET() {
  return NextResponse.json({ ok: true, servico: "Caixa Postal (DEC) - Núcleo Contábil" });
}
