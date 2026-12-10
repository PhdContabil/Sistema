import { NextResponse } from "next/server";
import { autorizadoCR, gravacaoCRLiberada } from "@/lib/financeiro/contas-receber";
import { questor, erroQuestor } from "@/lib/financeiro/questor-pagar";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** GET ?codigocliente=&situacao=pendente|faturado|todos&escritorio= — serviços variáveis do cliente. */
export async function GET(req: Request) {
  if (!(await autorizadoCR())) return NextResponse.json({ error: "Sem acesso ao Financeiro." }, { status: 403 });
  const p = new URL(req.url).searchParams;
  const cli = Number(p.get("codigocliente"));
  if (!cli) return NextResponse.json({ itens: [] });
  const r = await questor("GET", "/financeiro/servicos-variaveis", { query: { codigocliente: cli, situacao: p.get("situacao") || "pendente", escritorio: p.get("escritorio") || 1 } });
  if (r.status >= 300) return NextResponse.json({ error: erroQuestor(r.json) }, { status: 502 });
  return NextResponse.json(r.json);
}

type Lanc = { competencia: string; vencimento: string; parcela: number; valor: number };

/**
 * POST — lança serviço variável (até 3 parcelas, uma por mês) e, com faturar=true, fatura cada competência
 * (gera a nota REC, o título e o boleto). { codigocliente, codigoservicoescrit, competencia, valor (de cada parcela),
 * parcelas, vencimento (1ª), descricao, escritorio, faturar, simular }
 * Simular: só o lançamento é simulado (o faturamento depende do lançamento gravado).
 */
export async function POST(req: Request) {
  const email = await autorizadoCR();
  if (!email) return NextResponse.json({ error: "Sem acesso ao Financeiro." }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const valor = Math.round((Number(b.valor) || 0) * 100) / 100;
  const parcelas = Math.min(3, Math.max(1, Math.floor(Number(b.parcelas) || 1)));
  const escritorio = ([1, 2, 893].includes(Number(b.escritorio)) ? Number(b.escritorio) : 1);
  if (!Number(b.codigocliente) || !Number(b.codigoservicoescrit) || !(valor > 0) || !/^\d{4}-\d{2}$/.test(String(b.competencia ?? "")) || !/^\d{4}-\d{2}-\d{2}$/.test(String(b.vencimento ?? "")))
    return NextResponse.json({ error: "Preencha cliente, serviço, competência, valor e 1º vencimento." }, { status: 400 });
  const corpo = {
    codigocliente: Number(b.codigocliente), codigoservicoescrit: Number(b.codigoservicoescrit), competencia: b.competencia,
    valor, parcelas, vencimento: b.vencimento, descricao: String(b.descricao ?? "").trim().slice(0, 180) || undefined, escritorio,
  };
  const simular = b.simular === true || !gravacaoCRLiberada();
  const lote = `${corpo.codigocliente}-${corpo.codigoservicoescrit}-${corpo.competencia}-${valor}-${parcelas}`;
  // Sempre simula antes; se o lançamento não passar, nada é gravado.
  const sim = await questor("POST", "/financeiro/servicos-variaveis", { query: { dry_run: true }, corpo, usuario: email, idempotencia: `nucleo-sv-sim-${lote}-${Date.now()}` });
  if (sim.status >= 300) return NextResponse.json({ error: erroQuestor(sim.json) }, { status: sim.status === 409 ? 409 : 400 });
  const lancs = ((sim.json as { lancamentos?: Lanc[] }).lancamentos ?? []);
  if (simular) return NextResponse.json({ ok: true, simulado: true, lancamentos: lancs, avisos: lancs.map((l) => `Parcela ${l.parcela}: ${l.valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} · competência ${l.competencia.split("-").reverse().join("/")} · vence ${l.vencimento.split("-").reverse().join("/")}`).concat(b.faturar ? ["Ao lançar de verdade, cada competência será faturada (nota REC + título + boleto)."] : []) });

  const r = await questor("POST", "/financeiro/servicos-variaveis", { query: { dry_run: false }, corpo, usuario: email, idempotencia: `nucleo-sv-${lote}-${Math.floor(Date.now() / 60000)}` });
  if (r.status >= 300) return NextResponse.json({ error: erroQuestor(r.json) }, { status: 400 });
  const gravados = ((r.json as { lancamentos?: Lanc[] }).lancamentos ?? lancs);
  const avisos = [`Lançado${parcelas > 1 ? `s ${parcelas} serviços variáveis` : " o serviço variável"} no Questor.`];
  const faturados: { competencia: string; documento?: string; ok: boolean; erro?: string }[] = [];
  // Parcelamento: todas as notas/boletos com a mesma emissão da 1ª parcela (dia 1 da competência; hoje se a competência for futura),
  // para ficar claro que é um parcelamento.
  const hojeSP = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const emissao1 = `${corpo.competencia}-01`;
  const emissaoUnica = b.mesmaEmissao !== false && parcelas > 1 ? (emissao1 > hojeSP ? hojeSP : emissao1) : undefined;
  if (b.faturar) {
    for (const l of gravados) {
      const f = await questor("POST", "/financeiro/faturamento", { query: { dry_run: false }, corpo: { codigocliente: corpo.codigocliente, competencia: l.competencia, vencimento: l.vencimento, escritorio, ...(emissaoUnica ? { data_emissao: emissaoUnica } : {}) }, usuario: email, idempotencia: `nucleo-fat-${corpo.codigocliente}-${l.competencia}-${Math.floor(Date.now() / 60000)}` });
      const j = f.json as Record<string, unknown> | null;
      const doc = (j?.documento ?? (j?.titulo as { documento?: string } | undefined)?.documento ?? (j?.nota as { documento?: string } | undefined)?.documento) as string | undefined;
      if (f.status >= 300) { faturados.push({ competencia: l.competencia, ok: false, erro: erroQuestor(j) }); avisos.push(`Competência ${l.competencia.split("-").reverse().join("/")}: NÃO faturada (${erroQuestor(j)}). Fature depois em "Variáveis pendentes".`); }
      else { faturados.push({ competencia: l.competencia, ok: true, documento: doc }); avisos.push(`Competência ${l.competencia.split("-").reverse().join("/")}: faturada${doc ? ` · ${doc}` : ""} · vence ${l.vencimento.split("-").reverse().join("/")}`); }
    }
  }
  return NextResponse.json({ ok: true, simulado: false, faturados, avisos });
}
