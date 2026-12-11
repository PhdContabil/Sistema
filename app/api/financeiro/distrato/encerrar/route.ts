import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/societario/supabase-server";
import { obterNivelAcesso, podeAcessarApp } from "@/lib/acesso";
import { questor, erroQuestor } from "@/lib/financeiro/questor-pagar";

export const dynamic = "force-dynamic";

/**
 * POST { codigoempresa, data_encerramento (AAAA-MM-DD), simular } — encerra a empresa no Questor
 * (mesmo que o processo "Baixar Matriz / Filiais" do Gerenciador de Empresas: data de encerramento na matriz e nas filiais).
 * Sempre simula antes; com simular=false grava.
 */
export async function POST(req: Request) {
  const user = await getCurrentUser().catch(() => null);
  const email = user?.email?.toLowerCase();
  if (!email || !podeAcessarApp(await obterNivelAcesso(email), "financeiro", "Distrato")) return NextResponse.json({ error: "Sem acesso ao Financeiro." }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as { codigoempresa?: number; data_encerramento?: string; simular?: boolean };
  const cod = Number(b.codigoempresa);
  if (!cod || !/^\d{4}-\d{2}-\d{2}$/.test(b.data_encerramento ?? "")) return NextResponse.json({ error: "Informe a empresa e a data de encerramento." }, { status: 400 });
  const corpo = { codigoempresa: cod, data_encerramento: b.data_encerramento, filiais: "todas" };
  const sim = await questor("POST", "/empresas/encerrar", { query: { dry_run: true }, corpo, usuario: email, idempotencia: `nucleo-enc-sim-${cod}-${Date.now()}` });
  if (sim.status >= 300) return NextResponse.json({ error: sim.status === 404 ? "O encerramento pela API ainda não está disponível (aguardando o agente da API)." : erroQuestor(sim.json) }, { status: sim.status === 404 ? 501 : 400 });
  if (b.simular !== false) return NextResponse.json({ ok: true, simulado: true, ...(sim.json as object) });
  const r = await questor("POST", "/empresas/encerrar", { query: { dry_run: false }, corpo, usuario: email, idempotencia: `nucleo-enc-${cod}-${b.data_encerramento}` });
  if (r.status >= 300) return NextResponse.json({ error: erroQuestor(r.json) }, { status: 400 });
  return NextResponse.json({ ok: true, simulado: false, ...(r.json as object) });
}
