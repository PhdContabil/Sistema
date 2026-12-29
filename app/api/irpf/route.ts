// IRPF — dados da tela principal (todas as declarações, clientes, responsáveis).
import { NextResponse } from "next/server";
import { carregarSistema, listarOS, sociosSemIrpf } from "@/lib/irpf/dados";
import { emailIrpf, erro, naoEncontrado } from "@/lib/irpf/guard";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  if (!(await emailIrpf())) return naoEncontrado();
  const p = new URL(req.url).searchParams;
  try {
    if (p.get("ver") === "socios") return NextResponse.json({ dados: await sociosSemIrpf() });
    if (p.get("ver") === "os") return NextResponse.json({ dados: await listarOS() });
    return NextResponse.json(await carregarSistema(p.get("atualizar") === "1"));
  } catch (e) { return erro(e, 502); }
}
