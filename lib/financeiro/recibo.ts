// Recibo de reembolso (Solicitações Financeiras), no modelo do recibo do Questor.
// Dados das empresas pagadoras: Questor /empresas/cadastro (725 e 893).

export interface EmpresaPagadora {
  codigo: number;
  nome: string;
  cnpj: string;
  endereco: string;
  cidade: string;
}

export const EMPRESAS_PAGADORAS: EmpresaPagadora[] = [
  { codigo: 725, nome: "PHD CONTABIL", cnpj: "11.274.011/0001-86", endereco: "Rua Adolfino de Arruda Castanho - 153 Jardim Bom Tempo", cidade: "Taboão da Serra - SP" },
  { codigo: 893, nome: "PHD DIGITAL E LEGALIZACAO LTDA", cnpj: "11.525.190/0001-87", endereco: "Rua São José - 450 Parque Monte Alegre", cidade: "Taboão da Serra - SP" },
];

export const nomeEmpresaCurto = (cod: number | null | undefined) =>
  cod === 725 ? "PHD Contábil" : cod === 893 ? "PHD Digital" : "";

export interface DadosRecibo {
  colaborador: string;
  /** Empresa onde o colaborador está registrado (725/893), se achada no Questor. */
  empresa_colaborador?: number | null;
  cpf: string;
  /** Empresa que paga (escolhida pelo Financeiro). */
  pagadora: number;
  valor: number;
  data: string; // AAAA-MM-DD
  proveniente: string;
  /** Dados para reembolso/pagamento (Pix ou conta) que saem no recibo — ticket #1489. */
  pagamento?: string;
  vias: number;
}

const UN = ["", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze", "treze", "quatorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove"];
const DEZ = ["", "", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"];
const CEM = ["", "cento", "duzentos", "trezentos", "quatrocentos", "quinhentos", "seiscentos", "setecentos", "oitocentos", "novecentos"];

function ate999(n: number): string {
  if (n === 0) return "";
  if (n === 100) return "cem";
  const c = Math.floor(n / 100), r = n % 100, p: string[] = [];
  if (c) p.push(CEM[c]);
  if (r) p.push(r < 20 ? UN[r] : DEZ[Math.floor(r / 10)] + (r % 10 ? ` e ${UN[r % 10]}` : ""));
  return p.join(" e ");
}

function inteiro(n: number): string {
  if (n === 0) return "zero";
  const grupos: [number, string, string][] = [[1e9, "bilhão", "bilhões"], [1e6, "milhão", "milhões"], [1e3, "mil", "mil"]];
  const partes: string[] = [];
  let resto = n;
  for (const [v, s, pl] of grupos) {
    const q = Math.floor(resto / v);
    if (q) { partes.push(v === 1e3 && q === 1 ? "mil" : `${ate999(q)} ${q === 1 ? s : pl}`); resto %= v; }
  }
  if (resto) partes.push(ate999(resto));
  if (partes.length > 1) {
    const ult = partes[partes.length - 1];
    if (resto && (resto < 100 || resto % 100 === 0)) partes[partes.length - 1] = `e ${ult}`;
  }
  return partes.join(" ").replace(/ e e /g, " e ");
}

/** 1234.5 → "um mil duzentos e trinta e quatro reais e cinquenta centavos" (forma usual de recibo). */
export function valorPorExtenso(v: number): string {
  const cent = Math.round(Math.abs(v) * 100);
  const r = Math.floor(cent / 100), c = cent % 100;
  const sufixoReal = r >= 1e6 && r % 1e6 === 0 ? " de reais" : r === 1 ? " real" : " reais";
  const pr = r || !c ? `${inteiro(r)}${sufixoReal}` : "";
  const pc = c ? `${inteiro(c)} ${c === 1 ? "centavo" : "centavos"}` : "";
  return [pr, pc].filter(Boolean).join(" e ");
}
