// ISS SP — rota do robô local (PC da PHD). Autentica pelo token do robô
// (Authorization: Bearer <token>), gerado em "Ativar robô neste PC".
//   GET  -> próximo trabalho (204 se não houver)
//   POST -> resultado de um trabalho (guias + PDFs em base64)
import { NextResponse } from "next/server";
import { agenteValido, proximoTrabalho, registrarResultado, type ResultadoAgente } from "@/lib/fiscal/iss-sp";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const token = (req: Request) => {
  const h = req.headers.get("authorization") ?? "";
  return h.startsWith("Bearer ") ? h.slice(7).trim() : null;
};

export async function GET(req: Request) {
  if (!(await agenteValido(token(req)))) return NextResponse.json({ error: "Robô não autorizado. Ative de novo pela tela do ISS SP." }, { status: 401 });
  try {
    const t = await proximoTrabalho();
    return t ? NextResponse.json(t, { headers: { "Cache-Control": "no-store" } }) : new Response(null, { status: 204 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Falha." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  if (!(await agenteValido(token(req)))) return NextResponse.json({ error: "Robô não autorizado." }, { status: 401 });
  const r = (await req.json().catch(() => null)) as ResultadoAgente | null;
  if (!r || !Number(r.codigoempresa) || !/^\d{4}-\d{2}$/.test(r.competencia ?? "")) return NextResponse.json({ error: "Resultado inválido." }, { status: 400 });
  return NextResponse.json(await registrarResultado(r));
}
