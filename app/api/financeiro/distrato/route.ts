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
    // A empresa pode ter mais de um cliente no Financeiro: o do próprio contrato (em geral com o mesmo código da empresa)
    // e um "- PROFISSIONAIS", que fatura os MEIs ligados ao salão. O cadastro da empresa às vezes aponta para o de profissionais,
    // então o distrato usa o cliente do contrato e deixa de fora os serviços dos profissionais (MEI).
    const candidatos = [...new Set([cod, Number((empresa as { codigocliente?: number }).codigocliente) || 0].filter(Boolean))];
    const clientes = (await Promise.all(candidatos.map(async (c) => {
      const r = await q("/financeiro/clientes", { codigo: c });
      const x = ((r.json?.dados ?? []) as { codigocliente?: number; codigoempresa?: number; nome?: string }[])[0];
      return x && Number(x.codigoempresa) === cod ? { codigo: Number(x.codigocliente), nome: String(x.nome ?? "") } : null;
    }))).filter(Boolean) as { codigo: number; nome: string }[];
    const doContrato = clientes.filter((c) => !/profission/i.test(c.nome));
    const usar = (doContrato.length ? doContrato : clientes).map((c) => c.codigo);
    let todos: ServicoContrato[] = [];
    for (const cliente of usar.length ? usar : candidatos) {
      const sf = await q("/financeiro/servicos-fixos", { vigentes: "false", salao: cliente });
      if (sf.status === 200) todos = todos.concat(((sf.json.dados ?? []) as { descricao?: string; competfinalvalid?: string | null; codigoempresa_mei?: number | null; codigocliente?: number }[])
        .filter((x) => x.descricao && !x.codigoempresa_mei && Number(x.codigocliente) === cliente && Number((x as { codigoservicoescrit?: number }).codigoservicoescrit) !== 999)
        .map((x) => ({ descricao: String(x.descricao), competfinalvalid: x.competfinalvalid ?? null })));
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
