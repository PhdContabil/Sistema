import { NextResponse } from "next/server";
import { autorizadoCR, gravacaoCRLiberada, ID_DOC } from "@/lib/financeiro/contas-receber";
import { questor, erroQuestor } from "@/lib/financeiro/questor-pagar";

export const dynamic = "force-dynamic";

/**
 * POST ?escritorio= — baixa no Questor.
 * { tipo: "recebimento"|"perda", data, valor, juros, multa, desconto, tarifa, codigopessoaconta, codigocontabanc, simular }
 */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  const email = await autorizadoCR();
  if (!email) return NextResponse.json({ error: "Sem acesso ao Financeiro." }, { status: 403 });
  if (!ID_DOC.test(params.id)) return NextResponse.json({ error: "Título inválido." }, { status: 400 });
  const escritorio = new URL(req.url).searchParams.get("escritorio") === "2" ? 2 : 1;
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const tipo = b.tipo === "perda" ? "perda" : "recebimento";
  const n = (k: string) => Math.round((Number(b[k]) || 0) * 100) / 100;
  const corpo: Record<string, unknown> = {
    tipo, data: /^\d{4}-\d{2}-\d{2}$/.test(String(b.data ?? "")) ? b.data : undefined,
    valor: n("valor") > 0 ? n("valor") : undefined,
  };
  if (tipo === "recebimento") {
    if (!Number(b.codigopessoaconta) || !Number(b.codigocontabanc)) return NextResponse.json({ error: "Escolha a conta bancária em que o dinheiro entrou." }, { status: 400 });
    Object.assign(corpo, { juros: n("juros"), multa: n("multa"), desconto: n("desconto"), tarifa: n("tarifa"), codigopessoaconta: Number(b.codigopessoaconta), codigocontabanc: Number(b.codigocontabanc) });
  }
  const simular = b.simular === true || !gravacaoCRLiberada();
  const idem = `nucleo-cr-bx-${escritorio}-${params.id}-${tipo}-${corpo.valor ?? "total"}-${corpo.data ?? ""}-${Math.floor(Date.now() / 60000)}`;
  const r = await questor("POST", `/financeiro/contas-receber/${encodeURIComponent(params.id)}/baixa`, { query: { escritorio, dry_run: simular }, corpo, usuario: email, idempotencia: simular ? `${idem}-sim-${Date.now()}` : idem });
  if (r.status >= 300) return NextResponse.json({ error: erroQuestor(r.json) }, { status: 400 });
  return NextResponse.json({ ...(r.json as object), simulado: simular });
}
