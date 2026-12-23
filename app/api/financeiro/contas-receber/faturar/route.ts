import { NextResponse } from "next/server";
import { autorizadoCR, gravacaoCRLiberada } from "@/lib/financeiro/contas-receber";
import { questor, erroQuestor } from "@/lib/financeiro/questor-pagar";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** POST — fatura os variáveis pendentes de um cliente numa competência. { codigocliente, competencia, vencimento?, escritorio, simular } */
export async function POST(req: Request) {
  const email = await autorizadoCR();
  if (!email) return NextResponse.json({ error: "Sem acesso ao Financeiro." }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  if (!Number(b.codigocliente) || !/^\d{4}-\d{2}$/.test(String(b.competencia ?? ""))) return NextResponse.json({ error: "Informe cliente e competência." }, { status: 400 });
  const corpo = {
    codigocliente: Number(b.codigocliente), competencia: b.competencia, escritorio: ([1, 2, 893].includes(Number(b.escritorio)) ? Number(b.escritorio) : 1),
    vencimento: /^\d{4}-\d{2}-\d{2}$/.test(String(b.vencimento ?? "")) ? b.vencimento : undefined,
    especie: b.especie === "NF" ? "NF" : "REC",
    // NF: emissão de hoje (NFS-e); REC segue o padrão da API.
    ...(b.especie === "NF" ? { data_emissao: new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }) } : {}),
  };
  const simular = b.simular === true || !gravacaoCRLiberada();
  const r = await questor("POST", "/financeiro/faturamento", { query: { dry_run: simular }, corpo, usuario: email, idempotencia: `nucleo-fat-${corpo.codigocliente}-${corpo.competencia}-${simular ? Date.now() : Math.floor(Date.now() / 60000)}` });
  if (r.status >= 300) return NextResponse.json({ error: erroQuestor(r.json) }, { status: 400 });
  return NextResponse.json({ ...(r.json as object), simulado: simular });
}
