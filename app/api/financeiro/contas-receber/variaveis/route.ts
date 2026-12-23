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

type Lanc = { competencia: string; vencimento: string; parcela: number; valor: number; id?: string };

/**
 * POST — lança serviço variável (até 3 parcelas, uma por mês) e, com faturar=true, fatura cada competência
 * (gera a nota REC, o título e o boleto). { codigocliente, codigoservicoescrit, competencia, valorTotal (dividido nas parcelas),
 * parcelas, vencimento (1ª), descricao, escritorio, faturar, simular }
 * Simular: só o lançamento é simulado (o faturamento depende do lançamento gravado).
 */
export async function POST(req: Request) {
  const email = await autorizadoCR();
  if (!email) return NextResponse.json({ error: "Sem acesso ao Financeiro." }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const parcelas = Math.min(3, Math.max(1, Math.floor(Number(b.parcelas) || 1)));
  // A tela manda o VALOR TOTAL; o Núcleo divide. Centavos que sobram vão na 1ª parcela (ex.: 799,00 em 3x = 266,34 + 266,33 + 266,33).
  const totalCent = Math.round((Number(b.valorTotal ?? (Number(b.valor) || 0) * parcelas) || 0) * 100);
  const baseCent = Math.floor(totalCent / parcelas), restoCent = totalCent - baseCent * parcelas;
  const escritorio = ([1, 2, 893].includes(Number(b.escritorio)) ? Number(b.escritorio) : 1);
  if (!Number(b.codigocliente) || !Number(b.codigoservicoescrit) || !(baseCent > 0) || !/^\d{4}-\d{2}$/.test(String(b.competencia ?? "")) || !/^\d{4}-\d{2}-\d{2}$/.test(String(b.vencimento ?? "")))
    return NextResponse.json({ error: "Preencha cliente, serviço, competência, valor e 1º vencimento." }, { status: 400 });
  const base = {
    codigocliente: Number(b.codigocliente), codigoservicoescrit: Number(b.codigoservicoescrit),
    descricao: String(b.descricao ?? "").trim().slice(0, 180) || undefined, escritorio,
  };
  // Uma parcela por lançamento, TODAS com a mesma competência (a do serviço, ex.: 12/2026) e vencimentos mês a mês.
  // (O parcelamento da API avançava a competência em cada parcela: 12/2026, 01/2027, 02/2027 -- o Financeiro pediu todas iguais.)
  // Centavos que sobram vão na 1ª parcela.
  // O número da parcela vai na descrição ("… – 01/03"): a API recusa (409) lançamentos do mesmo serviço, competência,
  // valor e descrição iguais, e o vencimento não entra nessa comparação.
  const pp = (n: number) => String(n).padStart(2, "0");
  const grupos: { competencia: string; vencimento: string; valor: number; parcelas: number; descricao?: string }[] = Array.from({ length: parcelas }, (_, k) => ({
    competencia: String(b.competencia), vencimento: k ? somaMes(String(b.vencimento), k) : String(b.vencimento),
    valor: (baseCent + (k === 0 ? restoCent : 0)) / 100, parcelas: 1,
    ...(parcelas > 1 ? { descricao: `${(base.descricao ?? "Parcela").slice(0, 168)} – ${pp(k + 1)}/${pp(parcelas)}` } : {}),
  }));
  const corpo = { ...base, competencia: String(b.competencia) };
  const simular = b.simular === true || !gravacaoCRLiberada();
  const lote = `${base.codigocliente}-${base.codigoservicoescrit}-${b.competencia}-${totalCent}-${parcelas}`;
  // Sempre simula antes; se algum lançamento não passar, nada é gravado.
  let lancs: Lanc[] = [];
  for (const [k, g] of grupos.entries()) {
    const sim = await questor("POST", "/financeiro/servicos-variaveis", { query: { dry_run: true }, corpo: { ...base, ...g }, usuario: email, idempotencia: `nucleo-sv-sim-${lote}-${k}-${Date.now()}` });
    if (sim.status >= 300) return NextResponse.json({ error: erroQuestor(sim.json) }, { status: sim.status === 409 ? 409 : 400 });
    lancs = lancs.concat((sim.json as { lancamentos?: Lanc[] }).lancamentos ?? []);
  }
  lancs = lancs.map((l, n) => ({ ...l, parcela: n + 1 }));
  if (simular) return NextResponse.json({ ok: true, simulado: true, lancamentos: lancs, avisos: [`Total ${(totalCent / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} em ${parcelas}x:`].concat(lancs.map((l) => `Parcela ${l.parcela}: ${l.valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} · competência ${l.competencia.split("-").reverse().join("/")} · vence ${l.vencimento.split("-").reverse().join("/")}`)).concat(b.faturar ? [`Ao lançar de verdade, cada parcela será faturada (nota ${b.especie === "NF" ? "NF" : "REC"} + título + boleto).`] : []) });

  let gravados: Lanc[] = [];
  for (const [k, g] of grupos.entries()) {
    const r = await questor("POST", "/financeiro/servicos-variaveis", { query: { dry_run: false }, corpo: { ...base, ...g }, usuario: email, idempotencia: `nucleo-sv-${lote}-${k}-${Math.floor(Date.now() / 60000)}` });
    if (r.status >= 300) return NextResponse.json({ error: erroQuestor(r.json) + (k > 0 ? ` (as ${k} primeira(s) parcela(s) já foram lançadas; confira em Variáveis pendentes)` : "") }, { status: 400 });
    gravados = gravados.concat((r.json as { lancamentos?: Lanc[] }).lancamentos ?? []);
  }
  if (!gravados.length) gravados = lancs;
  const avisos = [`Lançado${parcelas > 1 ? `s ${parcelas} serviços variáveis` : " o serviço variável"} no Questor.`];
  const faturados: { competencia: string; documento?: string; ok: boolean; erro?: string }[] = [];
  // Parcelamento: todas as notas/boletos com a mesma emissão da 1ª parcela (dia 1 da competência; hoje se a competência for futura),
  // para ficar claro que é um parcelamento.
  const hojeSP = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const emissao1 = `${corpo.competencia}-01`;
  const emissaoUnica = b.mesmaEmissao !== false && parcelas > 1 ? (emissao1 > hojeSP ? hojeSP : emissao1) : undefined;
  const especie = b.especie === "NF" ? "NF" : "REC";
  // NF sai com a emissão de hoje (vai para a prefeitura como NFS-e); o padrão da API (1º dia da competência) só vale para REC.
  const dataEmissao = especie === "NF" ? hojeSP : emissaoUnica;
  if (b.faturar) {
    for (const l of gravados) {
      // Fatura só o que acabou de ser lançado (ids da API), nunca outros pendentes da mesma competência (caso cliente 516, 15/12/2026).
      const ids = gravados.filter((g) => g.competencia === l.competencia && g.vencimento === l.vencimento && g.id).map((g) => g.id!);
      const f = await questor("POST", "/financeiro/faturamento", { query: { dry_run: false }, corpo: { codigocliente: corpo.codigocliente, competencia: l.competencia, vencimento: l.vencimento, escritorio, ...(ids.length ? { variaveis: ids } : {}), ...(dataEmissao ? { data_emissao: dataEmissao } : {}), especie }, usuario: email, idempotencia: `nucleo-fat-${corpo.codigocliente}-${l.competencia}-${l.vencimento}-${Math.floor(Date.now() / 60000)}` });
      const j = f.json as Record<string, unknown> | null;
      const doc = (j?.documento ?? (j?.titulo as { documento?: string } | undefined)?.documento ?? (j?.nota as { documento?: string } | undefined)?.documento) as string | undefined;
      if (f.status >= 300) { faturados.push({ competencia: l.competencia, ok: false, erro: erroQuestor(j) }); avisos.push(`Competência ${l.competencia.split("-").reverse().join("/")}: NÃO faturada (${erroQuestor(j)}). Fature depois em "Variáveis pendentes".`); }
      else { for (const x of ((j?.avisos as unknown[] | undefined) ?? [])) if (typeof x === "string" && !/dry_run/i.test(x)) avisos.push(x);
        faturados.push({ competencia: l.competencia, ok: true, documento: doc }); avisos.push(`Parcela ${gravados.indexOf(l) + 1} (competência ${l.competencia.split("-").reverse().join("/")}): faturada${doc ? ` · ${doc}` : ""} · vence ${l.vencimento.split("-").reverse().join("/")}`); }
    }
  }
  return NextResponse.json({ ok: true, simulado: false, faturados, avisos });
}

/** Soma meses a uma data AAAA-MM-DD mantendo o dia (limitado ao último dia do mês). */
function somaMes(iso: string, n: number): string {
  const [a, m, d] = iso.split("-").map(Number);
  const ult = new Date(a, m - 1 + n + 1, 0).getDate();
  const x = new Date(a, m - 1 + n, Math.min(d, ult));
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
}
