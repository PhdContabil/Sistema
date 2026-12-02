import { NextResponse } from "next/server";
import { autorizado } from "@/lib/financeiro/contas-pagar";
import { questor, erroQuestor } from "@/lib/financeiro/questor-pagar";

export const dynamic = "force-dynamic";

const cache = new Map<string, { em: number; json: unknown }>();

/** GET ?tipo=fornecedores&nome= | despesa | banco — listas de apoio do Questor Financeiro. */
export async function GET(req: Request) {
  if (!(await autorizado())) return NextResponse.json({ error: "Sem acesso ao Financeiro." }, { status: 403 });
  const p = new URL(req.url).searchParams;
  const tipo = p.get("tipo");
  if (tipo === "fornecedores") {
    const termo = (p.get("nome") ?? "").trim();
    const dig = termo.replace(/\D/g, "");
    if (termo.length < 3) return NextResponse.json({ fornecedores: [] });
    const r = await questor("GET", "/financeiro/fornecedores", { query: dig.length >= 3 && dig.length === termo.replace(/[.\-/\s]/g, "").length ? { cnpj: dig, limite: 30 } : { nome: termo.normalize("NFD").replace(/[̀-ͯ]/g, ""), limite: 30 } });
    if (r.status >= 300) return NextResponse.json({ error: erroQuestor(r.json) }, { status: 502 });
    return NextResponse.json(r.json);
  }
  if (tipo === "despesa" || tipo === "banco") {
    const c = cache.get(tipo);
    if (c && Date.now() - c.em < 30 * 60_000) return NextResponse.json(c.json);
    const r = await questor("GET", "/financeiro/plano-contas", { query: { tipo } });
    if (r.status >= 300) return NextResponse.json({ error: erroQuestor(r.json) }, { status: 502 });
    cache.set(tipo, { em: Date.now(), json: r.json });
    return NextResponse.json(r.json);
  }
  return NextResponse.json({ error: "tipo inválido" }, { status: 400 });
}
