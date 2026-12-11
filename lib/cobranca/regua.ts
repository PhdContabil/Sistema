// Régua de cobrança automática (ticket #1461): decide, para cada cliente inadimplente, qual mensagem vai hoje.
//  1 boleto vencido → "primeira" (no 1º dia útil após o vencimento) e depois "lembrete" a cada N dias.
//  2 boletos       → "bloqueio" (carta de cobrança + aviso de bloqueio, 1x) e depois "lembrete" a cada N dias.
//  3+ boletos      → "encerramento" (aviso de encerramento e distrato em 15 dias, 1x) e depois "lembrete".
export type NivelRegua = "primeira" | "lembrete" | "bloqueio" | "encerramento";
export const NIVEIS: { id: NivelRegua; nome: string }[] = [
  { id: "primeira", nome: "1ª cobrança" }, { id: "lembrete", nome: "Lembrete (a cada N dias)" },
  { id: "bloqueio", nome: "2 boletos: carta + aviso de bloqueio" }, { id: "encerramento", nome: "3+ boletos: encerramento + distrato" },
];
export const TEXTOS_PADRAO: Record<NivelRegua, string> = {
  primeira: "Olá, {nome}! Aqui é do Financeiro da PHD Contábil. Identificamos que o boleto {documentos}, com vencimento em {vencimento}, no valor de {valor}, ainda está em aberto. Segue o boleto em anexo. Se já pagou, por favor desconsidere esta mensagem.",
  lembrete: "Olá, {nome}! Passando para lembrar que há {qtd} boleto(s) em aberto com a PHD Contábil, total atualizado de {valor}. Segue(m) em anexo. Qualquer dúvida, é só responder por aqui.",
  bloqueio: "Olá, {nome}. Constam {qtd} boletos em aberto com a PHD Contábil, total atualizado de {valor}. Pedimos a regularização para evitar o bloqueio dos serviços. Os boletos seguem em anexo. Se precisar negociar, responda esta mensagem.",
  encerramento: "Olá, {nome}. Constam {qtd} boletos em aberto com a PHD Contábil, total atualizado de {valor}. Sem a regularização, os serviços serão encerrados e o distrato será enviado em 15 dias. Os boletos seguem em anexo. Estamos à disposição para negociar.",
};

export interface Vencido { documento: string; vencimento: string; valor_atualizado: number; dias_atraso: number; id: string }
export interface ClienteRegua { escritorio: number; codigocliente: number; razao: string; vencidos: Vencido[] }
export interface EnvioAnterior { codigocliente: number; escritorio: number; nivel: NivelRegua; data: string; status: string }
export interface Decisao { cliente: ClienteRegua; nivel: NivelRegua; motivo: string }

const diasEntre = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

export function decidir(clientes: ClienteRegua[], envios: EnvioAnterior[], pausados: Set<string>, hoje: string, intervalo: number): Decisao[] {
  const ok = (s: string) => s === "enviado" || s === "fila";
  const out: Decisao[] = [];
  for (const c of clientes) {
    if (!c.vencidos.length || pausados.has(`${c.escritorio}-${c.codigocliente}`)) continue;
    const meus = envios.filter((e) => e.codigocliente === c.codigocliente && e.escritorio === c.escritorio && ok(e.status)).sort((a, b) => b.data.localeCompare(a.data));
    if (meus[0]?.data === hoje) continue;
    const qtd = c.vencidos.length;
    // Envios valem só desde o boleto vencido mais antigo (se o cliente pagou tudo e voltou a atrasar, a régua recomeça).
    const maisAntigo = c.vencidos.map((v) => v.vencimento.slice(0, 10)).sort()[0];
    const ciclo = meus.filter((e) => e.data >= maisAntigo);
    const ultimo = ciclo[0];
    const jaFoi = (n: NivelRegua) => ciclo.some((e) => e.nivel === n);
    if (qtd >= 3 && !jaFoi("encerramento")) { out.push({ cliente: c, nivel: "encerramento", motivo: `${qtd} boletos vencidos` }); continue; }
    if (qtd === 2 && !jaFoi("bloqueio") && !jaFoi("encerramento")) { out.push({ cliente: c, nivel: "bloqueio", motivo: "2 boletos vencidos" }); continue; }
    if (!ultimo) { out.push({ cliente: c, nivel: qtd >= 3 ? "encerramento" : qtd === 2 ? "bloqueio" : "primeira", motivo: "1º envio" }); continue; }
    if (diasEntre(ultimo.data, hoje) >= intervalo) out.push({ cliente: c, nivel: "lembrete", motivo: `último envio há ${diasEntre(ultimo.data, hoje)} dia(s)` });
  }
  return out;
}

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export function montarTexto(modelo: string, c: ClienteRegua): string {
  const total = c.vencidos.reduce((s, v) => s + v.valor_atualizado, 0);
  const antigo = [...c.vencidos].sort((a, b) => a.vencimento.localeCompare(b.vencimento))[0];
  const nome = c.razao.replace(/^\d[\d.\-/ ]+/, "").trim() || c.razao;
  return modelo.replace(/\{nome\}/g, nome).replace(/\{qtd\}/g, String(c.vencidos.length)).replace(/\{valor\}/g, brl(total))
    .replace(/\{vencimento\}/g, antigo ? antigo.vencimento.slice(0, 10).split("-").reverse().join("/") : "")
    .replace(/\{documentos\}/g, c.vencidos.map((v) => v.documento).join(", "));
}
export function diaUtil(iso: string) { const d = new Date(iso + "T12:00:00Z").getUTCDay(); return d >= 1 && d <= 5; }
