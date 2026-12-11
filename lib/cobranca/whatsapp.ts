// Envio de WhatsApp pela Evolution API (gratuita, instalada no servidor da API do Questor).
// Env: EVOLUTION_URL (ex.: https://phdfibra.dyndns.org/whatsapp), EVOLUTION_APIKEY, EVOLUTION_INSTANCIA (ex.: financeiro).
const URL_ = () => (process.env.EVOLUTION_URL ?? "").replace(/\/$/, "");
const KEY = () => process.env.EVOLUTION_APIKEY ?? "";
const INST = () => process.env.EVOLUTION_INSTANCIA ?? "financeiro";
export const whatsappConfigurado = () => !!(URL_() && KEY());

/** Normaliza para 55 + DDD + número (celular com 9 dígitos). Devolve null se não for celular brasileiro válido. */
export function normalizarCelular(bruto: string | null | undefined, ddd?: string | null): string | null {
  let d = String(bruto ?? "").replace(/\D/g, "");
  if (!d) return null;
  if (d.startsWith("55") && d.length >= 12) d = d.slice(2);
  if (d.startsWith("0")) d = d.replace(/^0+/, "");
  if (d.length === 8 || d.length === 9) { const dd = String(ddd ?? "").replace(/\D/g, ""); if (dd.length !== 2) return null; d = dd + d; }
  if (d.length === 10 && /^[6-9]/.test(d.slice(2))) d = d.slice(0, 2) + "9" + d.slice(2); // celular antigo sem o 9
  if (d.length !== 11 || d[2] !== "9") return null; // só celular
  return "55" + d;
}

async function chamar(path: string, corpo: unknown) {
  const r = await fetch(`${URL_()}${path}/${encodeURIComponent(INST())}`, { method: "POST", headers: { apikey: KEY(), "Content-Type": "application/json" }, body: JSON.stringify(corpo), cache: "no-store" });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`WhatsApp ${r.status}: ${JSON.stringify(j)?.slice(0, 200)}`);
  return j as { key?: { id?: string } } | null;
}
export async function enviarTexto(numero: string, texto: string) {
  const j = await chamar("/message/sendText", { number: numero, text: texto, delay: 1200 });
  return j?.key?.id ?? null;
}
export async function enviarPdf(numero: string, base64: string, nome: string, legenda?: string) {
  const j = await chamar("/message/sendMedia", { number: numero, mediatype: "document", mimetype: "application/pdf", media: base64, fileName: nome, caption: legenda ?? "" });
  return j?.key?.id ?? null;
}
/** Estado da conexão (open = conectado). */
export async function estadoConexao(): Promise<string> {
  if (!whatsappConfigurado()) return "nao_configurado";
  const r = await fetch(`${URL_()}/instance/connectionState/${encodeURIComponent(INST())}`, { headers: { apikey: KEY() }, cache: "no-store" }).catch(() => null);
  if (!r?.ok) return "offline";
  const j = (await r.json().catch(() => ({}))) as { instance?: { state?: string }; state?: string };
  return j.instance?.state ?? j.state ?? "desconhecido";
}

/** QR Code para conectar o celular (base64 da imagem), quando a instância não está conectada. */
export async function qrCode(): Promise<string | null> {
  const r = await fetch(`${URL_()}/instance/connect/${encodeURIComponent(INST())}`, { headers: { apikey: KEY() }, cache: "no-store" }).catch(() => null);
  if (!r?.ok) return null;
  const j = (await r.json().catch(() => ({}))) as { base64?: string };
  return j.base64 ?? null;
}

/** Confere quais números têm WhatsApp. Devolve { numero: true/false }. */
export async function temWhatsapp(numeros: string[]): Promise<Record<string, boolean>> {
  if (!numeros.length) return {};
  const r = await fetch(`${URL_()}/chat/whatsappNumbers/${encodeURIComponent(INST())}`, { method: "POST", headers: { apikey: KEY(), "Content-Type": "application/json" }, body: JSON.stringify({ numbers: numeros }), cache: "no-store" });
  const j = (await r.json().catch(() => [])) as { exists?: boolean; number?: string; jid?: string }[];
  const out: Record<string, boolean> = {};
  for (const x of Array.isArray(j) ? j : []) { const n = String(x.number ?? x.jid ?? "").replace(/\D/g, ""); if (n) out[n] = !!x.exists; }
  return out;
}
/** Contatos salvos no WhatsApp do Financeiro (nome + número), para vincular a clientes. */
export async function contatosWhatsapp(): Promise<{ nome: string; numero: string }[]> {
  const r = await fetch(`${URL_()}/chat/findContacts/${encodeURIComponent(INST())}`, { method: "POST", headers: { apikey: KEY(), "Content-Type": "application/json" }, body: JSON.stringify({ where: {} }), cache: "no-store" }).catch(() => null);
  if (!r?.ok) return [];
  const j = (await r.json().catch(() => [])) as { remoteJid?: string; id?: string; pushName?: string; name?: string }[];
  return (Array.isArray(j) ? j : []).map((c) => ({ nome: String(c.pushName ?? c.name ?? ""), numero: String(c.remoteJid ?? c.id ?? "").split("@")[0] }))
    .filter((c) => /^55\d{10,11}$/.test(c.numero));
}
