import { NextResponse } from "next/server";
import { autorizado } from "@/lib/financeiro/contas-pagar";
import { questor, erroQuestor } from "@/lib/financeiro/questor-pagar";
import { lerBoleto } from "@/lib/financeiro/boleto";

export const dynamic = "force-dynamic";

/** GET ?situacao=abertos|vencidos|pagos|todos&data_inicial&data_final&codigopessoafin&conta&pagina — títulos do Questor. */
export async function GET(req: Request) {
  if (!(await autorizado())) return NextResponse.json({ error: "Sem acesso ao Financeiro." }, { status: 403 });
  const p = new URL(req.url).searchParams;
  const situacao = ["abertos", "vencidos", "pagos", "todos"].includes(p.get("situacao") ?? "") ? p.get("situacao")! : "abertos";
  const r = await questor("GET", "/financeiro/contas-pagar", { query: {
    escritorio: 1, situacao, data_inicial: p.get("data_inicial"), data_final: p.get("data_final"),
    codigopessoafin: p.get("codigopessoafin"), conta: p.get("conta"), limite: 200, pagina: Number(p.get("pagina")) || 1,
  } });
  if (r.status >= 300) return NextResponse.json({ error: erroQuestor(r.json) }, { status: 502 });
  return NextResponse.json(r.json);
}

/** POST — lança o título no Questor { codigopessoafin, codigoconta, vencimento, valor, historico, documento?, emissao?, linha? }. */
export async function POST(req: Request) {
  const email = await autorizado();
  if (!email) return NextResponse.json({ error: "Sem acesso ao Financeiro." }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const valor = Math.round(Number(b.valor) * 100) / 100;
  if (!Number(b.codigopessoafin)) return NextResponse.json({ error: "Escolha o fornecedor." }, { status: 400 });
  if (!Number(b.codigoconta)) return NextResponse.json({ error: "Escolha a conta de despesa." }, { status: 400 });
  if (!(valor > 0)) return NextResponse.json({ error: "Informe o valor." }, { status: 400 });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.vencimento ?? ""))) return NextResponse.json({ error: "Informe o vencimento." }, { status: 400 });
  const historico = String(b.historico ?? "").trim().slice(0, 100);
  if (!historico) return NextResponse.json({ error: "Informe o histórico (descrição)." }, { status: 400 });
  let codigobarras: string | undefined;
  if (b.linha) {
    const lido = lerBoleto(String(b.linha));
    if (!lido || !lido.dvOk) return NextResponse.json({ error: "Código de barras inválido: confira os números." }, { status: 400 });
    codigobarras = lido.codigoBarras; // a API só aceita os 44 dígitos
  }
  const corpo = {
    escritorio: 1, codigopessoafin: Number(b.codigopessoafin), codigoconta: Number(b.codigoconta), vencimento: b.vencimento, valor, historico,
    documento: String(b.documento ?? "").trim().slice(0, 30) || undefined,
    emissao: /^\d{4}-\d{2}-\d{2}$/.test(String(b.emissao ?? "")) ? b.emissao : undefined, codigobarras,
  };
  const idem = `nucleo-cp-${corpo.codigopessoafin}-${corpo.codigoconta}-${corpo.vencimento}-${valor}-${(codigobarras ?? corpo.documento ?? historico).slice(0, 50)}`;
  const r = await questor("POST", "/financeiro/contas-pagar", { query: { dry_run: false }, corpo, usuario: email, idempotencia: idem });
  if (r.status >= 300) return NextResponse.json({ error: erroQuestor(r.json) }, { status: r.status === 409 ? 409 : 400 });
  return NextResponse.json(r.json);
}
