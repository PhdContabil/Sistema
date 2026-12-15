// Regras puras do agendador do PDF oficial + Zen (sem banco), para testar.

/**
 * Espera mínima antes de tentar de novo: 30 min, crescendo 30 min a cada 10 tentativas, no máximo 6 h.
 * Depois de 40 tentativas (nota "teimosa", em geral o DANFSe do Portal fora do ar), 1 vez por dia. Nunca desiste.
 */
export function esperaMs(tentativas: number): number {
  if (!tentativas) return 0;
  if (tentativas >= 40) return 24 * 60 * 60_000;
  const passos = Math.floor(tentativas / 10) + 1;
  return Math.min(6 * 60, passos * 30) * 60_000;
}

export function elegivel(n: { pdf_tentativas?: number | null; pdf_ultima_tentativa?: string | null }, agora = Date.now()): boolean {
  if (!n.pdf_ultima_tentativa) return true;
  return agora - new Date(n.pdf_ultima_tentativa).getTime() >= esperaMs(n.pdf_tentativas ?? 0);
}

/** Motivo agrupado, legível, a partir do erro do Portal ou do Zen. */
export function motivoAgrupado(pdfErro: string | null | undefined, zenErro: string | null | undefined, falta?: "PDF" | "XML"): string {
  if (zenErro) {
    if (/cliente n[aã]o cadastrado/i.test(zenErro)) return "Zen: cliente não cadastrado";
    return "Zen: " + zenErro.replace(/\s+/g, " ").slice(0, 60);
  }
  const e = pdfErro ?? "";
  if (!e) return falta === "XML" ? "Falta enviar o XML (PDF já no Zen)" : falta === "PDF" ? "Ainda não enviado ao Zen" : "Ainda não tentado";
  const http = /HTTP (\d{3})/.exec(e)?.[1];
  if (http === "503" || http === "502" || http === "504") return `Portal Nacional (ADN) fora do ar — HTTP ${http}`;
  if (http === "404") return "Portal: DANFSe não encontrado (HTTP 404)";
  if (http === "401" || http === "403") return `Portal recusou o certificado (HTTP ${http})`;
  if (http) return `Portal: HTTP ${http}`;
  if (/tempo esgotado|timeout/i.test(e)) return "Portal sem resposta (tempo esgotado)";
  if (/ECONNRESET|socket|ENOTFOUND|ECONNREFUSED/i.test(e)) return "Portal: conexão caiu";
  if (/certificado/i.test(e)) return "Certificado A1: " + e.slice(0, 50);
  return e.replace(/\s+/g, " ").slice(0, 60);
}

/** Próxima rodada automática (pg_cron "0 * * * *"): a próxima hora cheia. */
export function proximaRodada(agora = new Date()): Date {
  const d = new Date(agora);
  d.setUTCMinutes(0, 0, 0);
  d.setUTCHours(d.getUTCHours() + 1);
  return d;
}

/** Roda `fn` sobre os itens com no máximo `conc` ao mesmo tempo, sem começar novos depois de `ate`. */
export async function emPool<T>(itens: T[], conc: number, ate: number, fn: (t: T) => Promise<void>): Promise<number> {
  let i = 0, iniciados = 0;
  const trab = async () => {
    while (i < itens.length && Date.now() < ate) { const t = itens[i++]; iniciados++; await fn(t); }
  };
  await Promise.all(Array.from({ length: Math.max(1, conc) }, trab));
  return iniciados;
}
