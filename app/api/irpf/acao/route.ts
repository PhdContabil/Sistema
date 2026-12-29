// IRPF — gravações nas listas do SharePoint (as mesmas do Access).
import { NextResponse } from "next/server";
import * as d from "@/lib/irpf/dados";
import { emailIrpf, erro, naoEncontrado } from "@/lib/irpf/guard";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  const email = await emailIrpf();
  if (!email) return naoEncontrado();
  const b = await req.json().catch(() => ({}));
  try {
    switch (b.acao) {
      case "declaracao": await d.atualizarDeclaracao(String(b.id), b.campos ?? {}, email); return NextResponse.json({ ok: true });
      case "nova": return NextResponse.json(await d.novaDeclaracao(String(b.cpf), String(b.ano), b.responsavel ?? null, email));
      case "cliente": return NextResponse.json(await d.salvarCliente(b.cliente ?? {}));
      case "variacao": await d.salvarVariacao(String(b.cpf), String(b.ano), b.origens ?? {}, b.aplicacoes ?? {}); return NextResponse.json({ ok: true });
      case "senha": await d.salvarSenha(b.tipo === "b3" ? "b3" : "govbr", String(b.cpf), String(b.senha ?? ""), email); return NextResponse.json({ ok: true });
      case "revelar": return NextResponse.json({ senha: await d.revelarSenha(b.tipo === "b3" ? "b3" : "govbr", String(b.cpf), email) });
      case "procuracao": await d.salvarProcuracao(String(b.cpf), String(b.validade)); return NextResponse.json({ ok: true });
      case "transferir": return NextResponse.json(await d.transferir(Array.isArray(b.ids) ? b.ids.map(String) : [], Number(b.responsavel), email));
      case "recibo": await d.salvarRecibo(String(b.cpf), String(b.ano), String(b.recibo ?? "")); return NextResponse.json({ ok: true });
      case "pasta": return NextResponse.json(await d.abrirPasta(String(b.cpf), String(b.ano)));
      case "os": return NextResponse.json(await d.gerarOS({ cpf: String(b.cpf), servicos: b.servicos ?? [], obs: b.obs }, email));
      default: return NextResponse.json({ error: "Ação desconhecida." }, { status: 400 });
    }
  } catch (e) { return erro(e); }
}
