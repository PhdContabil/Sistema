import { NextResponse } from "next/server";
import { autorizado } from "@/lib/financeiro/contas-pagar";
import { questor, erroQuestor, ID_TITULO } from "@/lib/financeiro/questor-pagar";

/**
 * POST — baixa no Questor. { tipo: "pagamento"|"perda", data, valor, juros, multa, desconto, codigopessoaconta, codigocontabanc, simular? }
 * Pagamento: sai pela conta bancária escolhida. Perda (pago errado): contrapartida na 25011, sem banco.
 */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  const email = await autorizado();
  if (!email) return NextResponse.json({ error: "Sem acesso ao Financeiro." }, { status: 403 });
  if (!ID_TITULO.test(params.id)) return NextResponse.json({ error: "Título inválido." }, { status: 400 });
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const tipo = b.tipo === "perda" ? "perda" : "pagamento";
  const n = (k: string) => Math.round((Number(b[k]) || 0) * 100) / 100;
  const corpo: Record<string, unknown> = {
    tipo, data: /^\d{4}-\d{2}-\d{2}$/.test(String(b.data ?? "")) ? b.data : undefined,
    valor: n("valor") > 0 ? n("valor") : undefined,
  };
  if (tipo === "pagamento") {
    if (!Number(b.codigopessoaconta) || !Number(b.codigocontabanc)) return NextResponse.json({ error: "Escolha a conta bancária de saída." }, { status: 400 });
    Object.assign(corpo, { juros: n("juros"), multa: n("multa"), desconto: n("desconto"), codigopessoaconta: Number(b.codigopessoaconta), codigocontabanc: Number(b.codigocontabanc) });
  }
  const simular = b.simular === true;
  const idem = `nucleo-cp-bx-${params.id}-${tipo}-${corpo.valor ?? "total"}-${corpo.data ?? ""}-${Date.now() - (Date.now() % 60000)}`;
  const r = await questor("POST", `/financeiro/contas-pagar/${params.id}/baixa`, { query: { dry_run: simular }, corpo, usuario: email, idempotencia: simular ? `${idem}-sim-${Date.now()}` : idem });
  if (r.status >= 300) return NextResponse.json({ error: erroQuestor(r.json) }, { status: 400 });
  return NextResponse.json(r.json);
}
