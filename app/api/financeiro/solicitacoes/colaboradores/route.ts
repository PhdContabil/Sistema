import { NextResponse } from "next/server";
import { quemSou } from "@/lib/financeiro/solicitacoes";
import { getFuncionariosAtivos } from "@/lib/questor";

export const dynamic = "force-dynamic";

let cache: { em: number; dados: { nome: string; codigoempresa: number }[] } | null = null;

/** GET — funcionários ativos da PHD Contábil (725) e PHD Digital (893), para o recibo. Só Financeiro. */
export async function GET() {
  const q = await quemSou();
  if (!q) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (!q.gestor) return NextResponse.json({ error: "Só o Financeiro." }, { status: 403 });
  if (!cache || Date.now() - cache.em > 10 * 60_000) {
    try {
      const [a, b] = await Promise.all([getFuncionariosAtivos("11274011000186"), getFuncionariosAtivos("11525190000187")]);
      const dados = [...a.dados, ...b.dados]
        .filter((f) => f.codigoempresa === 725 || f.codigoempresa === 893)
        .map((f) => ({ nome: f.nomefunc.trim(), codigoempresa: f.codigoempresa }))
        .sort((x, y) => x.nome.localeCompare(y.nome, "pt-BR"));
      cache = { em: Date.now(), dados };
    } catch (e) {
      return NextResponse.json({ error: `Questor: ${(e as Error).message}`, colaboradores: [] }, { status: 200 });
    }
  }
  return NextResponse.json({ colaboradores: cache.dados });
}
