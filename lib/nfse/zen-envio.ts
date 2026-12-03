// Regras puras (sem banco/rede) do envio da NFS-e ao Questor Zen, para testar.
//
// Garantia contra duplicado: antes de cada POST /documentos gravamos a marcação
// "em envio" (zen_pdf_envio_em / zen_xml_envio_em). Se o id do documento não
// voltar gravado (função cortada, tempo esgotado, conexão caída), a marcação
// fica e a parte vira "a conferir": nada automático reenvia — só a ação manual
// na tela ("Conferi: não chegou, reenviar" / "Conferi: chegou").

export type ParteZen = { id: string | null | undefined; envioEm: string | null | undefined; erro?: string | null };
export type Decisao = "pronto" | "enviar" | "a_conferir";

/** Marcações antigas (commit 4d5190c) guardadas no texto do erro do XML. */
const LEGADO = /^(ENVIANDO |Envio do XML interrompido)/;

export function decidirEnvio(p: ParteZen, opts: { reenviarConferido?: boolean } = {}): Decisao {
  if (p.id) return "pronto";
  const marcado = !!p.envioEm || LEGADO.test(p.erro ?? "");
  if (marcado && !opts.reenviarConferido) return "a_conferir";
  return "enviar";
}

/** Não começa um envio ao Zen se faltar menos que isto para o fim da função (60 s na Vercel). */
export const MIN_PARA_ENVIAR_MS = 25_000;
/** Trava por nota: bem maior que a maior duração possível de uma função (60 s). */
export const LOCK_ZEN_MS = 15 * 60_000;

export function podeComecarEnvio(prazo: number, agora = Date.now()): boolean {
  return prazo - agora >= MIN_PARA_ENVIAR_MS;
}

/** Timeout do fetch ao Zen: termina com folga antes do prazo da função. */
export function timeoutEnvio(prazo: number, agora = Date.now(), folga = 8_000, teto = 40_000): number {
  return Math.max(0, Math.min(teto, prazo - agora - folga));
}

/**
 * O Zen recusou COM CERTEZA (resposta 4xx da aplicação, ex.: cliente sem permissão):
 * o documento não foi criado, então a marcação pode ser limpa. Tempo esgotado,
 * conexão caída, 5xx ou resposta estranha = incerto → fica "a conferir".
 */
export function recusaDefinitiva(status: number | undefined): boolean {
  return status != null && status >= 400 && status < 500 && status !== 408;
}

/** Notas da lista com alguma parte "a conferir" no Zen. */
export function aConferir(n: { zen_documento_id?: string | null; zen_pdf_envio_em?: string | null; zen_erro?: string | null;
  zen_xml_documento_id?: string | null; zen_xml_envio_em?: string | null; zen_xml_erro?: string | null }): { pdf: boolean; xml: boolean } {
  return {
    pdf: decidirEnvio({ id: n.zen_documento_id, envioEm: n.zen_pdf_envio_em }) === "a_conferir",
    xml: decidirEnvio({ id: n.zen_xml_documento_id, envioEm: n.zen_xml_envio_em, erro: n.zen_xml_erro }) === "a_conferir",
  };
}

/**
 * Procura, na resposta de "Consultar Documentos" do Zen (POST /pegardocsedocqnet),
 * um documento com o mesmo título E o mesmo cliente. Leitura tolerante do formato
 * (a doc do Postman não traz exemplo de resposta); sem cliente identificável não casa.
 */
export function acharDocumento(resposta: unknown, titulo: string, codigoCliente: string): string | null {
  const lista: unknown[] = Array.isArray(resposta) ? resposta
    : resposta && typeof resposta === "object" ? (Object.values(resposta as Record<string, unknown>).find(Array.isArray) as unknown[] | undefined) ?? [] : [];
  const txt = (v: unknown) => (v == null ? "" : String(v)).trim();
  for (const d of lista) {
    if (!d || typeof d !== "object") continue;
    const o = d as Record<string, unknown>;
    if (o.Cancelado === true || o.cancelado === true) continue;
    const t = txt(o.Titulo ?? o.titulo ?? o.Title);
    const cli = o.Cliente && typeof o.Cliente === "object" ? (o.Cliente as Record<string, unknown>).Codigo ?? (o.Cliente as Record<string, unknown>).CodigoCliente : undefined;
    const c = txt(o.CodigoCliente ?? o.IdCliente ?? o.ClienteId ?? o.codigoCliente ?? cli);
    const id = txt(o.Id ?? o._id ?? o.IdDocumento ?? o.CodigoDocumento ?? o.Codigo ?? o.id);
    if (t && c && id && t === titulo.trim() && c === codigoCliente.trim()) return id;
  }
  return null;
}
