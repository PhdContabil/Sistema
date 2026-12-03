// Pessoas > Oportunidade de Emprego e Desenvolvimento: divulgação da vaga por e-mail
// (PDF anexo) para geral@. Envia uma única vez (divulgada_em); reenvio só manual.
import { supabaseAdmin } from "@/lib/societario/supabase";
import { enviarEmail } from "./notificar";
import { gerarPdfVaga, LINK_OPV, nomeArquivoVaga, type VagaPdf } from "./oportunidades-pdf";

export const EMAIL_DIVULGACAO = "geral@phdcontabil.com.br";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

export function htmlDivulgacao(v: VagaPdf): string {
  const meta = [v.area ? `Área: ${esc(v.area)}` : "", v.nivel ? `Nível: ${esc(v.nivel)}` : ""].filter(Boolean).join(" &nbsp;•&nbsp; ");
  return `<div style="font-family:Segoe UI,Arial,sans-serif;background:#f3f6fb;padding:24px">
<div style="max-width:560px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden;border:1px solid #e3e9f3">
<div style="background:#0F2D5C;color:#fff;padding:22px 28px">
<div style="font-size:11px;letter-spacing:.5px;opacity:.85">OPORTUNIDADE DE EMPREGO E DESENVOLVIMENTO</div>
<div style="font-size:22px;font-weight:700;margin-top:4px">Estamos contratando!</div></div>
<div style="padding:24px 28px;color:#1F2937;font-size:14px;line-height:1.55">
<div style="background:#EEF3FB;border-left:5px solid #1F4E9E;border-radius:8px;padding:12px 16px;margin-bottom:18px">
<div style="font-size:17px;font-weight:700">${esc(v.titulo)}</div>${meta ? `<div style="color:#6B7280;font-size:13px;margin-top:2px">${meta}</div>` : ""}</div>
<p style="margin:0 0 12px">Conhece alguém com esse perfil? Ou tem interesse? Indique um profissional ou manifeste seu interesse pelo Núcleo, em <b>Pessoas › Oportunidade de Emprego e Desenvolvimento</b>.</p>
<p style="margin:0 0 20px">Os detalhes da vaga estão no <b>PDF anexo</b>.</p>
<p style="text-align:center;margin:0 0 8px"><a href="${LINK_OPV}" style="display:inline-block;background:#1F4E9E;color:#fff;text-decoration:none;font-weight:700;padding:11px 26px;border-radius:22px">Participar agora ›</a></p>
<p style="color:#6B7280;font-size:12px;font-style:italic;margin:18px 0 0">Espaço confidencial: manifestar interesse não significa remanejamento imediato ou futuro, mas ajuda a PHD a conhecer seus interesses, habilidades e objetivos de desenvolvimento profissional.</p></div>
<div style="background:#1F4E9E;color:#fff;font-size:11px;padding:10px 28px">PHD Contábil • www.phdcontabil.com.br &nbsp;|&nbsp; Pessoas &amp; Desenvolvimento</div>
</div></div>`;
}

/** Envia o e-mail com o PDF anexo. Só para a vaga aberta. */
export async function enviarDivulgacao(v: VagaPdf, para = EMAIL_DIVULGACAO): Promise<boolean> {
  const pdf = gerarPdfVaga(v);
  return enviarEmail(para, `Oportunidade PHD: ${v.titulo}`, htmlDivulgacao(v), [
    { nome: nomeArquivoVaga(v.titulo), tipo: "application/pdf", base64: pdf.toString("base64") },
  ]);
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
