// Conferência MEI x Financeiro — SERVIDOR.
// Cruza a carteira do setor MEI (listaMEI) com as mensalidades MEI lançadas no Questor
// Financeiro (serviços fixos 72/102 dos escritórios 1, 2 e 893, sem competência final) e lista só o
// que diverge. O setor MEI (Carla) trata cada item e dá o OK da competência; o Financeiro
// só acompanha, em modo leitura. Estado em mei_conf_fin e mei_conf_fin_itens (Supabase).
import { listaMEI, mensalidadesMei, clientesDoProprioMei, AVULSO_SALAO, ESCRITORIOS_MEI, type MeiItem, type MensalidadeMei } from "@/lib/mei/questor-mei";

export type TipoDiv = "sem_cobranca" | "cobranca_encerrado" | "cobranca_fora_carteira" | "pagador_diferente" | "cobranca_duplicada";

export const TIPOS: Record<TipoDiv, { nome: string; explica: string }> = {
  sem_cobranca: { nome: "Ativo sem mensalidade", explica: "MEI ativo no setor, mas sem mensalidade no Financeiro." },
  cobranca_encerrado: { nome: "Encerrado ainda cobrado", explica: "MEI encerrado no setor, mas com mensalidade ativa no Financeiro." },
  cobranca_fora_carteira: { nome: "Cobrado fora da carteira", explica: "Mensalidade de MEI que não está na carteira do setor." },
  pagador_diferente: { nome: "Salão diferente", explica: "O salão do cadastro do MEI não é o cliente que paga a mensalidade." },
  cobranca_duplicada: { nome: "Mensalidade duplicada", explica: "Mais de uma mensalidade ativa (serviço 72 ou 102, em qualquer escritório) para o MEI." },
};

export interface Divergencia {
  chave: string; tipo: TipoDiv; cod: number; nome: string;
  salaoCadastro: string; pagador: string; valor: number; detalhe: string;
}

type ServFixo = MensalidadeMei;

export async function calcularDivergencias(): Promise<{ divergencias: Divergencia[]; carteiraAtiva: number; cobrados: number }> {
  const carteira = await listaMEI();
  const meiPorCliente = clientesDoProprioMei(carteira);
  const { dados: servicos, falhas } = await mensalidadesMei(meiPorCliente, new Set(carteira.map((m) => m.cod)));
  if (falhas.length === Object.keys(ESCRITORIOS_MEI).length) throw new Error(`Questor /financeiro/servicos-fixos sem resposta: ${falhas.join(", ")}`);
  if (falhas.length) throw new Error(`Não consegui ler as mensalidades de: ${falhas.join(", ")}. Tente atualizar de novo.`);
  const porMei = new Map<number, ServFixo[]>();
  for (const s of servicos) porMei.set(s.codigoempresa_mei!, [...(porMei.get(s.codigoempresa_mei!) ?? []), s]);
  const meis = new Map<number, MeiItem>(carteira.map((m) => [m.cod, m]));
  const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const out: Divergencia[] = [];
  const add = (tipo: TipoDiv, m: MeiItem | undefined, cod: number, s: ServFixo | undefined, detalhe: string, extra = "") =>
    out.push({
      chave: `${tipo}:${cod}${extra}`, tipo, cod, nome: m?.razao || s?.compldescr?.replace(/^\s*(?:\[[^\]]*\]\s*)*\d+\s*-\s*/, "") || String(cod),
      salaoCadastro: m ? (m.salao || "—") : "—",
      pagador: s ? `${s.codigocliente} - ${s.cliente_nome}${s.codigoescrit !== 1 ? ` (${ESCRITORIOS_MEI[s.codigoescrit] ?? `escritório ${s.codigoescrit}`})` : ""}` : "—",
      valor: s ? Math.round((+s.valor || 0) * 100) / 100 : 0, detalhe,
    });

  for (const m of carteira) {
    const cob = porMei.get(m.cod) ?? [];
    if (m.ativo && !cob.length) add("sem_cobranca", m, m.cod, undefined, "Nenhuma mensalidade ativa (serviço 72/102) no Financeiro, em nenhum escritório (PHD Contábil, Negócios ou Digital).");
    if (!m.ativo && cob.length)
      for (const s of cob) add("cobranca_encerrado", m, m.cod, s, `Encerrado em ${String(m.fim ?? "").slice(0, 10).split("-").reverse().join("/")}; ainda cobra ${brl(+s.valor || 0)}.`, `:${s.codigoservicoescrit}:${s.codigocliente}`);
    if (m.ativo && cob.length > 1) {
      // Mais de uma mensalidade ativa (72 e 102 são as duas mensalidade MEI, em qualquer escritório):
      // é duplicidade. Lista cada cobrança (escritório, cliente, serviço, início, valor e descrição)
      // para achar no Questor. Não repete como "salão diferente": a lista já mostra quem paga cada uma.
      const lista = cob.map((s) =>
        `${ESCRITORIOS_MEI[s.codigoescrit] ?? `esc. ${s.codigoescrit}`} · serviço ${s.codigoservicoescrit} · cliente ${s.codigocliente} - ${String(s.cliente_nome ?? "").slice(0, 30)} · desde ${String(s.competinicialvalid ?? "").slice(0, 10).split("-").reverse().join("/")} · ${brl(+s.valor || 0)} · “${String(s.compldescr ?? "").trim().slice(0, 40)}”`).join("; ");
      add("cobranca_duplicada", m, m.cod, cob[0], `${cob.length} mensalidades ativas: ${lista}.`, ":mensal");
    } else if (m.ativo && cob.length === 1) {
      const s = cob[0];
      const avulso = !m.salaoCod || m.salaoCod === AVULSO_SALAO;
      // Paga o salão do cadastro, ou o próprio MEI (cliente financeiro dele): os dois valem.
      const pagadorOk = avulso || s.codigocliente === m.salaoCod || (!!m.codigocliente && s.codigocliente === m.codigocliente);
      if (!pagadorOk) add("pagador_diferente", m, m.cod, s, `Cadastro: salão ${m.salaoCod} - ${m.salao}. Cobrança no cliente ${s.codigocliente}.`, `:${s.codigocliente}`);
    }
  }
  for (const [cod, cob] of porMei) if (!meis.has(cod))
    for (const s of cob) add("cobranca_fora_carteira", undefined, cod, s, `Código ${cod} não está na carteira MEI.`, `:${s.codigoservicoescrit}:${s.codigocliente}`);

  out.sort((a, b) => a.tipo.localeCompare(b.tipo) || a.nome.localeCompare(b.nome));
  return { divergencias: out, carteiraAtiva: carteira.filter((m) => m.ativo).length, cobrados: porMei.size };
}
