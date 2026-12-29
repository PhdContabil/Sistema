// IRPF — DARF de quota pelo SICALC (Integra Contador). Chamada PAGA, só por clique.
// Mesmo caminho do Recálculos (CONSOLIDARGERARDARF51), com o CPF como contribuinte.
// A Receita calcula Selic/juros da quota e multa/juros de atraso na consolidação.
import { autenticar, consumir, dadosDe, participante, textoMensagens } from "../serpro/integra-contador";
import { carregarCredenciais, registrarChamada } from "../serpro/servidor";
import { soDig } from "./regras";

export interface PedidoDarfIrpf {
  cpf: string;
  codigo: string;        // 0211 (quota IRPF) por padrão
  extensao: string;      // 01
  tipoPA: string;        // AN (anual)
  dataPA: string;        // MM/AAAA — 12/ano-calendário
  vencimento: string;    // AAAA-MM-DD da quota
  valor: number;         // valor principal da quota
  dataPagamento: string; // AAAA-MM-DD
  quota?: number;
}

export async function gerarDarfIrpf(p: PedidoDarfIrpf, por: string) {
  const cpf = soDig(p.cpf);
  if (cpf.length !== 11) throw new Error("CPF inválido.");
  const codigo = soDig(p.codigo), ext = soDig(p.extensao);
  if (codigo.length !== 4 || ext.length !== 2) throw new Error("Código de receita/extensão inválidos.");
  if (!/^\d{2}\/\d{4}$/.test(p.dataPA)) throw new Error("Período de apuração inválido (MM/AAAA).");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.vencimento) || !/^\d{4}-\d{2}-\d{2}$/.test(p.dataPagamento)) throw new Error("Datas inválidas.");
  const hoje = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  if (p.dataPagamento < hoje) throw new Error("A data de pagamento não pode ser anterior a hoje.");
  if (!(p.valor > 0)) throw new Error("Valor da quota inválido.");

  const dados: Record<string, unknown> = {
    codigoReceita: codigo, codigoReceitaExtensao: ext, tipoPA: p.tipoPA || "AN", dataPA: p.dataPA,
    vencimento: `${p.vencimento}T00:00:00`, valorImposto: p.valor.toFixed(2), dataConsolidacao: `${p.dataPagamento}T00:00:00`,
  };
  if (p.quota) dados.observacao = `IRPF quota ${p.quota}`;

  const cred = await carregarCredenciais();
  const tokens = await autenticar(cred);
  const r = await consumir({
    tokens, metodo: "Emitir", contratante: participante(cred.contratante_cnpj), contribuinte: participante(cpf),
    pedidoDados: { idSistema: "SICALC", idServico: "CONSOLIDARGERARDARF51", versaoSistema: "2.9", dados: JSON.stringify(dados) },
  });
  const d = dadosDe(r);
  const o = (Array.isArray(d) ? d[0] : d) as Record<string, unknown> | null;
  const pdf = o && typeof o.darf === "string" && o.darf.length > 100 ? o.darf : null;
  const textos = textoMensagens(r);
  await registrarChamada("serpro-irpf-darf", "DARF IRPF (SICALC)", cpf, !!pdf, {
    codigo, ext, tipoPA: dados.tipoPA, dataPA: p.dataPA, quota: p.quota ?? null, data_pagamento: p.dataPagamento,
    http: r.httpStatus, mensagens: textos.slice(0, 500), por,
  });
  if (pdf) return { ok: true as const, pdf, nome: `DARF_IRPF_${cpf}_quota${p.quota ?? 1}_pgto-${p.dataPagamento}.pdf` };
  const semProc = /n[aã]o autorizad|procura[cç][aã]o/i.test(textos);
  return { ok: false as const, mensagem: semProc ? `Sem procuração e-CAC deste CPF para o escritório. (${textos})` : (textos || `A Receita não devolveu o DARF (HTTP ${r.httpStatus}).`) };
}
