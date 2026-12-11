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
  const b = (await req.json().catch(() => ({}))) as { codigoempresa?: string | number; dataIso?: string; mesVigencia?: string; clientes?: number[] };
  const cod = Number(b.codigoempresa);
  if (!cod) return NextResponse.json({ error: "Informe o código ou o nome da empresa." }, { status: 400 });
  const hoje = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const dataIso = /^\d{4}-\d{2}-\d{2}$/.test(b.dataIso ?? "") ? b.dataIso! : hoje;
  try {
    const empresa = await getEmpresaCadastroDetalhado(cod);
    // A empresa pode ter mais de um cliente no Financeiro (o do contrato, um "- PROFISSIONAIS" dos MEIs ligados ao salão etc.).
    // Junta os vinculados (mesmo código, o do cadastro da empresa e os que têm boleto da empresa) e a pessoa escolhe quais entram.
    const [t1, t893, t2] = await Promise.all([1, 893, 2].map((e) => getTitulosAbertos({ codigoempresa: cod, escritorio: e }).catch(() => [])));
    const extras = (b.clientes ?? []).map(Number).filter(Boolean);
    const candidatos = [...new Set([cod, Number((empresa as { codigocliente?: number }).codigocliente) || 0, ...[...t1, ...t893, ...t2].map((c) => c.codigocliente), ...extras].filter(Boolean))];
    const vinculados = (await Promise.all(candidatos.map(async (c) => {
      const r = await q("/financeiro/clientes", { codigo: c });
      const x = ((r.json?.dados ?? []) as { codigocliente?: number; codigoempresa?: number; nome?: string }[])[0];
      if (!x?.codigocliente) return null;
      if (Number(x.codigoempresa) !== cod && !extras.includes(c)) return null;
      return { codigo: Number(x.codigocliente), nome: String(x.nome ?? ""), profissionais: /profission/i.test(String(x.nome ?? "")) };
    }))).filter(Boolean) as { codigo: number; nome: string; profissionais: boolean }[];
    const padrao = vinculados.filter((c) => !c.profissionais).map((c) => c.codigo);
    const selecionados = b.clientes?.length ? vinculados.filter((c) => b.clientes!.map(Number).includes(c.codigo)).map((c) => c.codigo) : (padrao.length ? padrao : vinculados.map((c) => c.codigo));
    let todos: ServicoContrato[] = [];
    for (const cliente of selecionados) {
      const sf = await q("/financeiro/servicos-fixos", { vigentes: "false", salao: cliente });
      if (sf.status === 200) todos = todos.concat(((sf.json.dados ?? []) as { descricao?: string; competfinalvalid?: string | null; codigocliente?: number; codigoservicoescrit?: number }[])
        .filter((x) => x.descricao && Number(x.codigocliente) === cliente && Number(x.codigoservicoescrit) !== 999)
        .map((x) => ({ descricao: String(x.descricao), competfinalvalid: x.competfinalvalid ?? null })));
    }
    const servicos = servicosDoDistrato(todos);
    const mesVigencia = /^\d{4}-\d{2}$/.test(b.mesVigencia ?? "") ? b.mesVigencia! : mesVigenciaSugerido(servicos, hoje.slice(0, 7));
    const titulos = [...t1, ...t893, ...t2].flatMap((c) => c.titulos ?? []);
    const texto = gerarDistrato(empresa, { dataIso, mesVigencia, titulos, servicos });
    return NextResponse.json({
      texto, razao: (empresa as { nomeempresa?: string }).nomeempresa ?? "", boletos: titulos.length,
      servicos: servicos.length, mesVigencia, clientes: vinculados, selecionados,
    });
  } catch (e) {
    const status = e instanceof QuestorError ? e.status : 502;
    return NextResponse.json({ error: e instanceof Error ? e.message : "Falha ao gerar o distrato." }, { status });
  }
}
