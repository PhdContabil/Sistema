import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/societario/supabase-server";
import { obterNivelAcesso } from "@/lib/acesso";
import { aprovadoresPorSetor, definirAprovador, SETORES_TAREFA, type SetorTarefa } from "@/lib/tarefas-dp";

export const dynamic = "force-dynamic";

async function autorizado() {
  const user = await getCurrentUser().catch(() => null);
  return (await obterNivelAcesso(user?.email)).acessoTotal;
}

/** Quem aprova tarefas do Tareffa (além da T.I.), por setor. */
export async function GET() {
  if (!(await autorizado())) return NextResponse.json({ error: "Apenas T.I. e Diretoria." }, { status: 403 });
  return NextResponse.json({ porSetor: await aprovadoresPorSetor() });
}

/** { email, setor, aprova } */
export async function PUT(req: Request) {
  if (!(await autorizado())) return NextResponse.json({ error: "Apenas T.I. e Diretoria." }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as { email?: string; aprova?: boolean; setor?: string };
  if (!b.email) return NextResponse.json({ error: "Informe o e-mail." }, { status: 400 });
  const setor = (b.setor ?? "trabalhista") as SetorTarefa;
  if (!SETORES_TAREFA.includes(setor)) return NextResponse.json({ error: "Setor inválido." }, { status: 400 });
  try {
    await definirAprovador(b.email, !!b.aprova, setor);
    return NextResponse.json({ porSetor: await aprovadoresPorSetor() });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}