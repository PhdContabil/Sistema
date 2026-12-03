// Fiscal · ISS SP (DAMSP)
//   GET  ?competencia=AAAA-MM              -> empresas + guias do mês
//   POST { acao: "salvar", ... }           -> cadastra/atualiza empresa (senha cifrada)
//   POST { acao: "alterar", codigoempresa, ativo?, emitir_auto? }
//   POST { acao: "remover", codigoempresa }
//   POST { acao: "processar", codigoempresa, competencia, emitir? } -> roda o robô agora
//   POST { acao: "zen" | "tareffa", id }   -> (re)envia a guia
import { NextResponse } from "next/server";
import { exigirFiscal } from "../dare-sp/_auth";
import {
  listarEmpresas, listarGuiasDb, salvarEmpresa, alterarEmpresa, removerEmpresa, processarEmpresa,
  enviarAoZen, enviarAoTareffa, competenciaPadrao,
} from "@/lib/fiscal/iss-sp";

export const dynamic = "force-dynamic";
// A Prefeitura de SP derruba conexões vindas de fora do Brasil (ECONNRESET
// na região padrão, EUA): estas rotas rodam em São Paulo.
export const preferredRegion = "gru1";
export const maxDuration = 60;

export async function GET(req: Request) {
  if (!(await exigirFiscal())) return NextResponse.json({ error: "Sem acesso ao módulo Fiscal." }, { status: 403 });
  const comp = new URL(req.url).searchParams.get("competencia") || competenciaPadrao();
  try {
    const [empresas, guias] = await Promise.all([listarEmpresas(), listarGuiasDb(comp)]);
    return NextResponse.json({ competencia: comp, empresas, guias });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Falha." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const email = await exigirFiscal();
  if (!email) return NextResponse.json({ error: "Sem acesso ao módulo Fiscal." }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const cod = Number(b.codigoempresa);
  try {
    switch (b.acao) {
      case "salvar":
        await salvarEmpresa({ codigoempresa: cod, nome: String(b.nome ?? ""), cnpj: String(b.cnpj ?? ""), usuario: String(b.usuario ?? ""), senha: b.senha ? String(b.senha) : undefined, emitir_auto: b.emitir_auto as boolean | undefined }, email);
        return NextResponse.json({ ok: true });
      case "alterar":
        await alterarEmpresa(cod, { ativo: b.ativo as boolean | undefined, emitir_auto: b.emitir_auto as boolean | undefined });
        return NextResponse.json({ ok: true });
      case "remover":
        await removerEmpresa(cod);
        return NextResponse.json({ ok: true });
      case "processar":
        return NextResponse.json(await processarEmpresa(cod, String(b.competencia || competenciaPadrao()), { forcarEmissao: !!b.emitir }));
      case "zen": {
        const m = await enviarAoZen(Number(b.id));
        return NextResponse.json({ ok: !m, mensagem: m });
      }
      case "tareffa": {
        const m = await enviarAoTareffa(Number(b.id));
        return NextResponse.json({ ok: !m, mensagem: m });
      }
    }
    return NextResponse.json({ error: "Ação inválida." }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Falha." }, { status: 400 });
  }
}
