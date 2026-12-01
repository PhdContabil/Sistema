import { NextResponse } from "next/server";
import { db, autorizado } from "@/lib/financeiro/contas-pagar";
import { lerBoleto } from "@/lib/financeiro/boleto";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await autorizado())) return NextResponse.json({ error: "Sem acesso ao Financeiro." }, { status: 403 });
  const { data, error } = await db().from("fin_contas_pagar").select("*").order("vencimento", { ascending: true, nullsFirst: false }).limit(2000);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ contas: data ?? [] });
}

/** POST { fornecedor, descricao, categoria, linha?, valor, vencimento, anexo?, anexo_nome? } */
export async function POST(req: Request) {
  const email = await autorizado();
  if (!email) return NextResponse.json({ error: "Sem acesso ao Financeiro." }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as Record<string, string | number | null | undefined>;
  const fornecedor = String(b.fornecedor ?? "").trim();
  if (!fornecedor) return NextResponse.json({ error: "Informe o fornecedor." }, { status: 400 });
  const lido = b.linha ? lerBoleto(String(b.linha)) : null;
  if (b.linha && !lido) return NextResponse.json({ error: "Código de barras inválido: confira os números." }, { status: 400 });
  const valorTxt = String(b.valor ?? "").trim();
  const valor = valorTxt ? Number(valorTxt.includes(",") ? valorTxt.replace(/\./g, "").replace(",", ".") : valorTxt) : lido?.valor ?? null;
  if (valor !== null && !(valor >= 0)) return NextResponse.json({ error: "Valor inválido." }, { status: 400 });
  const venc = String(b.vencimento ?? "").trim() || lido?.vencimento || null;
  if (venc && !/^\d{4}-\d{2}-\d{2}$/.test(venc)) return NextResponse.json({ error: "Vencimento inválido." }, { status: 400 });
  const { data, error } = await db().from("fin_contas_pagar").insert({
    criado_por: email, fornecedor: fornecedor.slice(0, 200), descricao: String(b.descricao ?? "").trim().slice(0, 2000) || null,
    categoria: String(b.categoria ?? "").trim().slice(0, 60) || null, tipo: lido?.tipo ?? "outro",
    linha_digitavel: lido?.linha ?? null, codigo_barras: lido?.codigoBarras ?? null, banco: lido?.bancoNome ?? lido?.banco ?? null,
    valor: valor === null ? null : Math.round(valor * 100) / 100, vencimento: venc,
    anexo: typeof b.anexo === "string" && b.anexo.startsWith("fin-contas-pagar/") ? b.anexo : null, anexo_nome: b.anexo_nome ? String(b.anexo_nome).slice(0, 200) : null,
  }).select("id").single();
  if (error) {
    if (/duplicate|unique/i.test(error.message)) return NextResponse.json({ error: "Esta fatura já foi cadastrada (mesmo código de barras)." }, { status: 409 });
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, id: data.id });
}
