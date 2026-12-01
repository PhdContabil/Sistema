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

const numero = (v: unknown): number | null => {
  const t = String(v ?? "").trim();
  if (!t) return null;
  const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : NaN;
};

/**
 * POST { categoria, itens: [{ item, quantidade, valor, link, descricao }] } — cria a solicitação.
 * `valor` é o valor unitário; o total da solicitação é soma de quantidade × valor. Anexos vão depois.
 */
export async function POST(req: Request) {
  const q = await quemSou();
  if (!q) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as { categoria?: string; itens?: Record<string, unknown>[] };
  const categoria = CATEGORIAS.some((c) => c.id === b.categoria) ? b.categoria! : "outros";
  const brutos = (Array.isArray(b.itens) ? b.itens : []).filter((x) => String(x?.item ?? "").trim() || String(x?.valor ?? "").trim() || String(x?.link ?? "").trim());
  if (!brutos.length) return NextResponse.json({ error: "Informe pelo menos um item." }, { status: 400 });
  if (brutos.length > 50) return NextResponse.json({ error: "No máximo 50 itens por solicitação." }, { status: 400 });
  const itens = [];
  for (const [i, x] of brutos.entries()) {
    const nome = String(x.item ?? "").trim();
    if (!nome) return NextResponse.json({ error: `Item ${i + 1}: informe o nome.` }, { status: 400 });
    const qtd = numero(x.quantidade);
    if (qtd !== null && (Number.isNaN(qtd) || qtd <= 0)) return NextResponse.json({ error: `Item ${i + 1}: quantidade inválida.` }, { status: 400 });
    const valor = numero(x.valor);
    if (Number.isNaN(valor)) return NextResponse.json({ error: `Item ${i + 1}: valor inválido.` }, { status: 400 });
    const link = String(x.link ?? "").trim();
    if (link && !/^https?:\/\//i.test(link)) return NextResponse.json({ error: `Item ${i + 1}: o link precisa começar com http:// ou https://.` }, { status: 400 });
    itens.push({ item: nome.slice(0, 200), quantidade: qtd ?? 1, valor, link: link.slice(0, 1000) || null, descricao: String(x.descricao ?? "").trim().slice(0, 5000) || null });
  }
  const temValor = itens.some((x) => x.valor !== null);
  const total = Math.round(itens.reduce((a, x) => a + (x.valor ?? 0) * x.quantidade, 0) * 100) / 100;
  const { data, error } = await db().from("fin_solicitacoes").insert({
    criado_por: q.email, criado_por_nome: q.nome, categoria, itens,
    item: (itens.length > 1 ? `${itens[0].item} + ${itens.length - 1} ${itens.length === 2 ? "item" : "itens"}` : itens[0].item).slice(0, 250),
    descricao: itens.length === 1 ? itens[0].descricao : null, link: itens.length === 1 ? itens[0].link : null,
    valor: temValor ? total : null,
  }).select("id").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, id: data.id });
}
