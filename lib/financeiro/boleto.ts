// Leitura de boleto (linha digitável / código de barras) — funções puras, sem dependências.
// Bancário: 47 dígitos (linha) ou 44 (código de barras). Arrecadação/concessionária
// (água, luz, telefone, tributos): 48 dígitos (linha) ou 44 começando com 8.

export interface DadosBoleto {
  tipo: "bancario" | "arrecadacao";
  linha: string;          // linha digitável, só dígitos
  codigoBarras: string;   // 44 dígitos
  banco: string | null;   // código do banco (bancário)
  bancoNome: string | null;
  valor: number | null;   // R$; null quando o boleto não traz valor
  vencimento: string | null; // AAAA-MM-DD
  dvOk: boolean;          // dígitos verificadores conferem
  aviso?: string;
}

export const BANCOS: Record<string, string> = {
  "001": "Banco do Brasil", "033": "Santander", "041": "Banrisul", "070": "BRB", "077": "Inter", "104": "Caixa",
  "208": "BTG Pactual", "212": "Banco Original", "237": "Bradesco", "260": "Nubank", "290": "PagBank", "336": "C6 Bank",
  "341": "Itaú", "380": "PicPay", "422": "Safra", "655": "Votorantim", "748": "Sicredi", "756": "Sicoob", "323": "Mercado Pago",
};

const so = (t: string) => String(t ?? "").replace(/\D/g, "");

function mod10(num: string): number {
  let soma = 0, peso = 2;
  for (let i = num.length - 1; i >= 0; i--) {
    let p = Number(num[i]) * peso;
    if (p > 9) p = Math.floor(p / 10) + (p % 10);
    soma += p; peso = peso === 2 ? 1 : 2;
  }
  const r = soma % 10;
  return r === 0 ? 0 : 10 - r;
}

/** Módulo 11 (pesos 2..9). `bancario`: resultado 0/10/11 vira 1. Arrecadação: 0/1 → 0, 10 → 1… (padrão Febraban). */
function mod11(num: string, bancario: boolean): number {
  let soma = 0, peso = 2;
  for (let i = num.length - 1; i >= 0; i--) { soma += Number(num[i]) * peso; peso = peso === 9 ? 2 : peso + 1; }
  const r = soma % 11;
  if (bancario) { const d = 11 - r; return d === 0 || d === 10 || d === 11 ? 1 : d; }
  if (r === 0 || r === 1) return 0;
  if (r === 10) return 1;
  return 11 - r;
}

const DIA = 86_400_000;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

/** Fator de vencimento → data. Em 22/02/2025 o fator voltou para 1000; escolhe o ciclo mais perto de hoje. */
export function vencimentoPorFator(fator: number, hoje = Date.now()): string | null {
  if (!fator) return null;
  const c1 = Date.UTC(1997, 9, 7) + fator * DIA;      // ciclo antigo
  const c2 = Date.UTC(2022, 4, 29) + fator * DIA;     // fator 1000 = 22/02/2025
  return iso(Math.abs(c1 - hoje) <= Math.abs(c2 - hoje) ? c1 : c2);
}

function bancarioDe44(cb: string): DadosBoleto {
  const banco = cb.slice(0, 3);
  const livre = cb.slice(19);
  const c1 = banco + cb[3] + livre.slice(0, 5), c2 = livre.slice(5, 15), c3 = livre.slice(15, 25);
  const linha = c1 + mod10(c1) + c2 + mod10(c2) + c3 + mod10(c3) + cb[4] + cb.slice(5, 19);
  const dvOk = mod11(cb.slice(0, 4) + cb.slice(5), true) === Number(cb[4]);
  const valorCent = Number(cb.slice(9, 19));
  return {
    tipo: "bancario", linha, codigoBarras: cb, banco, bancoNome: BANCOS[banco] ?? null,
    valor: valorCent ? valorCent / 100 : null, vencimento: vencimentoPorFator(Number(cb.slice(5, 9))), dvOk,
  };
}

function arrecadacaoDe44(cb: string): DadosBoleto {
  const ref = cb[2];
  const mod = ref === "6" || ref === "7" ? (s: string) => mod10(s) : (s: string) => mod11(s, false);
  const blocos = [0, 11, 22, 33].map((i) => cb.slice(i, i + 11));
  const linha = blocos.map((b) => b + mod(b)).join("");
  const dvOk = mod(cb.slice(0, 3) + cb.slice(4)) === Number(cb[3]);
  const valorCent = ref === "6" || ref === "8" ? Number(cb.slice(4, 15)) : 0;
  // Muitas concessionárias põem o vencimento (AAAAMMDD) no início do campo livre.
  let vencimento: string | null = null;
  const v = cb.slice(19, 27);
  const dt = Date.UTC(Number(v.slice(0, 4)), Number(v.slice(4, 6)) - 1, Number(v.slice(6, 8)));
  if (/^20[2-4]\d(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])$/.test(v) && Math.abs(dt - Date.now()) < 400 * DIA) vencimento = iso(dt);
  return {
    tipo: "arrecadacao", linha, codigoBarras: cb, banco: null, bancoNome: null, valor: valorCent ? valorCent / 100 : null,
    vencimento, dvOk, aviso: vencimento ? undefined : "Conta de consumo/tributo: confira o vencimento no boleto.",
  };
}

/** Lê linha digitável (47/48) ou código de barras (44). null = não é um boleto válido. */
export function lerBoleto(entrada: string): DadosBoleto | null {
  const d = so(entrada);
  if (d.length === 44) return d[0] === "8" ? arrecadacaoDe44(d) : bancarioDe44(d);
  if (d.length === 47) {
    const cb = d.slice(0, 4) + d[32] + d.slice(33, 47) + d.slice(4, 9) + d.slice(10, 20) + d.slice(21, 31);
    const r = bancarioDe44(cb);
    const camposOk = mod10(d.slice(0, 9)) === Number(d[9]) && mod10(d.slice(10, 20)) === Number(d[20]) && mod10(d.slice(21, 31)) === Number(d[31]);
    return { ...r, linha: d, dvOk: r.dvOk && camposOk };
  }
  if (d.length === 48 && d[0] === "8") {
    const cb = [0, 12, 24, 36].map((i) => d.slice(i, i + 11)).join("");
    const r = arrecadacaoDe44(cb);
    const mod = d[2] === "6" || d[2] === "7" ? (s: string) => mod10(s) : (s: string) => mod11(s, false);
    const blocosOk = [0, 12, 24, 36].every((i) => mod(d.slice(i, i + 11)) === Number(d[i + 11]));
    return { ...r, linha: d, dvOk: r.dvOk && blocosOk };
  }
  return null;
}

/** Procura a linha digitável no texto de um PDF de boleto. */
export function acharLinhaNoTexto(texto: string): DadosBoleto | null {
  const t = texto.replace(/ /g, " ");
  const padroes = [
    /\d{5}[.\s]?\d{5}\s+\d{5}[.\s]?\d{6}\s+\d{5}[.\s]?\d{6}\s+\d\s+\d{14}/g,                     // bancário
    /8\d{10}[-\s]?\d\s+\d{11}[-\s]?\d\s+\d{11}[-\s]?\d\s+\d{11}[-\s]?\d/g,                         // arrecadação
  ];
  for (const re of padroes) for (const m of t.match(re) ?? []) { const b = lerBoleto(m); if (b?.dvOk) return b; }
  // Reserva: qualquer sequência de 47/48/44 dígitos (com separadores) que feche os DVs.
  for (const m of t.match(/[\d][\d .\-]{42,70}\d/g) ?? []) { const b = lerBoleto(m); if (b?.dvOk) return b; }
  return null;
}

/** Tenta achar o nome do beneficiário (quem recebe) no texto do boleto. */
export function acharBeneficiario(texto: string): string | null {
  const m = /Benefici[aá]rio(?:\s*\/\s*Cedente)?\s*[:\n]?\s*([^\n]{3,90})/i.exec(texto) ?? /Cedente\s*[:\n]?\s*([^\n]{3,90})/i.exec(texto);
  const nome = m?.[1]?.replace(/\s*(CNPJ|CPF)[^\n]*$/i, "").replace(/\s{2,}/g, " ").trim();
  return nome && !/^(ag[eê]ncia|c[oó]digo|nosso|data)/i.test(nome) ? nome.slice(0, 120) : null;
}
