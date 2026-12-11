import { NextResponse } from "next/server";
import { getSocios, hasApiKey, QuestorError } from "@/lib/questor";
import { ehCompetencia, socioNaCompetencia } from "@/lib/lucros-distribuidos";
import { exigirContabil } from "../../informe-rendimentos/_auth";

export const dynamic = "force-dynamic";

/**
 * Sócios de uma empresa. Com `competencia` (AAAA-MM), traz quem fazia parte da sociedade
 * naquele mês (inclusive quem saiu depois); sem ela, só os sócios atuais, como no Access.
 */
export async function GET(req: Request) {
  if (!(await exigirContabil())) return NextResponse.json({ error: "Sem acesso ao módulo Contábil." }, { status: 403 });
  if (!hasApiKey()) return NextResponse.json({ error: "QUESTOR_API_KEY não configurada no servidor." }, { status: 412 });
  const params = new URL(req.url).searchParams;
  const empresa = Number(params.get("empresa"));
  if (!Number.isInteger(empresa) || empresa <= 0) return NextResponse.json({ error: "Empresa inválida." }, { status: 400 });
  const competencia = params.get("competencia");
  if (competencia && !ehCompetencia(competencia)) return NextResponse.json({ error: "Competência inválida." }, { status: 400 });
  try {
    const r = await getSocios(!!competencia);
    const socios = (r.dados ?? [])
      .filter((s) => s.codigoempresa === empresa && (!competencia || socioNaCompetencia(s, competencia)))
      .map((s) => ({ codigo: s.codigosocio, nome: s.nomesocio ?? "", saida: s.datafimsocio ? s.datafimsocio.slice(0, 10) : null }))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    return NextResponse.json({ socios });
  } catch (e) {
    const status = e instanceof QuestorError ? e.status : 502;
    return NextResponse.json({ error: e instanceof Error ? e.message : "Falha ao consultar a API Questor." }, { status });
  }
}
