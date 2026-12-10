// Pessoas > Oportunidade de Emprego e Desenvolvimento: divulgação da vaga por e-mail
// (PDF anexo) para geral@. Envia uma única vez (divulgada_em); reenvio só manual.
import { supabaseAdmin } from "@/lib/societario/supabase";
import { enviarEmail } from "./notificar";
import { CONTATO_EMAIL, CONTATO_FONE, gerarPdfVaga, infoVaga, nomeArquivoVaga, type VagaPdf } from "./oportunidades-pdf";

export const EMAIL_DIVULGACAO = "geral@phdcontabil.com.br";
const SITE = (process.env.NEXT_PUBLIC_SITE_URL || "https://system-contabilidade.vercel.app").replace(/\/$/, "");

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

/** Informações da vaga (rótulo: valor) e benefícios em 2 colunas — tabelas simples p/ Outlook. */
function blocoInfo(v: VagaPdf, F: string): string {
  const info = infoVaga(v);
  const ben = (v.beneficios ?? []).map((b) => b.trim()).filter(Boolean);
  let h = "";
  if (info.length) {
    h += `<tr><td style="padding:18px 32px 0;${F}">
<div style="color:#1F4E9E;font-size:13px;font-weight:bold;letter-spacing:.5px;margin-bottom:8px">INFORMAÇÕES DA VAGA</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${info.map(([, r, val]) =>
      `<tr><td width="170" style="width:170px;padding:3px 0;color:#0F2D5C;font-size:14px;font-weight:bold;vertical-align:top;${F}">${esc(r)}:</td><td style="padding:3px 0;color:#1F2937;font-size:14px;${F}">${esc(val)}</td></tr>`).join("")}</table></td></tr>`;
  }
  if (ben.length) {
    const obs = (v.beneficios_obs ?? "").trim();
    const linhas: string[] = [];
    for (let i = 0; i < ben.length; i += 2) {
      const c = (b?: string) => `<td width="50%" style="width:50%;padding:3px 8px 3px 0;color:#1F2937;font-size:14px;vertical-align:top;${F}">${b ? `<span style="color:#1F4E9E">&#10003;</span>&nbsp; ${esc(b)}` : "&nbsp;"}</td>`;
      linhas.push(`<tr>${c(ben[i])}${c(ben[i + 1])}</tr>`);
    }
    h += `<tr><td style="padding:16px 32px 0">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#EEF3FB" style="background:#EEF3FB"><tr><td style="padding:14px 18px;${F}">
<div style="color:#0F2D5C;font-size:15px;font-weight:bold">Benefícios</div>${obs ? `<div style="color:#6B7280;font-size:12px;font-style:italic;margin-top:2px">${esc(obs.replace(/\.?$/, "."))}</div>` : ""}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:8px">${linhas.join("")}</table></td></tr></table></td></tr>`;
  }
  return h;
}

export function htmlDivulgacao(v: VagaPdf & { id?: string; surpresa?: boolean | null }): string {
  const meta = [v.area ? `Área: ${esc(v.area)}` : "", v.nivel ? `Nível: ${esc(v.nivel)}` : ""].filter(Boolean).join(" &nbsp;•&nbsp; ");
  const F = "font-family:Segoe UI,Arial,sans-serif";
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#F3F6FB" style="background:#F3F6FB"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="#FFFFFF" style="width:600px;max-width:600px;background:#FFFFFF;border:1px solid #E3E9F3">
<tr><td bgcolor="#0F2D5C" style="background:#0F2D5C;padding:26px 32px;${F}">
<div style="color:#BFD0EE;font-size:11px;letter-spacing:1px">OPORTUNIDADE DE EMPREGO E DESENVOLVIMENTO</div>
<div style="color:#FFFFFF;font-size:26px;font-weight:bold;margin-top:6px">Estamos contratando!</div></td></tr>
<tr><td style="padding:26px 32px 8px;${F}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td width="6" bgcolor="#1F4E9E" style="background:#1F4E9E;width:6px">&nbsp;</td>
<td bgcolor="#EEF3FB" style="background:#EEF3FB;padding:14px 18px;${F}">
<div style="color:#1F2937;font-size:19px;font-weight:bold">${esc(v.titulo)}</div>${meta ? `<div style="color:#6B7280;font-size:13px;margin-top:4px">${meta}</div>` : ""}</td></tr></table></td></tr>
${blocoInfo(v, F)}<tr><td style="padding:14px 32px 0;color:#1F2937;font-size:15px;line-height:23px;${F}">
<p style="margin:0">Os detalhes da vaga estão no <b>PDF anexo</b>.</p></td></tr>${v.surpresa && v.id ? `<tr><td align="center" style="padding:22px 32px 0;${F}">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="#D92D20" style="background:#D92D20;border-radius:6px">
<a href="${SITE}/m/pessoas/oportunidades?vaga=${encodeURIComponent(v.id)}" style="display:inline-block;padding:14px 30px;color:#FFFFFF;font-size:16px;font-weight:bold;text-decoration:none;${F}">Ver vaga no Núcleo &rsaquo;</a></td></tr></table>
<div style="color:#D92D20;font-size:12px;font-weight:bold;margin-top:8px">Vagas limitadas. Corra!</div></td></tr>` : ""}
<tr><td style="padding:22px 32px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#F7F9FD" style="background:#F7F9FD;border:1px solid #1F4E9E"><tr><td style="padding:16px 20px;${F}">
<div style="color:#0F2D5C;font-size:16px;font-weight:bold;margin-bottom:10px">Interessou? Indique alguém ou fale com a gente:</div>
<div style="color:#1F2937;font-size:14px;line-height:22px"><span style="color:#6B7280">E-mail:</span> <a href="mailto:${CONTATO_EMAIL}" style="color:#1F4E9E;font-weight:bold;text-decoration:none">${CONTATO_EMAIL}</a><br>
<span style="color:#6B7280">WhatsApp:</span> <b>${CONTATO_FONE}</b></div></td></tr></table></td></tr>
<tr><td bgcolor="#1F4E9E" style="background:#1F4E9E;padding:12px 32px;color:#FFFFFF;font-size:11px;${F}">PHD Contábil &bull; <a href="https://www.phdcontabil.com.br" style="color:#FFFFFF;text-decoration:none">www.phdcontabil.com.br</a> &nbsp;|&nbsp; Pessoas &amp; Desenvolvimento</td></tr>
</table></td></tr></table>`;
}

/** Envia o e-mail com o PDF anexo. Só para a vaga aberta. */
export async function enviarDivulgacao(v: VagaPdf & { id?: string; surpresa?: boolean | null }, para = EMAIL_DIVULGACAO): Promise<boolean> {
  const pdf = gerarPdfVaga(v);
  return enviarEmail(para, `Oportunidade PHD: ${v.titulo}`, htmlDivulgacao(v), [
    { nome: nomeArquivoVaga(v.titulo), tipo: "application/pdf", base64: pdf.toString("base64") },
  ], { urgente: !!v.surpresa });
}

/**
 * Divulga a vaga para geral@ e registra divulgada_em (ou o erro).
 * `forcar` = reenvio manual (ignora divulgada_em). Nunca divulga vaga confidencial ou fechada.
 */
export async function divulgarVaga(id: string, forcar = false): Promise<{ ok: boolean; erro?: string }> {
  const sb = supabaseAdmin();
  const { data: v } = await sb.from("opv_vagas").select("*").eq("id", id).maybeSingle();
  if (!v) return { ok: false, erro: "Vaga não encontrada." };
  if (v.confidencial !== false) return { ok: false, erro: "Vaga confidencial: não é divulgada." };
  if (!v.aberta) return { ok: false, erro: "Só vagas abertas são divulgadas." };
  if (v.divulgada_em && !forcar) return { ok: true };
  let ok = false, erro = "Falha ao enviar o e-mail (ver log de notificações).";
  try { ok = await enviarDivulgacao(v); } catch (e) { erro = e instanceof Error ? e.message : "erro"; }
  await sb.from("opv_vagas").update(ok
    ? { divulgada_em: new Date().toISOString(), divulgacao_erro: null }
    : { divulgacao_erro: erro.slice(0, 300) }).eq("id", id);
  return ok ? { ok } : { ok, erro };
}
