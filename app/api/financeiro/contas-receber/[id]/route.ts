import { NextResponse } from "next/server";
import { autorizadoCR, gravacaoCRLiberada, ID_DOC } from "@/lib/financeiro/contas-receber";
import { questor, erroQuestor } from "@/lib/financeiro/questor-pagar";

export const dynamic = "force-dynamic";
const esc = (req: Request) => (new URL(req.url).searchParams.get("escritorio") === "2" ? 2 : 1);

/** PATCH — prorroga vencimento / ajusta valor (título sem baixa). { vencimento?, valor?, motivo, simular } */
export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const email = await autorizadoCR();
  if (!email) return NextResponse.json({ error: "Sem acesso ao Financeiro." }, { status: 403 });
  if (!ID_DOC.test(params.id)) return NextResponse.json({ error: "Título inválido." }, { status: 400 });
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const motivo = String(b.motivo ?? "").trim();
  if (!motivo) return NextResponse.json({ error: "Informe o motivo." }, { status: 400 });
  const corpo: Record<string, unknown> = { motivo: motivo.slice(0, 300) };
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(b.vencimento ?? ""))) corpo.vencimento = b.vencimento;
  if (Number(b.valor) > 0) corpo.valor = Math.round(Number(b.valor) * 100) / 100;
  const simular = b.simular === true || !gravacaoCRLiberada();
  const r = await questor("PATCH", `/financeiro/contas-receber/${encodeURIComponent(params.id)}`, { query: { escritorio: esc(req), dry_run: simular }, corpo, usuario: email, idempotencia: `nucleo-cr-alt-${params.id}-${JSON.stringify(corpo).length}-${Date.now()}` });
  if (r.status >= 300) return NextResponse.json({ error: erroQuestor(r.json) }, { status: 400 });
  return NextResponse.json({ ...(r.json as object), simulado: simular });
}

/** DELETE ?simular=1 — exclui título sem baixa (avulso) ou, se for de nota REC, a nota com título, boleto e serviços variáveis. */
export async function DELETE(req: Request, { params }: { params: { id: string } }) {
  const email = await autorizadoCR();
  if (!email) return NextResponse.json({ error: "Sem acesso ao Financeiro." }, { status: 403 });
  if (!ID_DOC.test(params.id)) return NextResponse.json({ error: "Título inválido." }, { status: 400 });
  const simular = new URL(req.url).searchParams.get("simular") === "1" || !gravacaoCRLiberada();
  // Título de nota REC (Nova cobrança): exclui a nota com título/boleto e apaga os serviços variáveis dela,
  // para não voltarem como pendentes e entrarem no próximo faturamento.
  const daNota = /^REC\d+$/i.test(params.id);
  const r = daNota
    ? await questor("DELETE", `/financeiro/notas/${encodeURIComponent(params.id)}`, { query: { escritorio: esc(req), dry_run: simular, excluir_variaveis: true }, usuario: email, idempotencia: `nucleo-nota-del-${params.id}-${Date.now()}` })
    : await questor("DELETE", `/financeiro/contas-receber/${encodeURIComponent(params.id)}`, { query: { escritorio: esc(req), dry_run: simular }, usuario: email, idempotencia: `nucleo-cr-del-${params.id}-${Date.now()}` });
  if (r.status >= 300) return NextResponse.json({ error: erroQuestor(r.json) }, { status: 400 });
  return NextResponse.json({ ...(r.json as object), simulado: simular });
}
