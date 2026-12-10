import { NextResponse } from "next/server";
import { autorizadoCR } from "@/lib/financeiro/contas-receber";
import { questor, erroQuestor } from "@/lib/financeiro/questor-pagar";

export const dynamic = "force-dynamic";
let cacheBanco: { em: number; json: unknown } | null = null;
let cacheServ: { em: number; json: unknown } | null = null;
let cacheServTodos: { em: number; json: unknown } | null = null;

/** GET ?tipo=banco | clientes&nome= — listas de apoio. */
export async function GET(req: Request) {
  if (!(await autorizadoCR())) return NextResponse.json({ error: "Sem acesso ao Financeiro." }, { status: 403 });
  const p = new URL(req.url).searchParams;
  if (p.get("tipo") === "banco") {
    if (cacheBanco && Date.now() - cacheBanco.em < 30 * 60_000) return NextResponse.json(cacheBanco.json);
    const r = await questor("GET", "/financeiro/plano-contas", { query: { tipo: "banco" } });
    if (r.status >= 300) return NextResponse.json({ error: erroQuestor(r.json) }, { status: 502 });
    cacheBanco = { em: Date.now(), json: r.json };
    return NextResponse.json(r.json);
  }
  if (p.get("tipo") === "clientes") {
    const termo = (p.get("nome") ?? "").trim();
    if (termo.length < 3) return NextResponse.json({ dados: [] });
    const dig = termo.replace(/\D/g, "");
    const q = /^\d+$/.test(termo) && termo.length <= 6 ? { codigo: termo } : dig.length >= 8 && dig.length === termo.replace(/[.\-/\s]/g, "").length ? { cpf_cnpj: dig } : { nome: termo.normalize("NFD").replace(/[̀-ͯ]/g, "") };
    const r = await questor("GET", "/financeiro/clientes", { query: { ...q, incluir_empresas: true } });
    if (r.status >= 300) return NextResponse.json({ error: erroQuestor(r.json) }, { status: 502 });
    return NextResponse.json(r.json);
  }
  if (p.get("tipo") === "servicos") {
    // ?todos=1 traz o catálogo inteiro; padrão: só os serviços que o Financeiro faturou desde o início do ano passado.
    const todos = p.get("todos") === "1";
    const cache = todos ? cacheServTodos : cacheServ;
    if (cache && Date.now() - cache.em < 60 * 60_000) return NextResponse.json(cache.json);
    const desde = `${new Date().getFullYear() - 1}-01-01`;
    const r = await questor("GET", "/lookups/servicos", { query: todos ? { limit: 2000 } : { limit: 2000, usados_desde: desde } });
    if (r.status >= 300) return NextResponse.json({ error: erroQuestor(r.json) }, { status: 502 });
    const dados = ((r.json as { dados?: { codigo: number; descricao: string }[] }).dados ?? []).map((x) => ({ codigo: x.codigo, descricao: x.descricao })).sort((x, y) => x.descricao.localeCompare(y.descricao, "pt-BR"));
    const novo = { em: Date.now(), json: { dados, filtrado: !todos } };
    if (todos) cacheServTodos = novo; else cacheServ = novo;
    return NextResponse.json(novo.json);
  }
  return NextResponse.json({ error: "tipo inválido" }, { status: 400 });
}
