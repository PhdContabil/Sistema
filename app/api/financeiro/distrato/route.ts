import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/societario/supabase-server";
import { obterNivelAcesso, podeAcessarApp } from "@/lib/acesso";
import { getEmpresaCadastroDetalhado, getTitulosAbertos, QuestorError } from "@/lib/questor";
import { q } from "@/lib/mei/questor-mei";
import { gerarDistrato, mesVigenciaSugerido, servicosDoDistrato, type ServicoContrato } from "@/lib/financeiro/distrato";

// POST { codigoempresa, dataIso?, mesVigencia? (AAAA-MM; vazio = automático) } -> texto do distrato (modelo 9 do Access).
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  const user = await getCurrentUser().catch(() => null);
  if (!podeAcessarApp(await obterNivelAcesso(user?.email), "financeiro", "Distrato")) {
    return NextResponse.json({ error: "Sem acesso ao Financeiro." }, { status: 403 });
  }
  const b = (await req.json().catch(() => ({}))) as { codigoempresa?: string | number; dataIso?: string; mesVigencia?: string };
  const cod = Number(b.codigoempresa);
  if (!cod) return NextResponse.json({ error: "Informe o código ou o nome da empresa." }, { status: 400 });
  const hoje = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const dataIso = /^\d{4}-\d{2}-\d{2}$/.test(b.dataIso ?? "") ? b.dataIso! : hoje;
  try {
    const empresa = await getEmpresaCadastroDetalhado(cod);
    const cliente = Number((empresa as { codigocliente?: number }).codigocliente) || 0;
    // Serviços fixos do cliente no Financeiro (todos, inclusive encerrados) — mesma fonte do Access.
    let todos: ServicoContrato[] = [];
    if (cliente) {
      const sf = await q("/financeiro/servicos-fixos", { vigentes: "false", salao: cliente });
      if (sf.status === 200) todos = ((sf.json.dados ?? []) as { descricao?: string; competfinalvalid?: string | null }[])
        .filter((x) => x.descricao).map((x) => ({ descricao: String(x.descricao), competfinalvalid: x.competfinalvalid ?? null }));
    }
    const servicos = servicosDoDistrato(todos);
    const mesVigencia = /^\d{4}-\d{2}$/.test(b.mesVigencia ?? "") ? b.mesVigencia! : mesVigenciaSugerido(servicos, hoje.slice(0, 7));
    const [c1, c2] = await Promise.all([
      getTitulosAbertos({ codigoempresa: cod, escritorio: 1 }).catch(() => []),
      getTitulosAbertos({ codigoempresa: cod, escritorio: 2 }).catch(() => []),
    ]);
    const titulos = [...c1, ...c2].flatMap((c) => c.titulos ?? []);
    const texto = gerarDistrato(empresa, { dataIso, mesVigencia, titulos, servicos });
    return NextResponse.json({
      texto, razao: (empresa as { nomeempresa?: string }).nomeempresa ?? "", boletos: titulos.length,
      servicos: servicos.length, mesVigencia,
    });
  } catch (e) {
    const status = e instanceof QuestorError ? e.status : 502;
    return NextResponse.json({ error: e instanceof Error ? e.message : "Falha ao gerar o distrato." }, { status });
  }
}
