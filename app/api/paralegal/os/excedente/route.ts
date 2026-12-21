import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/societario/supabase-server";
import { obterNivelAcesso, podeAcessarApp } from "@/lib/acesso";
import { contratoDoCliente, salvarDaOS } from "@/lib/financeiro/excedentes";

// Paralegal · O.S.: franquia de CLTs e valor por excedente -> controle de Excedentes da Folha (Financeiro).
export const dynamic = "force-dynamic";

async function quem(): Promise<string | null> {
  const u = await getCurrentUser().catch(() => null);
  const email = u?.email?.toLowerCase();
  if (!email) return null;
  return podeAcessarApp(await obterNivelAcesso(email), "paralegal", "Controle") ? email : null;
}

/** GET ?cliente= -> contrato atual (franquia e valor). */
export async function GET(req: Request) {
  if (!(await quem())) return NextResponse.json({ error: "Sem acesso ao Paralegal." }, { status: 403 });
  const cli = Number(new URL(req.url).searchParams.get("cliente"));
  if (!cli) return NextResponse.json({ contrato: null });
  const c = await contratoDoCliente(cli);
  return NextResponse.json({ contrato: c ? { franquia: c.franquia, valor: c.valor, codigoempresa: c.codigoempresa } : null });
}

/** PUT { codigoempresa, codigocliente, nome, franquia, valor, os } */
export async function PUT(req: Request) {
  const email = await quem();
  if (!email) return NextResponse.json({ error: "Sem acesso ao Paralegal." }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const codigocliente = Number(b.codigocliente);
  const franquia = Number(b.franquia);
  const valor = Number(b.valor);
  if (!codigocliente) return NextResponse.json({ error: "A O.S. precisa do código do cliente para o excedente." }, { status: 400 });
  if (!(franquia >= 0) || !(valor > 0)) return NextResponse.json({ error: "Informe a franquia de CLTs e o valor por excedente." }, { status: 400 });
  try {
    const c = await salvarDaOS({ codigoempresa: Number(b.codigoempresa) || null, codigocliente, nome: String(b.nome ?? ""), franquia, valor, os: String(b.os ?? codigocliente) }, email);
    return NextResponse.json({ ok: true, contrato: c });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}
