// Fiscal · ISS SP (DAMSP)
//   GET  ?competencia=AAAA-MM              -> empresas + guias do mês
//   POST { acao: "salvar", ... }           -> cadastra/atualiza empresa (senha cifrada)
//   POST { acao: "alterar", codigoempresa, ativo?, emitir_auto? }
//   POST { acao: "importar", linhas: [{cnpj,nome,login,senha}], emitir_auto } -> planilha (só ativas no Questor)
//   POST { acao: "remover", codigoempresa }
//   POST { acao: "processar", codigoempresa, competencia, emitir? } -> fila do robô local
//   POST { acao: "ativar_agente", maquina }  -> token do robô local (só o PC guarda)
//   POST { acao: "zen" | "tareffa", id }   -> (re)envia a guia
import { NextResponse } from "next/server";
import { exigirFiscal } from "../dare-sp/_auth";
import {
  listarEmpresas, listarGuiasDb, salvarEmpresa, alterarEmpresa, removerEmpresa, solicitar, ativarAgente, statusAgente,
  enviarAoZen, enviarAoTareffa, competenciaPadrao, importarEmpresas, type LinhaImportacao,
} from "@/lib/fiscal/iss-sp";
import { listarEmpresasFiscal } from "@/lib/fiscal/nfse-fiscal";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  if (!(await exigirFiscal())) return NextResponse.json({ error: "Sem acesso ao módulo Fiscal." }, { status: 403 });
  const comp = new URL(req.url).searchParams.get("competencia") || competenciaPadrao();
  try {
    const [empresas, guias, agente] = await Promise.all([listarEmpresas(), listarGuiasDb(comp), statusAgente()]);
    return NextResponse.json({ competencia: comp, empresas, guias, agente });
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
      case "importar": {
        const linhas = Array.isArray(b.linhas) ? (b.linhas as LinhaImportacao[]) : [];
        if (!linhas.length) return NextResponse.json({ error: "Planilha vazia." }, { status: 400 });
        return NextResponse.json({ ok: true, resumo: await importarEmpresas(linhas, email, !!b.emitir_auto, await listarEmpresasFiscal()) });
      }
      case "alterar":
        await alterarEmpresa(cod, { ativo: b.ativo as boolean | undefined, emitir_auto: b.emitir_auto as boolean | undefined });
        return NextResponse.json({ ok: true });
      case "remover":
        await removerEmpresa(cod);
        return NextResponse.json({ ok: true });
      case "processar":
        await solicitar(cod, String(b.competencia || competenciaPadrao()), !!b.emitir);
        return NextResponse.json({ ok: true, mensagem: "Na fila do robô local (pega em até 1 minuto)." });
      case "ativar_agente":
        return NextResponse.json({ token: await ativarAgente(email, String(b.maquina ?? "")) });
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
