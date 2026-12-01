// Integração × Paralegal — regras puras de mapeamento (sem I/O, testáveis).
//
// Fontes (somente leitura, ver lib/integracao/paralegal.ts):
//   OS        -> lista SharePoint "osfinanceiro"   (lib/paralegal/os.ts)
//   Contratos -> lista SharePoint "ControleContrato" (lib/paralegal/contratos.ts)
//   Empresa   -> API Questor /empresas/cadastro detalhado (lib/questor.ts)

export const soDigitos = (s: unknown) => (typeof s === "string" ? s.replace(/\D/g, "") : typeof s === "number" ? String(s) : "");

/** Título da OS (Abertura, Troca, Novo Regime...) -> tipo da Integração. null = não dá para deduzir. */
export function tipoDaOS(titulo: string | null | undefined): string | null {
  const t = (titulo ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
  if (!t) return null;
  if (t.startsWith("abertura")) return "abertura";
  if (t.startsWith("troca")) return "troca";
  if (t.includes("regime")) return "reenquadramento";
  if (t.startsWith("cancelamento")) return "saida";
  return null;
}

export interface ContratoMin { codigoEmpresa: string; cnpj: string; dataEmissao: string | null; dataAssinado: string | null }

/** Status do item "Contrato de prestação" a partir do contrato do Paralegal. */
export function statusContrato(c: ContratoMin): "assinado" | "enviado" | "em_andamento" {
  if (c.dataAssinado) return "assinado";
  if (c.dataEmissao) return "enviado";
  return "em_andamento";
}

/** Escolhe o contrato da empresa (por código Questor ou CNPJ), preferindo o mais adiantado e mais recente. */
export function contratoDaEmpresa<T extends ContratoMin>(lista: T[], codigo: string | null, cnpj: string | null): T | null {
  const cod = (codigo ?? "").trim();
  const doc = soDigitos(cnpj ?? "");
  const peso = { assinado: 2, enviado: 1, em_andamento: 0 } as const;
  const cand = lista.filter((c) => (cod && c.codigoEmpresa.trim() === cod) || (doc.length >= 11 && soDigitos(c.cnpj) === doc));
  cand.sort((a, b) => peso[statusContrato(b)] - peso[statusContrato(a)] || (b.dataEmissao ?? "").localeCompare(a.dataEmissao ?? ""));
  return cand[0] ?? null;
}

/** Primeiro valor não vazio entre as chaves (o formato do Questor varia). */
export function campo(d: Record<string, unknown> | null | undefined, ...chaves: string[]): string {
  if (!d) return "";
  for (const k of chaves) {
    const v = d[k];
    if (v != null && String(v).trim() !== "") return String(v).trim();
  }
  return "";
}

export function juntar(partes: (string | null | undefined)[], sep = ", ") {
  return partes.map((p) => (p ?? "").trim()).filter(Boolean).join(sep);
}
