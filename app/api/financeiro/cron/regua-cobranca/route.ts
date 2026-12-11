import { NextResponse } from "next/server";
import { enviarFila, gerarFila } from "@/lib/cobranca/servico";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Cron da régua de cobrança. ?etapa=gerar (1x por dia útil, monta a fila) | enviar (a cada 10 min, envia até 8 com intervalo). */
export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  if (process.env.CRON_SECRET && req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`)
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  try {
    if (p.get("etapa") === "gerar") return NextResponse.json(await gerarFila("cron"));
    return NextResponse.json(await enviarFila(8, 20_000));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "falha" }, { status: 500 });
  }
}
