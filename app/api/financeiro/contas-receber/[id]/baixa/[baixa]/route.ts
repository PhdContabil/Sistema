import { NextResponse } from "next/server";
import { autorizadoCR, gravacaoCRLiberada, ID_DOC } from "@/lib/financeiro/contas-receber";
import { questor, erroQuestor } from "@/lib/financeiro/questor-pagar";

export const dynamic = "force-dynamic";

/** DELETE ?escritorio=&simular=1 — estorna uma baixa (seq). */
export async function DELETE(req: Request, { params }: { params: { id: string; baixa: string } }) {
  const email = await autorizadoCR();
  if (!email) return NextResponse.json({ error: "Sem acesso ao Financeiro." }, { status: 403 });
  if (!ID_DOC.test(params.id) || !/^\d{1,4}$/.test(params.baixa)) return NextResponse.json({ error: "Baixa inválida." }, { status: 400 });
  const p = new URL(req.url).searchParams;
  const simular = p.get("simular") === "1" || !gravacaoCRLiberada();
  const r = await questor("DELETE", `/financeiro/contas-receber/${encodeURIComponent(params.id)}/baixa/${params.baixa}`, { query: { escritorio: p.get("escritorio") === "2" ? 2 : 1, dry_run: simular }, usuario: email, idempotencia: `nucleo-cr-est-${params.id}-${params.baixa}-${Date.now()}` });
  if (r.status >= 300) return NextResponse.json({ error: erroQuestor(r.json) }, { status: r.status === 409 || r.status === 422 ? r.status : 400 });
  return NextResponse.json({ ...(r.json as object), simulado: simular });
}
