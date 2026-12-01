// Paralegal · Painel de Licenças
//   POST -> traz do Questor as empresas ativas que ainda não estão no controle ("A preencher")
//           e marca as que saíram da carteira ativa. `?forcar=1` ignora o intervalo de 10 minutos.
import { NextResponse } from "next/server";
import { ehResposta, exigirAcessoParalegal } from "@/lib/robo-zen/guard";
import { sincronizarQuestor } from "@/lib/licencas";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  const u = await exigirAcessoParalegal();
  if (ehResposta(u)) return u;
  try {
    const forcar = new URL(req.url).searchParams.get("forcar") === "1";
    return NextResponse.json(await sincronizarQuestor(u.email, forcar));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Falha ao sincronizar." }, { status: 500 });
  }
}
