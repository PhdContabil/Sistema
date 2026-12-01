import { NextResponse } from "next/server";
import { db, quemSou, CATEGORIAS } from "@/lib/financeiro/solicitacoes";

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

/** POST { categoria, item, descricao, valor, link } — cria a solicitação (anexos vão depois, em /[id]/anexos). */
export async function POST(req: Request) {
  const q = await quemSou();
  if (!q) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as { categoria?: string; item?: string; descricao?: string; valor?: number | string; link?: string };
  const item = String(b.item ?? "").trim();
  if (!item) return NextResponse.json({ error: "Informe o nome do item." }, { status: 400 });
  const categoria = CATEGORIAS.some((c) => c.id === b.categoria) ? b.categoria! : "outros";
  const valorTxt = String(b.valor ?? "").trim();
  const valor = valorTxt ? Number(valorTxt.includes(",") ? valorTxt.replace(/\./g, "").replace(",", ".") : valorTxt) : null;
  if (valor !== null && !(valor >= 0)) return NextResponse.json({ error: "Valor inválido." }, { status: 400 });
  const link = String(b.link ?? "").trim();
  if (link && !/^https?:\/\//i.test(link)) return NextResponse.json({ error: "O link precisa começar com http:// ou https://." }, { status: 400 });
  const { data, error } = await db().from("fin_solicitacoes").insert({
    criado_por: q.email, criado_por_nome: q.nome, categoria, item: item.slice(0, 200),
    descricao: String(b.descricao ?? "").trim().slice(0, 5000) || null, valor: valor === null ? null : Math.round(valor * 100) / 100,
    link: link.slice(0, 1000) || null,
  }).select("id").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, id: data.id });
}
