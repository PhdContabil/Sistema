// Paralegal · Painel de Licenças
//   GET -> empresas com VISA / C.L.I. / licença Municipal (texto original) + CNAE x conselho.
// Somente leitura. A situação (vigente, vencendo...) é calculada na tela, com a data de hoje.
import { NextResponse } from "next/server";
import { unstable_noStore as noStore } from "next/cache";
import { ehResposta, exigirAcessoParalegal } from "@/lib/robo-zen/guard";
import { listarLicencas } from "@/lib/licencas";

export const dynamic = "force-dynamic";

export async function GET() {
  noStore();
  const u = await exigirAcessoParalegal();
  if (ehResposta(u)) return u;
  try {
    return NextResponse.json(await listarLicencas());
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Falha ao listar." }, { status: 500 });
  }
}
