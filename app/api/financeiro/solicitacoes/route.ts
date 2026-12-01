import { NextResponse } from "next/server";
import { db, quemSou, CATEGORIAS, montarItens, montarReembolso } from "@/lib/financeiro/solicitacoes";

export const dynamic = "force-dynamic";

/** GET: gestor vê todas; demais só as próprias. Traz nº de comentários e anexos. */
export async function GET() {
  const q = await quemSou();
  if (!q) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  let qy = db().from("fin_solicitacoes").select("*, fin_solic_comentarios(count), fin_solic_anexos(count)").order("criado_em", { ascending: false }).limit(1000);
  if (!q.gestor) qy = qy.eq("criado_por", q.email);
  const { data, error } = await qy;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const lista = (data ?? []).map((s) => {
    const { fin_solic_comentarios: c, fin_solic_anexos: a, ...r } = s as Record<string, unknown> & { fin_solic_comentarios?: { count: number }[]; fin_solic_anexos?: { count: number }[] };
    return { ...r, n_comentarios: c?.[0]?.count ?? 0, n_anexos: a?.[0]?.count ?? 0 };
  });
  return NextResponse.json({ solicitacoes: lista, gestor: q.gestor, eu: q.email });
}

/**
 * POST { categoria, itens: [{ item, quantidade, valor, link, descricao }] } — cria a solicitação.
 * `valor` é o valor unitário; o total é a soma de quantidade × valor. Anexos vão depois.
 */
export async function POST(req: Request) {
  const q = await quemSou();
  if (!q) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as { categoria?: string; itens?: unknown; reembolso?: unknown };
  const categoria = CATEGORIAS.some((c) => c.id === b.categoria) ? b.categoria! : "outros";
  const m = montarItens(b.itens);
  if ("erro" in m) return NextResponse.json({ error: m.erro }, { status: 400 });
  const rb = montarReembolso(categoria, b.reembolso);
  if ("erro" in rb) return NextResponse.json({ error: rb.erro }, { status: 400 });
  const { data, error } = await db().from("fin_solicitacoes").insert({ criado_por: q.email, criado_por_nome: q.nome, categoria, ...m.campos, reembolso: rb.dados }).select("id").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, id: data.id });
}
