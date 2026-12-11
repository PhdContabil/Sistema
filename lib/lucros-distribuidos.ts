// Lucros Distribuídos (Contábil) — regras de cálculo, SEM efeitos colaterais.
//
// Migrado do Access (`Contabil.accdb`): form_lancamento_lucros_distribuidos,
// form_ajuste_lucros_distribuidos e form_log_lucros_distribuidos. Aqui só se
// monta O QUE será gravado no Questor; quem grava é a API do Questor (ver
// docs/lucros-distribuidos-api-questor.md). Sem regime tributário: o Access não
// consultava regime para lucros, valia para qualquer empresa.
//
// Diferença proposital em relação ao Access: o campo "Observação"
// (DESCCOMPLEMENTAR) foi removido e não é mais enviado.

/** Distribuição acima deste valor, a partir de 2026, sofre IRRF (Lei 15.270/2025). */
export const LIMITE_IRRF = 50000;
export const ALIQUOTA_IRRF = 10;
export const ANO_INICIO_IRRF = 2026;

/**
 * Tipos de isenção oferecidos na tela (TIPOISENCAO). Só 0 e 12 têm regra de cálculo.
 * O Access gravava `Nz(tisencao, 0)`: campo em branco = 0 ("não se aplica"), e o
 * valor isento só era preenchido com o código 12. O histórico do Questor só tem
 * 0, 11 e 12 — o 1 que a tela enviava antes nunca aparece lá.
 */
export const ISENCOES: Array<{ codigo: number; rotulo: string }> = [
  { codigo: 0, rotulo: "Não se aplica" },
  { codigo: 12, rotulo: "Lucros e dividendos — Lei 15.270/2025 (código 12)" },
];
export const ISENCAO_TOTAL = 12;

export class LucroInvalido extends Error {}

export interface EntradaLucro {
  codigoempresa: number;
  codigosocio: number;
  /** AAAA-MM */
  competencia: string;
  /** AAAA-MM-DD */
  dataPagamento: string;
  rendimento: number;
  baseIrrf: number;
  imposto: number;
  tisencao: number;
}

export const centavos = (n: number) => Math.round((n + Number.EPSILON) * 100);
export const dosCentavos = (c: number) => c / 100;

export function ehCompetencia(v: unknown): v is string {
  return typeof v === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
}

export function ehData(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/** Último dia do mês de uma data AAAA-MM-DD (ou AAAA-MM), em AAAA-MM-DD. */
export function ultimoDiaDoMes(v: string): string {
  const [a, m] = v.split("-").map(Number);
  const d = new Date(Date.UTC(a, m, 0));
  return d.toISOString().slice(0, 10);
}

/**
 * O sócio fazia parte da sociedade em algum dia da competência (AAAA-MM)?
 * Entrada e saída vêm do quadro societário do Questor (AAAA-MM-DD, com ou sem hora).
 * A data de saída conta como dia de sócio, então quem saiu em 01/12 ainda tem
 * a competência 12/2026 em aberto. Sem data de entrada ou de saída, vale como aberta.
 */
export function socioNaCompetencia(
  s: { datainiciosocio?: string | null; datafimsocio?: string | null },
  competencia: string,
): boolean {
  const primeiro = `${competencia}-01`;
  const ultimo = ultimoDiaDoMes(primeiro);
  const entrada = s.datainiciosocio?.slice(0, 10);
  const saida = s.datafimsocio?.slice(0, 10);
  if (entrada && entrada > ultimo) return false;
  if (saida && saida < primeiro) return false;
  return true;
}

/**
 * Sugestão de IRRF, igual ao formulário de ajuste do Access (o mais completo):
 * competência anterior a 2026 não retém; de 2026 em diante, 10% sobre o total
 * quando a distribuição passa de R$ 50.000,00. Sempre editável na tela.
 */
export function sugerirIrrf(rendimento: number, competencia: string): { base: number; imposto: number } {
  const ano = Number(competencia.slice(0, 4));
  if (!(rendimento > LIMITE_IRRF) || !(ano >= ANO_INICIO_IRRF)) return { base: 0, imposto: 0 };
  return { base: rendimento, imposto: dosCentavos(Math.round((centavos(rendimento) * ALIQUOTA_IRRF) / 100)) };
}

/**
 * Cálculo reverso a partir do valor líquido (o que caiu na conta do sócio) —
 * chamado #1411. Só há retenção quando o líquido passa de R$ 50.000,00 (e a
 * competência é de 2026 em diante): aí o rendimento é o líquido ÷ 0,90, a base
 * do IRRF é o rendimento e o imposto são 10% dele. O imposto sai de
 * (rendimento − líquido) para o líquido bater exatamente em centavos; se
 * existir um rendimento em que isso também seja 10% arredondado, ele é
 * preferido. Até R$ 50.000,00 de líquido não há retenção: rendimento = líquido.
 *
 * Exemplo: líquido 55.555,00 → rendimento e base 61.727,78, imposto 6.172,78.
 */
export function desdobrarLiquido(liquido: number, competencia: string): { rendimento: number; base: number; imposto: number } {
  const zero = { rendimento: 0, base: 0, imposto: 0 };
  if (!Number.isFinite(liquido) || liquido <= 0) return zero;
  const l = centavos(liquido);
  const ano = Number(competencia.slice(0, 4));
  if (!(liquido > LIMITE_IRRF) || !(ano >= ANO_INICIO_IRRF)) return { rendimento: dosCentavos(l), base: 0, imposto: 0 };

  const taxa = ALIQUOTA_IRRF / 100;
  const r0 = Math.round(l / (1 - taxa));
  let r = r0;
  for (const d of [0, 1, -1, 2, -2, 3, -3]) {
    const c = r0 + d;
    if (c - Math.round(c * taxa) === l) { r = c; break; }
  }
  return { rendimento: dosCentavos(r), base: dosCentavos(r), imposto: dosCentavos(r - l) };
}

export function validarEntrada(e: EntradaLucro): EntradaLucro {
  if (!Number.isInteger(e.codigoempresa) || e.codigoempresa <= 0) throw new LucroInvalido("Escolha a empresa.");
  if (!Number.isInteger(e.codigosocio) || e.codigosocio <= 0) throw new LucroInvalido("Escolha o sócio.");
  if (!ehCompetencia(e.competencia)) throw new LucroInvalido("Competência inválida (use AAAA-MM).");
  if (!ehData(e.dataPagamento)) throw new LucroInvalido("Data do pagamento inválida.");
  for (const [rotulo, v] of [["Rendimento", e.rendimento], ["Base IRRF", e.baseIrrf], ["Imposto retido", e.imposto]] as const) {
    if (!Number.isFinite(v) || v < 0) throw new LucroInvalido(`${rotulo} inválido.`);
  }
  if (centavos(e.rendimento) <= 0) throw new LucroInvalido("Informe o rendimento (valor maior que zero).");
  if (centavos(e.imposto) > centavos(e.rendimento)) throw new LucroInvalido("O imposto retido não pode ser maior que o rendimento.");
  if (e.imposto > 0 && e.baseIrrf <= 0) throw new LucroInvalido("Com imposto retido, informe a base do IRRF.");
  // Aceita qualquer código do Questor (um lançamento antigo pode ter outro tipo de isenção).
  if (!Number.isInteger(e.tisencao) || e.tisencao < 0 || e.tisencao > 99) throw new LucroInvalido("Tipo de isenção inválido.");
  return e;
}

/** Linha de OUTRORENDIMENTOPAGO (fiscal). `seq`/CODIGOOUTRORENDIMENTOPAGO é da API. */
export interface LinhaFiscalLucro {
  codigoempresa: number;
  codigoestab: number;
  codigosocio: number;
  codigonaturezarendimento: number;
  competencia: string;
  datalctofis: string;
  valorrendpago: number;
  basecalcirrf: number;
  aliquota: number | null;
  valorimposto: number | null;
  codigoimposto: number | null;
  variacaoimposto: number | null;
  tipoisencao: number;
  valorisencao: number;
}

/** Linha de INFORMERENDIMENTOOUTREND (DP). `seq` e `campoinforme` (TIPOENQUAD) são da API. */
export interface LinhaDpLucro {
  codigoempresa: number;
  tipo: number;
  codigoestab: number;
  codigosocio: number;
  descricaorendimento: string;
  datapgto: string;
  valorrendimento: number;
  valorirrf: number;
  codigoimposto: number;
  variacaoimposto: number;
}

export interface PlanoLucro {
  entrada: EntradaLucro;
  fiscal: LinhaFiscalLucro;
  dp: LinhaDpLucro;
  liquido: number;
}

function linhaFiscal(e: EntradaLucro): LinhaFiscalLucro {
  const comImposto = centavos(e.imposto) > 0;
  return {
    codigoempresa: e.codigoempresa,
    codigoestab: 1,
    codigosocio: e.codigosocio,
    codigonaturezarendimento: 12001,
    competencia: `${e.competencia}-01`,
    datalctofis: ultimoDiaDoMes(e.dataPagamento),
    valorrendpago: e.rendimento,
    basecalcirrf: comImposto ? e.baseIrrf : 0,
    aliquota: comImposto ? ALIQUOTA_IRRF : null,
    valorimposto: comImposto ? e.imposto : null,
    codigoimposto: comImposto ? 1841 : null,
    variacaoimposto: comImposto ? 1 : null,
    tipoisencao: e.tisencao,
    valorisencao: e.tisencao === ISENCAO_TOTAL ? e.rendimento : 0,
  };
}

function linhaDp(e: EntradaLucro): LinhaDpLucro {
  return {
    codigoempresa: e.codigoempresa,
    tipo: 2,
    codigoestab: 1,
    codigosocio: e.codigosocio,
    descricaorendimento: `Distribuição de lucros de ${e.competencia.slice(0, 4)}`,
    datapgto: ultimoDiaDoMes(e.dataPagamento),
    valorrendimento: e.rendimento,
    valorirrf: 0,
    codigoimposto: 561,
    variacaoimposto: 2,
  };
}

export function montarPlano(entrada: EntradaLucro): PlanoLucro {
  const e = validarEntrada(entrada);
  return {
    entrada: e,
    fiscal: linhaFiscal(e),
    dp: linhaDp(e),
    liquido: dosCentavos(centavos(e.rendimento) - centavos(e.imposto)),
  };
}

// ------------------------------------------------------------------- ajuste

export interface EntradaAjuste extends EntradaLucro {
  /** CODIGOOUTRORENDIMENTOPAGO do lançamento que será alterado. */
  chave: number;
  /** DATALCTOFIS atual do lançamento (a API acha a linha da DP por ela). */
  dataAtual: string;
}

export interface PlanoAjuste {
  entrada: EntradaAjuste;
  /** Valores novos de OUTRORENDIMENTOPAGO. */
  fiscal: LinhaFiscalLucro;
  /** Valores novos de INFORMERENDIMENTOOUTREND. */
  dp: Pick<LinhaDpLucro, "datapgto" | "valorrendimento">;
  liquido: number;
}

export function montarAjuste(entrada: EntradaAjuste): PlanoAjuste {
  if (!Number.isInteger(entrada.chave) || entrada.chave <= 0) throw new LucroInvalido("Lançamento a alterar não informado.");
  if (!ehData(entrada.dataAtual)) throw new LucroInvalido("Data atual do lançamento inválida.");
  const e = validarEntrada(entrada) as EntradaAjuste;
  const dp = linhaDp(e);
  return {
    entrada: e,
    fiscal: linhaFiscal(e),
    dp: { datapgto: dp.datapgto, valorrendimento: dp.valorrendimento },
    liquido: dosCentavos(centavos(e.rendimento) - centavos(e.imposto)),
  };
}
