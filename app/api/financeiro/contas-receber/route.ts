import { NextResponse } from "next/server";
import { autorizadoCR, gravacaoCRLiberada, RECEITAS } from "@/lib/financeiro/contas-receber";
import { questor, erroQuestor } from "@/lib/financeiro/questor-pagar";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** GET — lista títulos a receber (repassa os filtros da API; juros/multa calculados hoje). */
export async function GET(req: Request) {
  if (!(await autorizadoCR())) return NextResponse.json({ error: "Sem acesso ao Financeiro." }, { status: 403 });
  const p = new URL(req.url).searchParams;
  const q: Record<string, string> = { calcular_juros: "true", limite: p.get("limite") || "100", pagina: p.get("pagina") || "1" };
  for (const k of ["situacao", "vencimento_inicial", "vencimento_final", "recebimento_inicial", "recebimento_final", "codigocliente", "cnpj", "nome", "documento", "escritorio", "conta_caixa"]) {
    const v = p.get(k); if (v) q[k] = k === "nome" ? v.normalize("NFD").replace(/[̀-ͯ]/g, "") : v;
  }
  const r = await questor("GET", "/financeiro/contas-receber", { query: q });
  if (r.status >= 300) return NextResponse.json({ error: erroQuestor(r.json) }, { status: 502 });
  return NextResponse.json({ ...(r.json as object), gravacaoLiberada: gravacaoCRLiberada(), receitas: RECEITAS });
}

/** POST — título avulso. { codigocliente, descricao, competencia, vencimento, valor, codigocaixaplano, escritorio, simular } */
export async function POST(req: Request) {
  const email = await autorizadoCR();
  if (!email) return NextResponse.json({ error: "Sem acesso ao Financeiro." }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const valor = Math.round((Number(b.valor) || 0) * 100) / 100;
  if (!Number(b.codigocliente) || !String(b.descricao ?? "").trim() || !(valor > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(String(b.vencimento ?? "")))
    return NextResponse.json({ error: "Preencha cliente, descrição, vencimento e valor." }, { status: 400 });
  if (!RECEITAS.some((x) => x.codigo === Number(b.codigocaixaplano))) return NextResponse.json({ error: "Escolha a conta de receita." }, { status: 400 });
  const corpo = {
    codigocliente: Number(b.codigocliente), descricao: String(b.descricao).trim().slice(0, 200),
    competencia: /^\d{4}-\d{2}$/.test(String(b.competencia ?? "")) ? b.competencia : undefined,
    vencimento: b.vencimento, valor, codigocaixaplano: Number(b.codigocaixaplano), escritorio: Number(b.escritorio) === 2 ? 2 : 1,
  };
  const simular = b.simular === true || !gravacaoCRLiberada();
  const r = await questor("POST", "/financeiro/contas-receber", { query: { dry_run: simular }, corpo, usuario: email, idempotencia: `nucleo-cr-novo-${corpo.codigocliente}-${valor}-${corpo.vencimento}-${simular ? Date.now() : Math.floor(Date.now() / 60000)}` });
  if (r.status >= 300) return NextResponse.json({ error: erroQuestor(r.json) }, { status: 400 });
  return NextResponse.json({ ...(r.json as object), simulado: simular });
}
