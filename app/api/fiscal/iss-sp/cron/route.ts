import { NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { rodada } from "@/lib/fiscal/iss-sp";

// ISS SP (DAMSP) — rodada noturna. O Vercel Cron chama a cada 5 min entre
// 00h e 05h55 de Brasília (vercel.json); cada chamada processa ~45 s de
// empresas que ainda não rodaram hoje (3 em paralelo). Com 450 empresas e
// ~6 s cada, a fila acaba bem antes do fim da janela; as chamadas seguintes
// encontram a fila vazia e saem na hora.
export const dynamic = "force-dynamic";
// A Prefeitura de SP derruba conexões vindas de fora do Brasil (ECONNRESET
// na região padrão, EUA): estas rotas rodam em São Paulo.
export const preferredRegion = "gru1";
export const maxDuration = 60;

function autorizado(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const a = Buffer.from(req.headers.get("authorization") ?? "");
  const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(req: Request) {
  if (!autorizado(req)) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  try {
    return NextResponse.json({ ok: true, ...(await rodada(45_000, 3)) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Falha." }, { status: 500 });
  }
}
