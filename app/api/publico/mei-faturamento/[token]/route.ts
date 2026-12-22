import { NextResponse } from "next/server";
import { lerLink, responder, visaoPublica } from "@/lib/mei/faturamento-link";

// Rota pública (sem login): o salão lê e responde pelo token do link.
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: { token: string } }) {
  const l = await lerLink(params.token);
  if (!l) return NextResponse.json({ error: "Link inválido ou removido." }, { status: 404 });
  return NextResponse.json(visaoPublica(l));
}

export async function POST(req: Request, { params }: { params: { token: string } }) {
  const corpo = await req.json().catch(() => null);
  const r = await responder(params.token, corpo);
  if ("erro" in r) return NextResponse.json({ error: r.erro }, { status: r.status });
  return NextResponse.json({ ok: true });
}
