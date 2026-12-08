// Conferência MEI x Financeiro — SERVIDOR.
// Cruza a carteira do setor MEI (listaMEI) com as mensalidades MEI lançadas no Questor
// Financeiro (serviços fixos 72/102, escritório 1, sem competência final) e lista só o
// que diverge. O setor MEI (Carla) trata cada item e dá o OK da competência; o Financeiro
// só acompanha, em modo leitura. Estado em mei_conf_fin e mei_conf_fin_itens (Supabase).
import { listaMEI, q, AVULSO_SALAO, type MeiItem } from "@/lib/mei/questor-mei";

export type TipoDiv = "sem_cobranca" | "cobranca_encerrado" | "cobranca_fora_carteira" | "pagador_diferente" | "cobranca_duplicada";

export const TIPOS: Record<TipoDiv, { nome: string; explica: string }> = {
  sem_cobranca: { nome: "Ativo sem mensalidade", explica: "MEI ativo no setor, mas sem mensalidade no Financeiro." },
  cobranca_encerrado: { nome: "Encerrado ainda cobrado", explica: "MEI encerrado no setor, mas com mensalidade ativa no Financeiro." },
  cobranca_fora_carteira: { nome: "Cobrado fora da carteira", explica: "Mensalidade de MEI que não está na carteira do setor." },
  pagador_diferente: { nome: "Salão diferente", explica: "O salão do cadastro do MEI não é o cliente que paga a mensalidade." },
  cobranca_duplicada: { nome: "Mensalidade duplicada", explica: "Mais de uma mensalidade ativa do mesmo serviço para o MEI." },
};

export interface Divergencia {
  chave: string; tipo: TipoDiv; cod: number; nome: string;
  salaoCadastro: string; pagador: string; valor: number; detalhe: string;
}

interface ServFixo {
  codigoescrit: number; codigocliente: number; cliente_nome: string; codigoservicoescrit: number;
  compldescr: string | null; codigoempresa_mei: number | null; valor: number; competfinalvalid: string | null;
}

export async function calcularDivergencias(): Promise<{ divergencias: Divergencia[]; carteiraAtiva: number; cobrados: number }> {
  const [carteira, sf] = await Promise.all([listaMEI(), q("/financeiro/servicos-fixos")]);
  if (sf.status !== 200) throw new Error(`Questor /financeiro/servicos-fixos ${sf.status}`);
  // DIAGNÓSTICO TEMPORÁRIO: quais serviços fixos vigentes existem nos outros escritórios (2 e 893),
  // para descobrir os códigos da mensalidade MEI lá. Sai assim que os códigos forem confirmados.
  try {
    const todos = (sf.json.dados ?? []) as (ServFixo & { competinicialvalid?: string | null })[];
    const resumo = new Map<string, { n: number; comMei: number; ex: string[] }>();
    for (const x of todos) {
      if (x.competfinalvalid) continue;
      const k = `escrit=${x.codigoescrit} serv=${x.codigoservicoescrit}`;
      const r = resumo.get(k) ?? { n: 0, comMei: 0, ex: [] };
      r.n++; if (x.codigoempresa_mei) r.comMei++;
      if (r.ex.length < 3) r.ex.push(`${x.codigocliente}-${String(x.cliente_nome).slice(0, 25)} | ${String(x.compldescr ?? "").slice(0, 30)} | mei=${x.codigoempresa_mei ?? "-"}`);
      resumo.set(k, r);
    }
    for (const esc of [2, 893]) {
      const t = await q("/financeiro/servicos-fixos", { codigoescrit: esc });
      const d = (t.json?.dados ?? []) as ServFixo[];
      const rs = new Map<number, { n: number; comMei: number; ex: string[] }>();
      for (const x of d) {
        if (x.competfinalvalid) continue;
        const r = rs.get(x.codigoservicoescrit) ?? { n: 0, comMei: 0, ex: [] };
        r.n++; if (x.codigoempresa_mei) r.comMei++;
        if (r.ex.length < 3) r.ex.push(`${x.codigocliente}-${String(x.cliente_nome).slice(0, 25)} | ${String(x.compldescr ?? "").slice(0, 30)} | mei=${x.codigoempresa_mei ?? "-"} | R$${x.valor}`);
        rs.set(x.codigoservicoescrit, r);
      }
      for (const [serv, r] of [...rs].sort((a, b) => b[1].comMei - a[1].comMei || b[1].n - a[1].n).slice(0, 15)) {
        console.log(`[diag-mei-fin3] escrit=${esc} serv=${serv} vigentes=${r.n} comMei=${r.comMei} :: ${r.ex.join(" || ")}`);
      }
    }
    console.log("[diag-mei-fin] total", todos.length, "escritorios", [...new Set(todos.map((x) => x.codigoescrit))].join(","));
    for (const [k, r] of [...resumo].sort((a, b) => b[1].comMei - a[1].comMei).slice(0, 40)) {
      console.log(`[diag-mei-fin] ${k} vigentes=${r.n} comMei=${r.comMei} :: ${r.ex.join(" || ")}`);
    }
  } catch { /* só diagnóstico */ }
  const servicos = ((sf.json.dados ?? []) as ServFixo[]).filter(
    (x) => x.codigoempresa_mei && !x.competfinalvalid && x.codigoescrit === 1 && [72, 102].includes(x.codigoservicoescrit),
  );
  const porMei = new Map<number, ServFixo[]>();
  for (const s of servicos) porMei.set(s.codigoempresa_mei!, [...(porMei.get(s.codigoempresa_mei!) ?? []), s]);
  const meis = new Map<number, MeiItem>(carteira.map((m) => [m.cod, m]));
  const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const out: Divergencia[] = [];
  const add = (tipo: TipoDiv, m: MeiItem | undefined, cod: number, s: ServFixo | undefined, detalhe: string, extra = "") =>
    out.push({
      chave: `${tipo}:${cod}${extra}`, tipo, cod, nome: m?.razao || s?.compldescr?.replace(/^\d+\s*-\s*/, "") || String(cod),
      salaoCadastro: m ? (m.salao || "—") : "—", pagador: s ? `${s.codigocliente} - ${s.cliente_nome}` : "—",
      valor: s ? Math.round((+s.valor || 0) * 100) / 100 : 0, detalhe,
    });

  for (const m of carteira) {
    const cob = porMei.get(m.cod) ?? [];
    if (m.ativo && !cob.length) add("sem_cobranca", m, m.cod, undefined, "Nenhuma mensalidade ativa (serviço 72/102) no Financeiro.");
    if (!m.ativo && cob.length)
      for (const s of cob) add("cobranca_encerrado", m, m.cod, s, `Encerrado em ${String(m.fim ?? "").slice(0, 10).split("-").reverse().join("/")}; ainda cobra ${brl(+s.valor || 0)}.`, `:${s.codigoservicoescrit}:${s.codigocliente}`);
    if (m.ativo && cob.length) {
      const avulso = !m.salaoCod || m.salaoCod === AVULSO_SALAO;
      for (const s of cob) {
        // Paga o salão do cadastro, ou o próprio MEI (cliente financeiro dele): os dois valem.
        const pagadorOk = avulso || s.codigocliente === m.salaoCod || (!!m.codigocliente && s.codigocliente === m.codigocliente);
        if (!pagadorOk) add("pagador_diferente", m, m.cod, s, `Cadastro: salão ${m.salaoCod} - ${m.salao}. Cobrança no cliente ${s.codigocliente}.`, `:${s.codigocliente}`);
      }
      const porServ = new Map<number, number>();
      for (const s of cob) porServ.set(s.codigoservicoescrit, (porServ.get(s.codigoservicoescrit) ?? 0) + 1);
      for (const [serv, n] of porServ) if (n > 1) add("cobranca_duplicada", m, m.cod, cob.find((s) => s.codigoservicoescrit === serv), `${n} mensalidades ativas do serviço ${serv}.`, `:${serv}`);
    }
  }
  for (const [cod, cob] of porMei) if (!meis.has(cod))
    for (const s of cob) add("cobranca_fora_carteira", undefined, cod, s, `Código ${cod} não está na carteira MEI.`, `:${s.codigoservicoescrit}:${s.codigocliente}`);

  out.sort((a, b) => a.tipo.localeCompare(b.tipo) || a.nome.localeCompare(b.nome));
  return { divergencias: out, carteiraAtiva: carteira.filter((m) => m.ativo).length, cobrados: porMei.size };
}
