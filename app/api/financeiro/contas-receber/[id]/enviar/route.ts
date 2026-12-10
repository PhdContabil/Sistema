import { NextResponse } from "next/server";
import { autorizadoCR, ID_DOC } from "@/lib/financeiro/contas-receber";
import { questor, erroQuestor } from "@/lib/financeiro/questor-pagar";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const BASE = process.env.QUESTOR_API_URL ?? "https://phdfibra.dyndns.org";
const REMETENTE_RESERVA = process.env.MS_REMETENTE || "tecnologia@phdcontabil.com.br";
const EMAIL = /^[^\s@;,]+@[^\s@;,]+\.[^\s@;,]+$/;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
const escritorioDe = (v: unknown) => ([1, 2, 893].includes(Number(v)) ? Number(v) : 1);

/** GET ?codigocliente=&escritorio= — e-mail(s) do cliente no cadastro do Questor, para sugerir o destinatário. */
export async function GET(req: Request) {
  if (!(await autorizadoCR())) return NextResponse.json({ error: "Sem acesso ao Financeiro." }, { status: 403 });
  const p = new URL(req.url).searchParams;
  const cli = Number(p.get("codigocliente"));
  if (!cli) return NextResponse.json({ emails: [] });
  const r = await questor("GET", "/financeiro/clientes", { query: { codigo: cli, escritorio: escritorioDe(p.get("escritorio")) } });
  if (r.status >= 300) return NextResponse.json({ emails: [] });
  const j = r.json as { dados?: { email?: string | null }[] } | { email?: string | null }[];
  const lista = Array.isArray(j) ? j : j.dados ?? [];
  const emails = [...new Set(lista.flatMap((c) => String(c.email ?? "").split(/[;,\s]+/)).map((e) => e.trim().toLowerCase()).filter((e) => EMAIL.test(e)))];
  return NextResponse.json({ emails });
}

/**
 * POST — envia o boleto (PDF) do título por e-mail ao cliente, como o e-Doc do FIN.
 * { para: string[], cc?: string[], escritorio, cliente, documento, valor, vencimento, mensagem? }
 * Sai da caixa de quem está logado; se o Microsoft 365 não deixar, sai da caixa da T.I. com "responder para" a pessoa.
 */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  const email = await autorizadoCR();
  if (!email) return NextResponse.json({ error: "Sem acesso ao Financeiro." }, { status: 403 });
  if (!ID_DOC.test(params.id)) return NextResponse.json({ error: "Título inválido." }, { status: 400 });
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const lista = (v: unknown) => (Array.isArray(v) ? v : String(v ?? "").split(/[;,\s]+/)).map((e) => String(e).trim().toLowerCase()).filter(Boolean);
  const para = [...new Set([...lista(b.para), ...lista(b.cc)])];
  const invalidos = para.filter((e) => !EMAIL.test(e));
  if (!para.length) return NextResponse.json({ error: "Informe o e-mail do cliente." }, { status: 400 });
  if (invalidos.length) return NextResponse.json({ error: `E-mail inválido: ${invalidos.join(", ")}` }, { status: 400 });

  const escritorio = escritorioDe(b.escritorio);
  const r = await fetch(`${BASE}/financeiro/contas-receber/${encodeURIComponent(params.id)}/boleto?escritorio=${escritorio}&formato=pdf`, { headers: { "X-API-Key": process.env.QUESTOR_API_KEY ?? "" }, cache: "no-store" });
  if (!r.ok) return NextResponse.json({ error: `Não consegui gerar o boleto: ${erroQuestor(await r.json().catch(() => null))}` }, { status: 502 });
  const pdf = Buffer.from(await r.arrayBuffer()).toString("base64");

  const documento = String(b.documento ?? params.id);
  const cliente = String(b.cliente ?? "").trim();
  const valor = Number(b.valor) || 0;
  const venc = String(b.vencimento ?? "").slice(0, 10).split("-").reverse().join("/");
  const msg = String(b.mensagem ?? "").trim().slice(0, 2000);
  const assunto = `Boleto PHD Contábil – ${documento}${venc ? ` – vencimento ${venc}` : ""}`;
  const corpo = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#222">
    <p>Olá${cliente ? `, ${esc(cliente)}` : ""},</p>
    ${msg ? `<p>${esc(msg).replace(/\n/g, "<br>")}</p>` : "<p>Segue em anexo o boleto referente aos nossos serviços.</p>"}
    <p><b>Documento:</b> ${esc(documento)}${venc ? `<br><b>Vencimento:</b> ${venc}` : ""}${valor ? `<br><b>Valor:</b> ${valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}` : ""}</p>
    <p>Em caso de dúvida, é só responder este e-mail.</p>
    <p>Atenciosamente,<br>Financeiro – PHD Contábil</p></div>`;
  const anexos = [{ nome: `boleto-${documento}.pdf`, conteudoBase64: pdf, tipoMime: "application/pdf" }];

  const { enviarEmail } = await import("@/lib/paralegal/graph");
  try {
    await enviarEmail({ remetente: email, para, assunto, corpoHtml: corpo, anexos });
    return NextResponse.json({ ok: true, de: email, para });
  } catch {
    try {
      await enviarEmail({ remetente: REMETENTE_RESERVA, para, assunto, corpoHtml: corpo, anexos, responderPara: [email] });
      return NextResponse.json({ ok: true, de: REMETENTE_RESERVA, para });
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : "Falha ao enviar o e-mail." }, { status: 502 });
    }
  }
}
