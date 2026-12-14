import { NextResponse } from "next/server";
import { db, quemSou } from "@/lib/financeiro/solicitacoes";

/** PUT — guarda os dados do recibo (colaborador, CPF, empresa pagadora...). Só Financeiro. */
export async function PUT(req: Request, { params }: { params: { id: string } }) {
  const q = await quemSou();
  if (!q) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (!q.gestor) return NextResponse.json({ error: "Só o Financeiro gera recibo." }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const t = (k: string, max = 200) => String(b[k] ?? "").trim().slice(0, max);
  const pagadora = Number(b.pagadora);
  if (pagadora !== 725 && pagadora !== 893) return NextResponse.json({ error: "Escolha a empresa pagadora." }, { status: 400 });
  const recibo = {
    colaborador: t("colaborador", 120), cpf: t("cpf", 30), pagadora,
    empresa_colaborador: [725, 893].includes(Number(b.empresa_colaborador)) ? Number(b.empresa_colaborador) : null,
    valor: Number(b.valor) || 0, data: t("data", 10), proveniente: t("proveniente", 300), pagamento: t("pagamento", 300),
    vias: Math.max(1, Math.min(4, Number(b.vias) || 1)), por: q.email, em: new Date().toISOString(),
  };
  if (!recibo.colaborador) return NextResponse.json({ error: "Informe o colaborador." }, { status: 400 });
  const { error } = await db().from("fin_solicitacoes").update({ recibo }).eq("id", Number(params.id));
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, recibo });
}
