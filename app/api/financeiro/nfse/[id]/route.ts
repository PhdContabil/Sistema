import { NextResponse } from "next/server";
import { exigirFinanceiro } from "../_auth";
import { emitirNota, baixarEPublicar, confirmarNoZen, marcarManual, ignorar, verificarNota, alterarData, pdfDaNota, atualizarDoQuestor } from "@/lib/nfse/servico";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** DANFSe (PDF) da nota emitida. */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const email = await exigirFinanceiro();
  if (!email) return NextResponse.json({ error: "Sem acesso ao módulo Financeiro." }, { status: 403 });
  try {
    const { nome, bytes } = await pdfDaNota(Number(params.id));
    return new NextResponse(new Uint8Array(bytes), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${nome}"` } });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Falha." }, { status: 400 });
  }
}

/** Ações numa nota: verificar | emitir | pdf | manual | ignorar | voltar. */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  const email = await exigirFinanceiro();
  if (!email) return NextResponse.json({ error: "Sem acesso ao módulo Financeiro." }, { status: 403 });
  const id = Number(params.id);
  let b: { acao?: string; data?: string; provisorio?: boolean; parte?: string };
  try { b = await req.json(); } catch { return NextResponse.json({ error: "Dados inválidos." }, { status: 400 }); }
  try {
    switch (b.acao) {
      case "data": await alterarData(id, b.data ?? ""); return NextResponse.json({ ok: true });
      case "atualizar_questor": {
        try { const r = await atualizarDoQuestor(id); return NextResponse.json({ status: "ok", mensagem: r.mensagem, mudou: r.mudou }); }
        catch (e) { return NextResponse.json({ status: "erro", mensagem: e instanceof Error ? e.message : "Questor indisponível." }); }
      }
      case "verificar": return NextResponse.json(await verificarNota(id));
      case "emitir": return NextResponse.json(await emitirNota(id, email));
      // "pdf" nunca reenvia o que está "a conferir" no Zen; só as duas ações abaixo, depois de conferir no Zen.
      case "pdf": return NextResponse.json(await baixarEPublicar(id, { aceitarProvisorio: !!b.provisorio }));
      case "zen_reenviar": case "zen_chegou": {
        if (b.parte !== "pdf" && b.parte !== "xml") return NextResponse.json({ error: "Parte inválida." }, { status: 400 });
        if (b.acao === "zen_chegou") { await confirmarNoZen(id, b.parte, email); return NextResponse.json({ status: "ok", mensagem: `${b.parte.toUpperCase()} marcado como enviado (conferido no Zen).` }); }
        return NextResponse.json(await baixarEPublicar(id, { reenviar: b.parte }));
      }
      case "manual": await marcarManual(id, email); return NextResponse.json({ ok: true });
      case "ignorar": await ignorar(id, false); return NextResponse.json({ ok: true });
      case "voltar": await ignorar(id, true); return NextResponse.json({ ok: true });
      default: return NextResponse.json({ error: "Ação inválida." }, { status: 400 });
    }
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Falha." }, { status: 500 });
  }
}
