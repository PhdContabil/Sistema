// Paralegal · Painel de Licenças
//   GET   -> histórico de alterações da empresa
//   DELETE -> tira a empresa do painel (marca como excluída; corpo { motivo })
//   PATCH -> salva VISA / C.L.I. / Municipal / vencimento do CREMESP e dados da empresa (com histórico)
import { NextResponse } from "next/server";
import { ehResposta, exigirAcessoParalegal } from "@/lib/robo-zen/guard";
import { ErroLicenca, atualizarLicenca, excluirLicenca, historicoLicenca, type AlteracaoLicenca } from "@/lib/licencas";

export const dynamic = "force-dynamic";

function idDe(params: { id: string }): number | null {
  const n = Number(params.id);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const u = await exigirAcessoParalegal();
  if (ehResposta(u)) return u;
  const id = idDe(params);
  if (!id) return NextResponse.json({ error: "Identificador inválido." }, { status: 400 });
  try {
    return NextResponse.json({ historico: await historicoLicenca(id) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Falha ao ler o histórico." }, { status: 500 });
  }
}

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const u = await exigirAcessoParalegal();
  if (ehResposta(u)) return u;
  const id = idDe(params);
  if (!id) return NextResponse.json({ error: "Identificador inválido." }, { status: 400 });
  let corpo: AlteracaoLicenca;
  try { corpo = await req.json(); } catch { return NextResponse.json({ error: "Corpo inválido." }, { status: 400 }); }
  try {
    const empresa = await atualizarLicenca(id, { licencas: corpo.licencas, texto: corpo.texto }, u.email);
    return NextResponse.json({ empresa });
  } catch (e) {
    if (e instanceof ErroLicenca) return NextResponse.json({ error: e.message }, { status: e.status });
    return NextResponse.json({ error: e instanceof Error ? e.message : "Falha ao salvar." }, { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: { params: { id: string } }) {
  const u = await exigirAcessoParalegal();
  if (ehResposta(u)) return u;
  const id = idDe(params);
  if (!id) return NextResponse.json({ error: "Identificador inválido." }, { status: 400 });
  let corpo: { motivo?: string };
  try { corpo = await req.json(); } catch { return NextResponse.json({ error: "Corpo inválido." }, { status: 400 }); }
  try {
    await excluirLicenca(id, String(corpo.motivo ?? ""), u.email);
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof ErroLicenca) return NextResponse.json({ error: e.message }, { status: e.status });
    return NextResponse.json({ error: e instanceof Error ? e.message : "Falha ao excluir." }, { status: 500 });
  }
}
