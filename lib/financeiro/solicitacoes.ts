// Financeiro › Solicitações Financeiras — SERVIDOR.
// Qualquer pessoa da PHD abre uma solicitação (compra, reembolso, VT, outros) e acompanha as suas.
// Financeiro (Débora, Graciele, Eloiza), T.I. e Diretoria veem todas e mudam o status.
import { createClient } from "@supabase/supabase-js";
import { getCurrentUser } from "@/lib/societario/supabase-server";
import { obterNivelAcesso } from "@/lib/acesso";

export const GESTORES_FINANCEIRO = [
  "debora@phdcontabil.com.br",
  "graciele@phdcontabil.com.br",
  "eloiza.garcia@phdcontabil.com.br",
];

export const CATEGORIAS = [
  { id: "compra", nome: "Compra" },
  { id: "reembolso", nome: "Reembolso" },
  { id: "vt", nome: "Vale-transporte" },
  { id: "outros", nome: "Outros" },
] as const;

export const STATUS_SOLIC = [
  { id: "aberta", nome: "Aberta" },
  { id: "em_analise", nome: "Em análise" },
  { id: "aprovada", nome: "Aprovada" },
  { id: "recusada", nome: "Recusada" },
  { id: "concluida", nome: "Concluída" },
] as const;

export const BUCKET = "ticket-anexos";
export const PASTA = "fin-solicitacoes";

export interface ItemSolic { item: string; quantidade: number; valor: number | null; link: string | null; descricao: string | null }

export interface Solicitacao {
  id: number; criado_em: string; atualizado_em: string; criado_por: string; criado_por_nome: string | null;
  categoria: string; item: string; descricao: string | null; valor: number | null; link: string | null;
  status: string; status_por: string | null; status_em: string | null;
  /** Itens da solicitação. `item`/`valor` da linha guardam o resumo (1º item, total). */
  itens: ItemSolic[];
  /** Só em reembolso: para onde o Financeiro paga. */
  reembolso?: DadosReembolso | null;
}

export interface DadosReembolso {
  forma: "pix" | "conta" | "vt" | "recibo";
  tipo_doc?: "cpf" | "cnpj";
  pix_tipo?: string; pix_chave?: string;
  banco?: string; agencia?: string; conta?: string;
  titular?: string; documento?: string;
  /** Compra/Outros: dados para pagamento (opcional, "Dados para pagamento = SIM"), no mesmo formato do reembolso. */
  pagamento?: DadosPagamento | null;
}
export interface DadosPagamento { forma: "pix" | "conta"; pix_tipo?: string; pix_chave?: string; banco?: string; agencia?: string; conta?: string; titular?: string; documento?: string }

/** Valida os dados de reembolso. Obrigatório quando a categoria é reembolso. */
export function montarReembolso(categoria: string, r: unknown): { erro: string } | { dados: DadosReembolso | null } {
  const x = (r ?? {}) as Record<string, unknown>;
  const t = (k: string, max = 120) => String(x[k] ?? "").trim().slice(0, max);
  const titular = t("titular"), documento = t("documento", 30);
  const tipo_doc: "cpf" | "cnpj" = x.tipo_doc === "cnpj" ? "cnpj" : "cpf";
  const digitos = documento.replace(/\D/g, "");
  const docOk = tipo_doc === "cnpj" ? digitos.length === 14 : digitos.length === 11;
  // Todas as categorias têm recibo: CPF ou CNPJ de quem recebe (pedido da Eloiza/Débora, 09/12/2026).
  if (categoria !== "reembolso") {
    if (!docOk) return { erro: `Informe o ${tipo_doc.toUpperCase()} de quem vai receber (vai no recibo).` };
    // "Dados para pagamento" (Compra/Outros, ticket #1489): SIM → mesmos campos do reembolso; NÃO → fluxo de sempre.
    let pagamento: DadosPagamento | null = null;
    if (x.dados_pagamento === true && categoria !== "vt") {
      const p = (x.pag ?? {}) as Record<string, unknown>;
      const tp = (k: string, max = 120) => String(p[k] ?? "").trim().slice(0, max);
      const ptit = tp("titular"), pdoc = tp("documento", 30);
      if (p.forma === "conta") {
        const banco = tp("banco"), agencia = tp("agencia", 20), conta = tp("conta", 30);
        if (!banco || !agencia || !conta || !ptit) return { erro: "Dados para pagamento: preencha banco, agência, conta e o nome do titular." };
        pagamento = { forma: "conta", banco, agencia, conta, titular: ptit, documento: pdoc };
      } else {
        const pix_chave = tp("pix_chave", 140);
        if (!pix_chave || !ptit) return { erro: "Dados para pagamento: informe a chave Pix e o nome do titular." };
        pagamento = { forma: "pix", pix_tipo: tp("pix_tipo", 20) || "outra", pix_chave, titular: ptit, documento: pdoc };
      }
    }
    return { dados: { forma: "recibo", tipo_doc, titular, documento, pagamento } };
  }
  if (documento && !docOk) return { erro: `Reembolso: ${tipo_doc.toUpperCase()} do titular inválido.` };
  if (x.forma === "conta") {
    const banco = t("banco"), agencia = t("agencia", 20), conta = t("conta", 30);
    if (!banco || !agencia || !conta || !titular) return { erro: "Reembolso: preencha banco, agência, conta e o nome do titular." };
    return { dados: { forma: "conta", banco, agencia, conta, titular, documento, tipo_doc } };
  }
  const pix_chave = t("pix_chave", 140);
  if (!pix_chave) return { erro: "Reembolso: informe a chave Pix." };
  if (!titular) return { erro: "Reembolso: informe o nome do titular da chave Pix." };
  return { dados: { forma: "pix", pix_tipo: t("pix_tipo", 20) || "outra", pix_chave, titular, documento, tipo_doc } };
}

/** "Pix (CPF): 123... · titular Fulano (000...)" ou "Conta: banco · ag. · conta · titular". */
export function textoPagamento(p: DadosPagamento | null | undefined): string {
  if (!p) return "";
  const tit = `${p.titular ?? ""}${p.documento ? ` (${p.documento})` : ""}`;
  return p.forma === "conta" ? `${p.banco} · ag. ${p.agencia} · conta ${p.conta} · titular ${tit}` : `Pix (${p.pix_tipo}): ${p.pix_chave} · titular ${tit}`;
}
export function textoReembolso(d: DadosReembolso | null | undefined): string {
  if (!d) return "";
  const tit = `${d.titular ?? ""}${d.documento ? ` (${d.documento})` : ""}`;
  if (d.forma === "vt" || d.forma === "recibo") return `${(d.tipo_doc ?? "cpf").toUpperCase()}: ${d.documento ?? ""}${d.titular ? ` · ${d.titular}` : ""}${d.pagamento ? ` · Pagamento: ${textoPagamento(d.pagamento)}` : ""}`;
  return d.forma === "conta"
    ? `Conta: ${d.banco} · ag. ${d.agencia} · conta ${d.conta} · titular ${tit}`
    : `Pix (${d.pix_tipo}): ${d.pix_chave} · titular ${tit}`;
}
export interface Anexo { id: number; solicitacao_id: number; criado_em: string; criado_por: string; caminho: string; nome: string | null; tipo: string | null }
export interface Comentario { id: number; solicitacao_id: number; criado_em: string; autor: string; autor_nome: string | null; texto: string }

export function db() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Banco indisponível.");
  return createClient(url, key, { auth: { persistSession: false } });
}

export interface Quem { email: string; nome: string; gestor: boolean }

/** Pessoa logada e se é gestora (vê tudo). null = não autenticado. */
export async function quemSou(): Promise<Quem | null> {
  const user = await getCurrentUser().catch(() => null);
  const email = user?.email?.toLowerCase();
  if (!email) return null;
  const nivel = await obterNivelAcesso(email);
  const meta = (user?.user_metadata ?? {}) as Record<string, unknown>;
  const nome = String(meta.full_name ?? meta.name ?? email.split("@")[0]);
  return { email, nome, gestor: GESTORES_FINANCEIRO.includes(email) || nivel.ti || nivel.diretoria };
}

/** A pessoa pode ver esta solicitação? (gestor: todas; demais: só as próprias) */
export function podeVer(q: Quem, s: Pick<Solicitacao, "criado_por">): boolean {
  return q.gestor || s.criado_por.toLowerCase() === q.email;
}

const numero = (v: unknown): number | null => {
  const t = String(v ?? "").trim();
  if (!t) return null;
  const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : NaN;
};

/** Valida os itens vindos da tela e monta os campos de resumo (item, valor total, descrição/link quando é 1 item). */
export function montarItens(brutosIn: unknown): { erro: string } | { campos: { itens: ItemSolic[]; item: string; descricao: string | null; link: string | null; valor: number | null } } {
  const brutos = (Array.isArray(brutosIn) ? brutosIn : []).filter((x: Record<string, unknown>) => String(x?.item ?? "").trim() || String(x?.valor ?? "").trim() || String(x?.link ?? "").trim()) as Record<string, unknown>[];
  if (!brutos.length) return { erro: "Informe pelo menos um item." };
  if (brutos.length > 50) return { erro: "No máximo 50 itens por solicitação." };
  const itens: ItemSolic[] = [];
  for (const [i, x] of brutos.entries()) {
    const nome = String(x.item ?? "").trim();
    if (!nome) return { erro: `Item ${i + 1}: informe o nome.` };
    const qtd = numero(x.quantidade);
    if (qtd !== null && (Number.isNaN(qtd) || qtd <= 0)) return { erro: `Item ${i + 1}: quantidade inválida.` };
    const valor = numero(x.valor);
    if (Number.isNaN(valor)) return { erro: `Item ${i + 1}: valor inválido.` };
    const link = String(x.link ?? "").trim();
    if (link && !/^https?:\/\//i.test(link)) return { erro: `Item ${i + 1}: o link precisa começar com http:// ou https://.` };
    itens.push({ item: nome.slice(0, 200), quantidade: qtd ?? 1, valor, link: link.slice(0, 1000) || null, descricao: String(x.descricao ?? "").trim().slice(0, 5000) || null });
  }
  const temValor = itens.some((x) => x.valor !== null);
  const total = Math.round(itens.reduce((a, x) => a + (x.valor ?? 0) * x.quantidade, 0) * 100) / 100;
  return { campos: {
    itens,
    item: (itens.length > 1 ? `${itens[0].item} + ${itens.length - 1} ${itens.length === 2 ? "item" : "itens"}` : itens[0].item).slice(0, 250),
    descricao: itens.length === 1 ? itens[0].descricao : null, link: itens.length === 1 ? itens[0].link : null,
    valor: temValor ? total : null,
  } };
}

/** Quem pode editar: o gestor sempre; quem abriu, enquanto estiver Aberta. */
export function podeEditar(q: Quem, s: Pick<Solicitacao, "criado_por" | "status">): boolean {
  return q.gestor || (s.criado_por.toLowerCase() === q.email && s.status === "aberta");
}

// ------------------------------------------------------------ e-mail ao Financeiro

/** Quem recebe o aviso de nova solicitação. */
export const EMAIL_FINANCEIRO = (process.env.FIN_SOLIC_EMAIL || "debora@phdcontabil.com.br").split(/[;,]/).map((e) => e.trim()).filter(Boolean);
const REMETENTE_RESERVA = process.env.MS_REMETENTE || "tecnologia@phdcontabil.com.br";

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const brl = (v: number | null) => (v == null ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const NOME_CAT: Record<string, string> = Object.fromEntries(CATEGORIAS.map((c) => [c.id, c.nome]));

/**
 * Envia a solicitação por e-mail ao Financeiro (Débora), DE quem criou, com tudo o que está no card
 * e os anexos (até ~3 MB no total). Se o Microsoft 365 não deixar enviar pela caixa da pessoa,
 * envia pela caixa da T.I. com "responder para" a pessoa. Devolve de qual caixa saiu.
 */
export async function enviarEmailSolicitacao(id: number, siteUrl: string): Promise<{ ok: true; de: string } | { ok: false; erro: string }> {
  const { enviarEmail } = await import("@/lib/paralegal/graph");
  const { data: s } = await db().from("fin_solicitacoes").select("*").eq("id", id).maybeSingle();
  if (!s) return { ok: false, erro: "Solicitação não encontrada." };
  const sol = s as Solicitacao;
  const itens: ItemSolic[] = sol.itens?.length ? sol.itens : [{ item: sol.item, quantidade: 1, valor: sol.valor, link: sol.link, descricao: sol.descricao }];
  const { data: anx } = await db().from("fin_solic_anexos").select("*").eq("solicitacao_id", id).order("criado_em");
  const anexos: { nome: string; conteudoBase64: string; tipoMime?: string }[] = [];
  let tamanho = 0; const fora: string[] = [];
  for (const a of (anx ?? []) as Anexo[]) {
    const { data: blob } = await db().storage.from(BUCKET).download(a.caminho);
    if (!blob) continue;
    const buf = Buffer.from(await blob.arrayBuffer());
    if (tamanho + buf.length > 3 * 1024 * 1024) { fora.push(a.nome ?? "anexo"); continue; }
    tamanho += buf.length;
    anexos.push({ nome: a.nome || `anexo-${a.id}`, conteudoBase64: buf.toString("base64"), tipoMime: a.tipo || "application/octet-stream" });
  }
  const linhas = itens.map((x, i) => `
    <tr><td style="padding:6px 8px;border:1px solid #ddd">${i + 1}</td>
    <td style="padding:6px 8px;border:1px solid #ddd"><b>${esc(x.item)}</b>${x.descricao ? `<br><span style="color:#555">${esc(x.descricao).replace(/\n/g, "<br>")}</span>` : ""}${x.link ? `<br><a href="${esc(x.link)}">${esc(x.link)}</a>` : ""}</td>
    <td style="padding:6px 8px;border:1px solid #ddd;text-align:center">${x.quantidade}</td>
    <td style="padding:6px 8px;border:1px solid #ddd;text-align:right">${brl(x.valor)}</td>
    <td style="padding:6px 8px;border:1px solid #ddd;text-align:right">${x.valor == null ? "—" : brl(Math.round(x.valor * x.quantidade * 100) / 100)}</td></tr>`).join("");
  const link = `${siteUrl.replace(/\/$/, "")}/m/financeiro/solicitacoes`;
  const corpo = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#222">
    <p>Olá,</p>
    <p>Abri uma nova solicitação financeira no Núcleo Contábil. Seguem os detalhes:</p>
    <p><b>Solicitação nº:</b> ${sol.id}<br><b>Tipo:</b> ${esc(NOME_CAT[sol.categoria] ?? sol.categoria)}<br>
    <b>Solicitante:</b> ${esc(sol.criado_por_nome ?? sol.criado_por)} (${esc(sol.criado_por)})<br>
    <b>Data:</b> ${new Date(sol.criado_em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}
    ${sol.reembolso ? `<br><b>Dados para o reembolso:</b> ${esc(textoReembolso(sol.reembolso))}` : ""}</p>
    <table style="border-collapse:collapse;font-size:13px">
      <tr style="background:#f2f2f2"><th style="padding:6px 8px;border:1px solid #ddd">#</th><th style="padding:6px 8px;border:1px solid #ddd;text-align:left">Item</th><th style="padding:6px 8px;border:1px solid #ddd">Qtd.</th><th style="padding:6px 8px;border:1px solid #ddd">Valor unit.</th><th style="padding:6px 8px;border:1px solid #ddd">Subtotal</th></tr>
      ${linhas}
      <tr><td colspan="4" style="padding:6px 8px;border:1px solid #ddd;text-align:right"><b>Total</b></td><td style="padding:6px 8px;border:1px solid #ddd;text-align:right"><b>${brl(sol.valor)}</b></td></tr>
    </table>
    ${anexos.length ? `<p>Anexos: ${anexos.length} arquivo(s) neste e-mail.</p>` : ""}
    ${fora.length ? `<p>Alguns anexos são grandes e estão só no Núcleo: ${fora.map(esc).join(", ")}.</p>` : ""}
    <p>Para acompanhar, responder ou mudar a situação: <a href="${link}">${link}</a></p>
    <p>Obrigado(a)!</p></div>`;
  const assunto = `Solicitação Financeira nº ${sol.id} – ${sol.item}`;
  try {
    await enviarEmail({ remetente: sol.criado_por, para: EMAIL_FINANCEIRO, assunto, corpoHtml: corpo, anexos });
    return { ok: true, de: sol.criado_por };
  } catch {
    try {
      await enviarEmail({ remetente: REMETENTE_RESERVA, para: EMAIL_FINANCEIRO, assunto: `${assunto} (de ${sol.criado_por_nome ?? sol.criado_por})`, corpoHtml: corpo, anexos, responderPara: [sol.criado_por] });
      return { ok: true, de: REMETENTE_RESERVA };
    } catch (e) {
      return { ok: false, erro: e instanceof Error ? e.message : "Falha ao enviar o e-mail." };
    }
  }
}
