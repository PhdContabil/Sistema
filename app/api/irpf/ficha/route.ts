// IRPF — ficha completa de um CPF.
import { NextResponse } from "next/server";
import { carregarFicha } from "@/lib/irpf/dados";
import { emailIrpf, erro, naoEncontrado } from "@/lib/irpf/guard";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  if (!(await emailIrpf())) return naoEncontrado();
  const cpf = new URL(req.url).searchParams.get("cpf") ?? "";
  try { return NextResponse.json(await carregarFicha(cpf)); }
  catch (e) { return erro(e, 502); }
}
