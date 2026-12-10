import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/societario/supabase-server";
import { papelDe, sincronizarFeriasDoQuestor } from "@/lib/pessoas/ferias-programacao";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * "Atualizar do Questor": lê (só GET) as férias já lançadas no Questor e as
 * registra no Núcleo como programadas, sem duplicar. Nada é gravado no Questor.
 */
export async function POST() {
  const user = await getCurrentUser().catch(() => null);
  const email = user?.email?.toLowerCase();
  if (!email) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const papel = await papelDe(email);
  if (!papel.programa) return NextResponse.json({ error: "Sem acesso." }, { status: 403 });
  try {
    return NextResponse.json(await sincronizarFeriasDoQuestor(papel));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Falha ao ler o Questor." }, { status: 502 });
  }
}
