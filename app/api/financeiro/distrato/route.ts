import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/societario/supabase-server";
import { obterNivelAcesso, podeAcessarApp } from "@/lib/acesso";
import { getEmpresaCadastroDetalhado, getTitulosAbertos, QuestorError } from "@/lib/questor";
import { gerarDistrato } from "@/lib/financeiro/distrato";

// POST { codigoempresa, dataIso?, mesVigencia? (AAAA-MM) } -> texto do distrato (modelo 9 do Access).
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  const user = await getCurrentUser().catch(() => null);
  if (!podeAcessarApp(await obterNivelAcesso(user?.email), "financeiro", "Distrato")) {
    return NextResponse.json({ error: "Sem acesso ao Financeiro." }, { status: 403 });
  }
  const b = (await req.json().catch(() => ({}))) as { codigoempresa?: string | number; dataIso?: string; mesVigencia?: string };
  const cod = Number(b.codigoempresa);
  if (!cod) return NextResponse.json({ error: "Informe o código da empresa." }, { status: 400 });
  const hoje = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const dataIso = /^\d{4}-\d{2}-\d{2}$/.test(b.dataIso ?? "") ? b.dataIso! : hoje;
  const mesVigencia = /^\d{4}-\d{2}$/.test(b.mesVigencia ?? "") ? b.mesVigencia! : hoje.slice(0, 7);
  try {
    const [empresa, c1, c2] = await Promise.all([
      getEmpresaCadastroDetalhado(cod),
      getTitulosAbertos({ codigoempresa: cod, escritorio: 1 }).catch(() => []),
      getTitulosAbertos({ codigoempresa: cod, escritorio: 2 }).catch(() => []),
    ]);
    const titulos = [...c1, ...c2].flatMap((c) => c.titulos ?? []);
    const texto = gerarDistrato(empresa, { dataIso, mesVigencia, titulos });
    return NextResponse.json({ texto, razao: (empresa as { nomeempresa?: string }).nomeempresa ?? "", boletos: titulos.length });
  } catch (e) {
    const status = e instanceof QuestorError ? e.status : 502;
    return NextResponse.json({ error: e instanceof Error ? e.message : "Falha ao gerar o distrato." }, { status });
  }
}
