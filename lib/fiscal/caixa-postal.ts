import crypto from "node:crypto";
import { supabaseAdmin } from "@/lib/societario/supabase";

// Caixa Postal (DEC) do Questor Novo Zen. O Zen manda cada mensagem para o
// webhook /api/webhooks/zen/caixa-postal (Administração > Definições do Sistema >
// Integrações > Webhooks > Caixa Postal) quando ela é inserida ou editada.
// Doc: docs.questor.com.br/pt-br/Produtos/Questor_NovoZen/sincronizacoes-integracoes/documentacao-api/webhooks-cax-postal

export interface MensagemDec {
  id_documento: number;
  cnpj: string | null;
  empresa: string | null;
  id_empresa_zen: number | null;
  domicilio: string | null;
  subpasta: string | null;
  assunto: string | null;
  status: string | null;
  lido: boolean | null;
  relevante: boolean | null;
  enviada_em: string | null;
  exibida_ate: string | null;
  link: string | null;
  protocolo: string | null;
  tags: string[] | null;
  tipo_movimento: number | null;
  criado_zen: string | null;
  setor: string | null;
  recebido_em: string;
  atualizado_em: string;
}

const TABELA = "dec_mensagens";

/** Token do webhook: o Zen pode mandar em Authorization (Bearer), em um header "token" ou na URL (?token=). */
export function tokenValido(req: Request): boolean {
  const esperado = process.env.ZEN_WEBHOOK_TOKEN?.trim();
  if (!esperado) return false;
  const h = req.headers;
  const candidatos = [
    h.get("authorization")?.replace(/^Bearer\s+/i, ""),
    h.get("token"),
    h.get("x-token"),
    h.get("x-api-key"),
    h.get("x-webhook-token"),
    new URL(req.url).searchParams.get("token"),
  ];
  return candidatos.some((c) => {
    if (!c) return false;
    const a = Buffer.from(c.trim());
    const b = Buffer.from(esperado);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  });
}

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
const txt = (v: unknown): string | null => (v === null || v === undefined || v === "" ? null : String(v));
const num = (v: unknown): number | null => (v === null || v === undefined || v === "" || isNaN(Number(v)) ? null : Number(v));
const bool = (v: unknown): boolean | null => (typeof v === "boolean" ? v : v === "true" ? true : v === "false" ? false : null);
const data = (v: unknown): string | null => {
  const s = txt(v);
  return s && !isNaN(Date.parse(s)) ? s : null;
};

/** Converte um envio do Zen em linha da tabela. O envio pode vir sozinho ou numa lista. */
export function converter(p: Json): Omit<MensagemDec, "setor" | "recebido_em" | "atualizado_em"> & { payload: Json } | null {
  const id = num(p.IdCodigoDocumento);
  if (id === null) return null;
  const m = obj(p.Mensagem);
  const at = obj(p.Atributos);
  const dest = Array.isArray(p.Destinatarios) ? obj(p.Destinatarios[0]) : {};
  const status = txt(p.Status);
  const lido = bool(m.Lido) ?? (status ? /\bLIDA\b/.test(status) && !/N[ÃA]O LIDA/.test(status) : null);
  return {
    id_documento: id,
    cnpj: txt(dest.CnpjEmpresa)?.replace(/\D/g, "") || null,
    empresa: txt(dest.NomeEmpresa),
    id_empresa_zen: num(dest.IdEmpresa),
    domicilio: txt(p.PastaPrincipal)?.replace(/^Caixa Postal:\s*/i, "") || txt(p.Assunto),
    subpasta: txt(p.Subpasta),
    assunto: txt(m.Assunto),
    status,
    lido,
    relevante: bool(m.Relevante),
    enviada_em: data(m.EnviadaEm),
    exibida_ate: data(m.ExibidaAte),
    link: txt(m.Link),
    protocolo: txt(at.Protocolo),
    tags: Array.isArray(at.Tags) ? at.Tags.map(String) : null,
    tipo_movimento: num(p.TipoMovimento),
    criado_zen: data(p.DataCriacao),
    payload: p,
  };
}

/** Grava (ou atualiza, se a mensagem já existe) os envios recebidos. Devolve quantas foram gravadas e ignoradas. */
export async function gravar(corpo: unknown): Promise<{ gravadas: number; ignoradas: number }> {
  const lista = Array.isArray(corpo) ? corpo : [corpo];
  const linhas = lista.map((x) => converter(obj(x))).filter((x): x is NonNullable<typeof x> => !!x);
  if (linhas.length) {
    const agora = new Date().toISOString();
    const { error } = await supabaseAdmin()
      .from(TABELA)
      .upsert(linhas.map((l) => ({ ...l, atualizado_em: agora })), { onConflict: "id_documento" });
    if (error) throw new Error(error.message);
  }
  return { gravadas: linhas.length, ignoradas: lista.length - linhas.length };
}

export interface FiltroDec {
  cliente?: string;
  de?: string;
  ate?: string;
  domicilio?: string;
  assunto?: string;
  lido?: "sim" | "nao";
  relevante?: "sim" | "nao";
  limite?: number;
  pagina?: number;
}

export async function listar(f: FiltroDec): Promise<{ itens: MensagemDec[]; total: number; domicilios: string[] }> {
  const sb = supabaseAdmin();
  const limite = Math.min(Math.max(f.limite ?? 100, 1), 500);
  const pagina = Math.max(f.pagina ?? 1, 1);
  let q = sb
    .from(TABELA)
    .select("id_documento,cnpj,empresa,id_empresa_zen,domicilio,subpasta,assunto,status,lido,relevante,enviada_em,exibida_ate,link,protocolo,tags,tipo_movimento,criado_zen,setor,recebido_em,atualizado_em", { count: "exact" })
    .order("enviada_em", { ascending: false, nullsFirst: false })
    .range((pagina - 1) * limite, pagina * limite - 1);
  const cli = f.cliente?.trim();
  if (cli) {
    const dig = cli.replace(/\D/g, "");
    const termo = cli.replace(/[%,()]/g, " ");
    q = dig.length >= 4 ? q.or(`cnpj.like.%${dig}%,empresa.ilike.%${termo}%`) : q.ilike("empresa", `%${termo}%`);
  }
  if (f.assunto?.trim()) q = q.ilike("assunto", `%${f.assunto.trim().replace(/[%]/g, " ")}%`);
  if (f.de) q = q.gte("enviada_em", f.de);
  if (f.ate) q = q.lte("enviada_em", `${f.ate}T23:59:59`);
  if (f.domicilio) q = q.eq("domicilio", f.domicilio);
  if (f.lido) q = q.eq("lido", f.lido === "sim");
  if (f.relevante) q = q.eq("relevante", f.relevante === "sim");
  const { data: itens, count, error } = await q;
  if (error) throw new Error(error.message);

  const { data: doms } = await sb.from(TABELA).select("domicilio").not("domicilio", "is", null).limit(5000);
  const domicilios = Array.from(new Set((doms ?? []).map((d) => String(d.domicilio)))).sort();
  return { itens: (itens ?? []) as MensagemDec[], total: count ?? 0, domicilios };
}
