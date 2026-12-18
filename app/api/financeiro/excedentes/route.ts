import { NextResponse } from "next/server";
import { gravacaoCRLiberada } from "@/lib/financeiro/contas-receber";
import { getCurrentUser } from "@/lib/societario/supabase-server";
import { obterNivelAcesso, podeAcessarApp } from "@/lib/acesso";
import { calcular, lancar, lerCadastro, salvarContrato, excluirContrato, validarContrato, type ContratoExcedente } from "@/lib/financeiro/excedentes";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const APP = "Excedentes da Folha";

async function quem(): Promise<string | null> {
  const u = await getCurrentUser().catch(() => null);
  const email = u?.email?.toLowerCase();
  if (!email) return null;
  return podeAcessarApp(await obterNivelAcesso(email), "financeiro", APP) ? email : null;
}

/** GET ?competencia=AAAA-MM (folha) -> cálculo · GET ?cadastro=1 -> só o cadastro. */
export async function GET(req: Request) {
  if (!(await quem())) return NextResponse.json({ error: "Sem acesso aos Excedentes da Folha." }, { status: 403 });
  const p = new URL(req.url).searchParams;
  if (p.get("cadastro")) return NextResponse.json(await lerCadastro());
  const comp = p.get("competencia") ?? "";
  if (!/^\d{4}-\d{2}$/.test(comp)) return NextResponse.json({ error: "Competência inválida." }, { status: 400 });
  try {
    return NextResponse.json({ competencia: comp, ...(await calcular(comp)) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}

/** POST { competencia, simular, ids? } -> lança (ou simula) o serviço 59 "Excedentes" no Questor. */
export async function POST(req: Request) {
  const email = await quem();
  if (!email) return NextResponse.json({ error: "Sem acesso." }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as { competencia?: string; simular?: boolean; ids?: string[] };
  const comp = String(b.competencia ?? "");
  if (!/^\d{4}-\d{2}$/.test(comp)) return NextResponse.json({ error: "Competência inválida." }, { status: 400 });
  const simular = b.simular !== false || !gravacaoCRLiberada() || process.env.VERCEL_ENV === "preview";
  try {
    const resultados = await lancar(comp, simular, email, Array.isArray(b.ids) ? b.ids.map(String) : undefined);
    return NextResponse.json({ simulado: simular, resultados });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}

/** PUT { contrato } -> cria/altera · DELETE ?id= -> exclui. */
export async function PUT(req: Request) {
  const email = await quem();
  if (!email) return NextResponse.json({ error: "Sem acesso." }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as { contrato?: Partial<ContratoExcedente> };
  const erro = validarContrato(b.contrato ?? {});
  if (erro) return NextResponse.json({ error: erro }, { status: 400 });
  try { return NextResponse.json(await salvarContrato(b.contrato!, email)); }
  catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 }); }
}

export async function DELETE(req: Request) {
  const email = await quem();
  if (!email) return NextResponse.json({ error: "Sem acesso." }, { status: 403 });
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!id) return NextResponse.json({ error: "Informe o id." }, { status: 400 });
  try { return NextResponse.json(await excluirContrato(id, email)); }
  catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 }); }
}
