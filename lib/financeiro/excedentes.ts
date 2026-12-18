// Excedentes da folha (ticket #1464).
// Cada cliente tem uma franquia de funcionários no contrato (ex.: "4 FUN + 1 PL" = 5) e um valor por
// funcionário que passar dela. Excedente = máx(0, processados na folha − franquia) × valor.
// O faturamento de um mês cobra a folha do MÊS ANTERIOR (dez/2026 cobra a folha de nov/2026), igual à
// planilha CONTROLE da Graciele. Processados = funcionários distintos no cálculo Mensal (tipo 1) da
// empresa no Questor (/rh/liquidos). Filial sem código próprio usa a quantidade informada à mão até a
// API devolver o estabelecimento.
// O cadastro (empresas e valores) fica no bucket privado "cache-nucleo", não no repositório (público).
import { createClient } from "@supabase/supabase-js";
import { questor } from "./questor-pagar";

const BUCKET = "cache-nucleo";
const ARQ = "excedentes-contratos.json";

export interface ContratoExcedente {
  id: string;
  codigoempresa: number | null;
  codigocliente: number | null;
  nome: string;
  franquia: number;
  valor: number;
  filial: boolean;
  /** Quantidade informada à mão (filial sem código no Questor). */
  qtdManual: number | null;
  obs: string;
}

export interface Cadastro { atualizadoEm: string; atualizadoPor: string; contratos: ContratoExcedente[] }

export interface LinhaExcedente extends ContratoExcedente {
  processados: number | null;
  origem: "questor" | "manual" | "sem_dado";
  excedente: number;
  total: number;
  aviso: string | null;
}

function admin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

export async function lerCadastro(): Promise<Cadastro> {
  const sb = admin();
  const vazio: Cadastro = { atualizadoEm: "", atualizadoPor: "", contratos: [] };
  if (!sb) return vazio;
  const { data } = await sb.storage.from(BUCKET).createSignedUrl(ARQ, 60);
  if (!data?.signedUrl) return vazio;
  const r = await fetch(`${data.signedUrl}&t=${Date.now()}`, { cache: "no-store" }).catch(() => null);
  if (!r?.ok) return vazio;
  try { return (await r.json()) as Cadastro; } catch { return vazio; }
}

async function gravar(c: Cadastro): Promise<void> {
  const sb = admin();
  if (!sb) throw new Error("Supabase não configurado.");
  const { error } = await sb.storage.from(BUCKET).upload(ARQ, new Blob([JSON.stringify(c)], { type: "application/json" }),
    { upsert: true, contentType: "application/json", cacheControl: "0" });
  if (error) throw new Error(`Não foi possível salvar: ${error.message}`);
}

export function validarContrato(x: Partial<ContratoExcedente>): string | null {
  if (!String(x.nome ?? "").trim()) return "Informe o nome do cliente.";
  if (x.codigoempresa != null && !(Number(x.codigoempresa) > 0)) return "Código da empresa inválido.";
  if (!(Number(x.franquia) >= 0)) return "Franquia inválida.";
  if (!(Number(x.valor) >= 0)) return "Valor por excedente inválido.";
  if (!x.codigoempresa && (x.qtdManual == null || String(x.qtdManual) === "")) return "Sem código da empresa, informe a quantidade à mão.";
  return null;
}

/** Cria ou altera um contrato (id vazio = novo). */
export async function salvarContrato(x: Partial<ContratoExcedente>, quem: string): Promise<Cadastro> {
  const cad = await lerCadastro();
  const limpo: ContratoExcedente = {
    id: x.id || `e${Date.now()}`,
    codigoempresa: x.codigoempresa ? Number(x.codigoempresa) : null,
    codigocliente: x.codigocliente ? Number(x.codigocliente) : null,
    nome: String(x.nome ?? "").trim().slice(0, 120),
    franquia: Math.max(0, Math.round(Number(x.franquia) || 0)),
    valor: Math.round((Number(x.valor) || 0) * 100) / 100,
    filial: !!x.filial,
    qtdManual: x.qtdManual == null || String(x.qtdManual) === "" ? null : Math.max(0, Math.round(Number(x.qtdManual))),
    obs: String(x.obs ?? "").slice(0, 300),
  };
  const i = cad.contratos.findIndex((c) => c.id === limpo.id);
  if (i >= 0) cad.contratos[i] = limpo; else cad.contratos.push(limpo);
  cad.atualizadoEm = new Date().toISOString();
  cad.atualizadoPor = quem;
  await gravar(cad);
  return cad;
}

export async function excluirContrato(id: string, quem: string): Promise<Cadastro> {
  const cad = await lerCadastro();
  cad.contratos = cad.contratos.filter((c) => c.id !== id);
  cad.atualizadoEm = new Date().toISOString();
  cad.atualizadoPor = quem;
  await gravar(cad);
  return cad;
}

/** "2026-12" (faturamento) -> "2026-11" (folha). */
export function folhaDoFaturamento(comp: string): string {
  const [a, m] = comp.split("-").map(Number);
  return new Date(Date.UTC(a, m - 2, 1)).toISOString().slice(0, 7);
}

/** Funcionários distintos no cálculo Mensal da empresa na competência da folha. */
async function processados(codigoempresa: number, folha: string): Promise<number | null> {
  const r = await questor("GET", "/rh/liquidos", { query: { codigoempresa, competencia: folha, tipo_calculo: 1, incluir_zerados: true } });
  if (r.status !== 200) return null;
  const dados = (r.json as { dados?: { codigofunccontr?: number }[] } | null)?.dados ?? [];
  return new Set(dados.map((d) => d.codigofunccontr)).size;
}

/** Calcula a competência de faturamento inteira (consulta o Questor 8 empresas por vez). */
export async function calcular(comp: string): Promise<{ folha: string; linhas: LinhaExcedente[]; total: number; falhas: number }> {
  const folha = folhaDoFaturamento(comp);
  const cad = await lerCadastro();
  const empresas = [...new Set(cad.contratos.filter((c) => c.qtdManual == null).map((c) => c.codigoempresa).filter((c): c is number => !!c))];
  const qtd = new Map<number, number | null>();
  for (let i = 0; i < empresas.length; i += 8) {
    const lote = empresas.slice(i, i + 8);
    const res = await Promise.all(lote.map((e) => processados(e, folha).catch(() => null)));
    lote.forEach((e, j) => qtd.set(e, res[j]));
  }
  let falhas = 0;
  const linhas: LinhaExcedente[] = cad.contratos.map((c) => {
    let proc: number | null = null;
    let origem: LinhaExcedente["origem"] = "sem_dado";
    let aviso: string | null = null;
    if (c.qtdManual != null) { proc = c.qtdManual; origem = "manual"; }
    else if (c.codigoempresa) {
      proc = qtd.get(c.codigoempresa) ?? null;
      if (proc == null) { falhas++; aviso = "O Questor não respondeu para esta empresa."; } else origem = "questor";
    }
    const dupl = !!c.codigoempresa && cad.contratos.filter((o) => o.codigoempresa === c.codigoempresa).length > 1;
    if (origem === "questor" && dupl) aviso = "Empresa com matriz e filial em linhas separadas: o Questor ainda soma os estabelecimentos. Informe a quantidade à mão.";
    else if (origem === "questor" && proc === 0) aviso = `Folha de ${folha.split("-").reverse().join("/")} sem funcionários processados (ainda não calculada?).`;
    const exc = proc == null ? 0 : Math.max(0, proc - c.franquia);
    return { ...c, processados: proc, origem, excedente: exc, total: Math.round(exc * c.valor * 100) / 100, aviso };
  });
  const total = Math.round(linhas.reduce((s, l) => s + l.total, 0) * 100) / 100;
  return { folha, linhas, total, falhas };
}
