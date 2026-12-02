import { NextResponse } from "next/server";
import { autorizado } from "@/lib/financeiro/contas-pagar";
import { questor, erroQuestor, ID_TITULO } from "@/lib/financeiro/questor-pagar";

/** DELETE — exclui o título no Questor (só sem baixa; lançamento errado). */
export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const email = await autorizado();
  if (!email) return NextResponse.json({ error: "Sem acesso ao Financeiro." }, { status: 403 });
  if (!ID_TITULO.test(params.id)) return NextResponse.json({ error: "Título inválido." }, { status: 400 });
  const r = await questor("DELETE", `/financeiro/contas-pagar/${params.id}`, { query: { dry_run: false }, usuario: email, idempotencia: `nucleo-cp-del-${params.id}` });
  if (r.status >= 300) return NextResponse.json({ error: erroQuestor(r.json) }, { status: 400 });
  return NextResponse.json(r.json);
}
