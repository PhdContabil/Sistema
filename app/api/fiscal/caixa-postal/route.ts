import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/societario/supabase-server";
import { obterNivelAcesso, podeAcessarApp } from "@/lib/acesso";
import { listar } from "@/lib/fiscal/caixa-postal";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const u = await getCurrentUser().catch(() => null);
  if (!u?.email || !podeAcessarApp(await obterNivelAcesso(u.email), "fiscal", "Caixa Postal (DEC)")) {
    return NextResponse.json({ error: "Sem acesso à Caixa Postal." }, { status: 403 });
  }
  const p = new URL(req.url).searchParams;
  const simNao = (v: string | null) => (v === "sim" || v === "nao" ? v : undefined);
  try {
    return NextResponse.json(
      await listar({
        cliente: p.get("cliente") ?? undefined,
        assunto: p.get("assunto") ?? undefined,
        de: p.get("de") || undefined,
        ate: p.get("ate") || undefined,
        domicilio: p.get("domicilio") || undefined,
        lido: simNao(p.get("lido")),
        relevante: simNao(p.get("relevante")),
        pagina: Number(p.get("pagina")) || 1,
        limite: Number(p.get("limite")) || 100,
      }),
    );
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const semTabela = /dec_mensagens/.test(msg) && /does not exist|schema cache/i.test(msg);
    return NextResponse.json({ error: semTabela ? "A tabela da Caixa Postal ainda não foi criada no banco." : msg }, { status: 500 });
  }
}
