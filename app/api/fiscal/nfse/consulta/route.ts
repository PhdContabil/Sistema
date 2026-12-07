// Fiscal › Notas Fiscais › Consultar notas
//   GET  ?acao=empresas                      -> empresas cadastradas para captura
//   GET  ?cnpj=...&nsu=0&ate=AAAA-MM-DD                    -> notas do Portal Nacional (repita com proximoNsu enquanto incompleto)
//   POST { acao: "cadastrar", codigoempresa, nome, cnpj } · { acao: "remover", codigoempresa } · { acao: "remover_cert", codigoempresa }
//   POST multipart (codigoempresa, arquivo .pfx, senha) -> certificado do próprio cliente
import { NextResponse } from "next/server";
import { exigirFiscal } from "../_auth";
import { capturarNotas, cadastrarEmpresaConsulta, listarEmpresasConsulta, removerEmpresaConsulta, salvarCertConsulta, removerCertConsulta } from "@/lib/fiscal/nfse-consulta";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const SEM = "Sem acesso ao módulo Fiscal.";
const erro = (e: unknown, status = 502) => NextResponse.json({ error: e instanceof Error ? e.message : "Falha." }, { status });

export async function GET(req: Request) {
  if (!(await exigirFiscal())) return NextResponse.json({ error: SEM }, { status: 403 });
  const u = new URL(req.url).searchParams;
  try {
    if (u.get("acao") === "empresas") return NextResponse.json({ empresas: await listarEmpresasConsulta() });
    return NextResponse.json(await capturarNotas(u.get("cnpj") ?? "", Number(u.get("nsu") ?? 0), 45_000, u.get("ate") ?? ""));
  } catch (e) { return erro(e); }
}

export async function POST(req: Request) {
  const email = await exigirFiscal();
  if (!email) return NextResponse.json({ error: SEM }, { status: 403 });
  if ((req.headers.get("content-type") ?? "").includes("multipart/form-data")) {
    try {
      const f = await req.formData();
      const arquivo = f.get("arquivo");
      if (!(arquivo instanceof File)) return NextResponse.json({ error: "Escolha o arquivo do certificado." }, { status: 400 });
      const r = await salvarCertConsulta(Number(f.get("codigoempresa")), Buffer.from(await arquivo.arrayBuffer()), String(f.get("senha") ?? ""), email);
      return NextResponse.json({ ok: true, cert: r, empresas: await listarEmpresasConsulta() });
    } catch (e) { return erro(e, 422); }
  }
  const b = (await req.json().catch(() => ({}))) as { acao?: string; codigoempresa?: number; nome?: string; cnpj?: string };
  try {
    if (b.acao === "cadastrar") await cadastrarEmpresaConsulta({ codigoempresa: Number(b.codigoempresa), nome: b.nome ?? "", cnpj: b.cnpj ?? "" }, email);
    else if (b.acao === "remover") await removerEmpresaConsulta(Number(b.codigoempresa));
    else if (b.acao === "remover_cert") await removerCertConsulta(Number(b.codigoempresa), email);
    else return NextResponse.json({ error: "Ação inválida." }, { status: 400 });
    return NextResponse.json({ ok: true, empresas: await listarEmpresasConsulta() });
  } catch (e) { return erro(e, 422); }
}
