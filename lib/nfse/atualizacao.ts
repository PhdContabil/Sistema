// Regras puras de atualização das RPS a partir do Questor (sem banco/rede).
//
// O Questor é a fonte da verdade do tomador/valor/descrição/data enquanto a
// nota não foi emitida. Emitidas (e emitindo/manual) nunca mudam; ignoradas
// ficam como estão (o usuário as tirou da fila de propósito).

/** Status que aceitam atualização vinda do Questor. */
export const ATUALIZAVEIS = ["pendente", "erro"] as const;
/** Status que nunca são tocados por uma reimportação. */
export const TRAVADOS = ["emitida", "manual", "emitindo", "ignorada"] as const;

export interface Existente { rps_serie: string; rps_numero: number; status: string; data_manual?: boolean | null; data_prestacao?: string | null }

export type Acao = "inserir" | "atualizar" | "manter";

/** O que fazer com uma RPS reimportada, dado o que já existe no banco. */
export function acaoReimportacao(e: Existente | undefined): Acao {
  if (!e) return "inserir";
  return (ATUALIZAVEIS as readonly string[]).includes(e.status) ? "atualizar" : "manter";
}

/**
 * Data de prestação a gravar: a do lote (manual da tela) vence; senão, se a
 * data foi editada à mão na nota, preserva; senão, a do Questor.
 */
export function dataParaGravar(questor: string, e: Existente | undefined, manualLote: string | null): { data: string; manual: boolean } {
  if (manualLote) return { data: manualLote, manual: true };
  if (e?.data_manual && e.data_prestacao) return { data: e.data_prestacao, manual: true };
  return { data: questor, manual: false };
}

const CAMPOS_TOMADOR = ["cpf_cnpj", "razao_social", "inscricao_municipal", "email", "tipo_logradouro", "logradouro", "numero", "complemento", "bairro", "municipio", "uf", "cep"] as const;
const norm = (v: unknown) => String(v ?? "").trim().toUpperCase();

/** Campos do tomador que mudaram (o IBGE derivado não conta). */
export function diferencasTomador(antigo: Record<string, unknown> | null | undefined, novo: Record<string, unknown>): string[] {
  return CAMPOS_TOMADOR.filter((k) => norm(antigo?.[k]) !== norm(novo[k]));
}

/**
 * Junta o tomador novo do Questor com o antigo: se o CEP não mudou e o Questor
 * não manda IBGE, mantém o IBGE já resolvido (ViaCEP); se o CEP mudou, descarta
 * o IBGE antigo para ser recalculado.
 */
export function mesclarTomador(antigo: Record<string, unknown> | null | undefined, novo: Record<string, unknown>): Record<string, unknown> {
  const ibgeNovo = String(novo.ibge ?? "").replace(/\D/g, "");
  if (ibgeNovo.length === 7) return novo;
  const mesmoCep = String(antigo?.cep ?? "").replace(/\D/g, "") === String(novo.cep ?? "").replace(/\D/g, "");
  const { ibge: _descarta, ...resto } = novo;
  return mesmoCep && antigo?.ibge ? { ...resto, ibge: antigo.ibge } : resto;
}

const ERROS_ENDERECO = ["E0240", "E0242", "E0243", "E0244", "E0245", "E0246"];

/** Mensagem da Sefin com dica de correção para erros de endereço do tomador. */
export function mensagemErroSefin(erro: string, codigos: string[]): string {
  const endereco = codigos.some((c) => ERROS_ENDERECO.includes(c)) || /\bCEP\b|munic[ií]pio|endere[cç]o|logradouro/i.test(erro);
  return endereco ? `${erro} — Corrija o endereço/CEP no Questor e clique em "Atualizar do Questor".` : erro;
}
