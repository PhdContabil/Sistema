import { NextResponse } from "next/server";
import { autorizadoCR, ID_DOC } from "@/lib/financeiro/contas-receber";
import { erroQuestor } from "@/lib/financeiro/questor-pagar";

export const dynamic = "force-dynamic";
const BASE = process.env.QUESTOR_API_URL ?? "https://phdfibra.dyndns.org";

/** GET ?escritorio=&formato=pdf|json — boleto do título (PDF abre no navegador). */
export async function GET(req: Request, { params }: { params: { id: string } }) {
  if (!(await autorizadoCR())) return NextResponse.json({ error: "Sem acesso ao Financeiro." }, { status: 403 });
  if (!ID_DOC.test(params.id)) return NextResponse.json({ error: "Título inválido." }, { status: 400 });
  const p = new URL(req.url).searchParams;
  const pdf = p.get("formato") === "pdf";
  const q = new URLSearchParams({ escritorio: ["2", "893"].includes(p.get("escritorio") ?? "") ? p.get("escritorio")! : "1", ...(pdf ? { formato: "pdf" } : {}) });
  const r = await fetch(`${BASE}/financeiro/contas-receber/${encodeURIComponent(params.id)}/boleto?${q}`, { headers: { "X-API-Key": process.env.QUESTOR_API_KEY ?? "" }, cache: "no-store" });
  if (!r.ok) return NextResponse.json({ error: erroQuestor(await r.json().catch(() => null)) }, { status: r.status === 422 ? 422 : 502 });
  if (!pdf) return NextResponse.json(await r.json());
  return new NextResponse(await r.arrayBuffer(), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="boleto-${params.id}.pdf"`, "Cache-Control": "no-store" } });
}
