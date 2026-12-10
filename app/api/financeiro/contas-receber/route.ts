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

/** Soma meses a uma data AAAA-MM-DD mantendo o dia (dia 31 em mês curto vira o último dia). */
function maisMeses(iso: string, n: number) {
  const [a, m, d] = iso.split("-").map(Number);
  const ult = new Date(a, m - 1 + n + 1, 0).getDate();
  return new Date(a, m - 1 + n, Math.min(d, ult)).toLocaleDateString("en-CA");
}

/**
 * POST — título avulso, em até 3 parcelas mensais.
 * { codigocliente, descricao, competencia, vencimento (1ª parcela), valor (total), parcelas 1–3, codigocaixaplano, escritorio, simular }
 */
export async function POST(req: Request) {
  const email = await autorizadoCR();
  if (!email) return NextResponse.json({ error: "Sem acesso ao Financeiro." }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const valor = Math.round((Number(b.valor) || 0) * 100) / 100;
  if (!Number(b.codigocliente) || !String(b.descricao ?? "").trim() || !(valor > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(String(b.vencimento ?? "")))
    return NextResponse.json({ error: "Preencha cliente, descrição, vencimento e valor." }, { status: 400 });
  if (!RECEITAS.some((x) => x.codigo === Number(b.codigocaixaplano))) return NextResponse.json({ error: "Escolha a conta de receita." }, { status: 400 });
  const parcelas = Math.min(3, Math.max(1, Math.floor(Number(b.parcelas) || 1)));
  const base = Math.floor((valor / parcelas) * 100) / 100;
  const descricao = String(b.descricao).trim().slice(0, 190);
  const competencia = /^\d{4}-\d{2}$/.test(String(b.competencia ?? "")) ? String(b.competencia) : undefined;
  const lista = Array.from({ length: parcelas }, (_, i) => ({
    codigocliente: Number(b.codigocliente),
    descricao: parcelas > 1 ? `${descricao} (${i + 1}/${parcelas})` : descricao,
    competencia,
    vencimento: maisMeses(String(b.vencimento), i),
    // a última parcela absorve a diferença de centavos
    valor: i === parcelas - 1 ? Math.round((valor - base * (parcelas - 1)) * 100) / 100 : base,
    codigocaixaplano: Number(b.codigocaixaplano), escritorio: ([1, 2, 893].includes(Number(b.escritorio)) ? Number(b.escritorio) : 1),
  }));
  const simular = b.simular === true || !gravacaoCRLiberada();
  const lote = `${Number(b.codigocliente)}-${valor}-${b.vencimento}-${parcelas}-${simular ? Date.now() : Math.floor(Date.now() / 60000)}`;
  // Antes de gravar, simula todas: se uma falhar, nenhuma é criada.
  for (const corpo of lista) {
    const s = await questor("POST", "/financeiro/contas-receber", { query: { dry_run: true }, corpo, usuario: email, idempotencia: `nucleo-cr-novo-sim-${lote}-${corpo.vencimento}-${Date.now()}` });
    if (s.status >= 300) return NextResponse.json({ error: `${corpo.descricao}: ${erroQuestor(s.json)}` }, { status: 400 });
  }
  const criados: { vencimento: string; valor: number; resposta: unknown }[] = [];
  for (const corpo of lista) {
    if (simular) { criados.push({ vencimento: corpo.vencimento, valor: corpo.valor, resposta: null }); continue; }
    const r = await questor("POST", "/financeiro/contas-receber", { query: { dry_run: false }, corpo, usuario: email, idempotencia: `nucleo-cr-novo-${lote}-${corpo.vencimento}` });
    if (r.status >= 300) return NextResponse.json({ error: `Parcela ${corpo.descricao} não foi criada: ${erroQuestor(r.json)}. ${criados.length ? `Já criadas: ${criados.length}.` : ""}`, criados }, { status: 400 });
    criados.push({ vencimento: corpo.vencimento, valor: corpo.valor, resposta: r.json });
  }
  const numeros = criados.map((c) => (c.resposta as { documento?: string; numero?: string | number; id?: string } | null)).map((x) => x?.documento ?? x?.numero ?? x?.id).filter(Boolean);
  return NextResponse.json({
    ok: true, simulado: simular,
    avisos: lista.map((c, i) => `${simular ? "Simulada" : "Criada"} ${c.descricao}: ${c.valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}, vence ${c.vencimento.split("-").reverse().join("/")}${numeros[i] ? ` · nº ${numeros[i]}` : ""}`),
  });
}
