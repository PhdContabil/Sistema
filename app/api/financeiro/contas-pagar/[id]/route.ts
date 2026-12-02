import { NextResponse } from "next/server";
import { db, autorizado, BUCKET } from "@/lib/financeiro/contas-pagar";

export const dynamic = "force-dynamic";

/** PATCH: { status: a_pagar|paga|cancelada, pago_em? } e/ou { fornecedor, descricao, categoria, valor, vencimento, obs } */
export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const email = await autorizado();
  if (!email) return NextResponse.json({ error: "Sem acesso ao Financeiro." }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as Record<string, string | number | null | undefined>;
  const upd: Record<string, unknown> = { atualizado_em: new Date().toISOString() };
  if (b.status !== undefined) {
    if (!["a_pagar", "paga", "cancelada"].includes(String(b.status))) return NextResponse.json({ error: "Situação inválida." }, { status: 400 });
    upd.status = b.status;
    upd.pago_em = b.status === "paga" ? (String(b.pago_em ?? "") || new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10)) : null;
    upd.pago_por = b.status === "paga" ? email : null;
  }
  for (const k of ["fornecedor", "descricao", "categoria", "obs"] as const) if (b[k] !== undefined) upd[k] = String(b[k] ?? "").trim().slice(0, 2000) || null;
  if (b.fornecedor !== undefined && !upd.fornecedor) return NextResponse.json({ error: "Informe o fornecedor." }, { status: 400 });
  if (b.valor !== undefined) {
    const t = String(b.valor ?? "").trim();
    const v = t ? Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t) : null;
    if (v !== null && !(v >= 0)) return NextResponse.json({ error: "Valor inválido." }, { status: 400 });
    upd.valor = v === null ? null : Math.round(v * 100) / 100;
  }
  if (b.vencimento !== undefined) {
    const v = String(b.vencimento ?? "").trim();
    if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) return NextResponse.json({ error: "Vencimento inválido." }, { status: 400 });
    upd.vencimento = v || null;
  }
  const { error } = await db().from("fin_contas_pagar").update(upd).eq("id", Number(params.id));
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  if (!(await autorizado())) return NextResponse.json({ error: "Sem acesso ao Financeiro." }, { status: 403 });
  const { data } = await db().from("fin_contas_pagar").select("anexo").eq("id", Number(params.id)).maybeSingle();
  if (data?.anexo) await db().storage.from(BUCKET).remove([data.anexo]);
  const { error } = await db().from("fin_contas_pagar").delete().eq("id", Number(params.id));
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
