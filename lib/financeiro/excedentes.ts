// Excedentes da folha (ticket #1464).
// Cada cliente tem uma franquia de funcionários no contrato (ex.: "4 FUN + 1 PL" = 5) e um valor por
// funcionário que passar dela. Excedente = máx(0, processados na folha − franquia) × valor.
// A competência é a da FOLHA: o Financeiro lança o serviço variável 59 "Excedentes" com a competência da
// folha (no fim do mês, já com a folha calculada) e ele vai no boleto do mês seguinte. Processados = funcionários distintos no cálculo Mensal (tipo 1) da
// empresa no Questor (/rh/qtd-funcionarios, por estabelecimento). Exceções usam a quantidade à mão.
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
  /** Estabelecimento no Questor (1 = matriz). Vazio = soma de todos os estabelecimentos da empresa. */
  codigoestab: number | null;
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
    codigoestab: x.codigoestab ? Number(x.codigoestab) : null,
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

/** Funcionários no cálculo Mensal (tipo 1) da folha, por empresa e estabelecimento (/rh/qtd-funcionarios). */
async function quantidades(folha: string): Promise<Map<string, number> | null> {
  const r = await questor("GET", "/rh/qtd-funcionarios", { query: { competencia: folha, tipo_calculo: 1 } });
  if (r.status !== 200) return null;
  const lista = (Array.isArray(r.json) ? r.json : ((r.json as { dados?: unknown[] } | null)?.dados ?? [])) as { codigoempresa: number; codigoestab: number; qtdfuncionarios: number; qtd_empregados?: number; qtd_outros?: number }[];
  const m = new Map<string, number>();
  // Só empregados (eSocial 101–111): sem pró-labore (721–723), regra do Financeiro (Graciele, 19/12/2026).
  // Estagiários (qtd_outros) também ficam de fora; para contar, defina EXCEDENTES_CONTA_ESTAGIARIO=sim.
  const contaEstagiario = process.env.EXCEDENTES_CONTA_ESTAGIARIO === "sim";
  for (const x of lista) {
    const n = x.qtd_empregados == null ? Number(x.qtdfuncionarios) || 0 : (Number(x.qtd_empregados) || 0) + (contaEstagiario ? Number(x.qtd_outros) || 0 : 0);
    for (const k of [`${x.codigoempresa}-${x.codigoestab}`, `${x.codigoempresa}-*`]) m.set(k, (m.get(k) ?? 0) + n);
  }
  return m;
}

/** Calcula a competência (da folha) inteira, numa chamada ao Questor. */
export async function calcular(comp: string): Promise<{ folha: string; linhas: LinhaExcedente[]; total: number; falhas: number }> {
  const folha = comp;
  const cad = await lerCadastro();
  const qtd = await quantidades(folha);
  if (!qtd) throw new Error("O Questor não respondeu a quantidade de funcionários. Tente de novo.");
  const semFolha = qtd.size === 0;
  const chave = (c: ContratoExcedente) => `${c.codigoempresa}-${c.codigoestab ?? "*"}`;
  const linhas: LinhaExcedente[] = cad.contratos.map((c) => {
    let proc: number | null = null;
    let origem: LinhaExcedente["origem"] = "sem_dado";
    let aviso: string | null = null;
    if (c.qtdManual != null) { proc = c.qtdManual; origem = "manual"; }
    else if (c.codigoempresa) { proc = qtd.get(chave(c)) ?? 0; origem = "questor"; }
    else aviso = "Sem código do Questor: informe o código ou a quantidade à mão.";
    const dupl = !!c.codigoempresa && c.qtdManual == null && cad.contratos.filter((o) => o.qtdManual == null && chave(o) === chave(c)).length > 1;
    if (dupl) aviso = "Mais de uma linha para a mesma empresa e estabelecimento: informe o estabelecimento (1 = matriz) em cada uma.";
    else if (origem === "questor" && proc === 0) aviso = semFolha ? `Folha de ${folha.split("-").reverse().join("/")} ainda não calculada.` : "Sem funcionários no cálculo mensal desta folha.";
    const exc = proc == null ? 0 : Math.max(0, proc - c.franquia);
    return { ...c, processados: proc, origem, excedente: exc, total: Math.round(exc * c.valor * 100) / 100, aviso };
  });
  const total = Math.round(linhas.reduce((s, l) => s + l.total, 0) * 100) / 100;
  return { folha, linhas, total, falhas: 0 };
}

// ------------------------------------------------------------------ lançamento no faturamento

export const SERVICO_EXCEDENTES = Number(process.env.SERVICO_EXCEDENTES ?? 59);
const ESCRITORIOS_EXC = [1, 2, 893];

export interface ResultadoLanc { id: string; codigocliente: number | null; nome: string; valor: number; ok: boolean; situacao: "lancado" | "ja_lancado" | "simulado" | "pulado" | "erro"; mensagem: string }

/** Último dia do mês (data do serviço variável, igual ao que o Financeiro lança à mão). */
function ultimoDia(comp: string): string {
  const [a, m] = comp.split("-").map(Number);
  return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
}

/**
 * Lança o serviço variável 59 de cada cliente com excedente na competência.
 * Pula quem já tem o 59 lançado nessa competência (lançado à mão ou numa rodada anterior) e linhas com aviso
 * de cadastro. `ids` limita aos clientes marcados na tela. simular = dry_run na API (nada gravado).
 */
export async function lancar(comp: string, simular: boolean, quem: string, ids?: string[]): Promise<ResultadoLanc[]> {
  const { linhas } = await calcular(comp);
  const alvo = linhas.filter((l) => l.total > 0 && (!ids?.length || ids.includes(l.id)));
  const out: ResultadoLanc[] = [];
  for (const l of alvo) {
    const base = { id: l.id, codigocliente: l.codigocliente, nome: l.nome, valor: l.total };
    if (!l.codigocliente) { out.push({ ...base, ok: false, situacao: "pulado", mensagem: "Sem código do cliente financeiro no cadastro." }); continue; }
    if (l.aviso && /mesma empresa/.test(l.aviso)) { out.push({ ...base, ok: false, situacao: "pulado", mensagem: l.aviso }); continue; }
    // O Excedente pode estar em qualquer escritório (ex.: ST VEST Cambuí é faturada pela PHD Negócios, escritório 2).
    type Item = { codigoservicoescrit: number; competencia: string; valor: number; documento?: string | null; escritorio: number };
    const porEsc = await Promise.all(ESCRITORIOS_EXC.map(async (esc) => {
      const ex = await questor("GET", "/financeiro/servicos-variaveis", { query: { codigocliente: l.codigocliente, situacao: "todos", escritorio: esc } });
      return (((ex.json as { itens?: Item[] } | null)?.itens ?? []) as Item[]).map((i) => ({ ...i, escritorio: esc }));
    }));
    const doServico = porEsc.flat().filter((i) => i.codigoservicoescrit === SERVICO_EXCEDENTES);
    const ja = doServico.find((i) => i.competencia === comp);
    if (ja) {
      const dif = Math.abs((Number(ja.valor) || 0) - l.total) > 0.009;
      out.push({ ...base, ok: true, situacao: "ja_lancado", mensagem: `Já lançado (${Number(ja.valor).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}${ja.documento ? ` · ${ja.documento}` : ""}${ja.escritorio !== 1 ? ` · escritório ${ja.escritorio}` : ""})${dif ? " — valor diferente do calculado" : ""}.` });
      continue;
    }
    // Lança no escritório em que o cliente já teve Excedente (o mais recente); sem histórico, no 1.
    const ultimo = [...doServico].sort((a, b) => b.competencia.localeCompare(a.competencia))[0];
    const escritorio = ultimo?.escritorio ?? 1;
    const corpo = {
      codigocliente: l.codigocliente, codigoservicoescrit: SERVICO_EXCEDENTES, competencia: comp,
      vencimento: ultimoDia(comp), valor: l.total, parcelas: 1, escritorio,
      descricao: `Excedentes folha ${comp.split("-").reverse().join("/")}: ${l.excedente} func. x ${l.valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}`,
    };
    const r = await questor("POST", "/financeiro/servicos-variaveis", { query: { dry_run: simular }, corpo, usuario: quem, idempotencia: `nucleo-exc-${l.codigocliente}-${comp}-${Math.round(l.total * 100)}${simular ? `-sim-${Date.now()}` : ""}` });
    if (r.status >= 300) {
      const j = r.json as { detail?: unknown; error?: string } | null;
      out.push({ ...base, ok: false, situacao: "erro", mensagem: String(j?.error ?? (typeof j?.detail === "string" ? j.detail : JSON.stringify(j?.detail ?? r.status))).slice(0, 200) });
    } else {
      const onde = escritorio !== 1 ? ` (escritório ${escritorio})` : ultimo ? "" : " (escritório 1; cliente sem Excedente anterior)";
      out.push({ ...base, ok: true, situacao: simular ? "simulado" : "lancado", mensagem: (simular ? "Seria lançado" : "Lançado no Questor, entra no próximo faturamento") + onde + "." });
    }
  }
  return out;
}

// ------------------------------------------------------------------ vínculo com a O.S. do Paralegal

/** Contrato de excedente do cliente financeiro (o código da O.S. é o código do cliente). */
export async function contratoDoCliente(codigocliente: number): Promise<ContratoExcedente | null> {
  const cad = await lerCadastro();
  return cad.contratos.find((c) => c.codigocliente === codigocliente && !c.codigoestab) ?? cad.contratos.find((c) => c.codigocliente === codigocliente) ?? null;
}

/**
 * Cria ou atualiza o contrato a partir da O.S. (campos Franquia de CLTs e Valor por excedente).
 * Franquia e valor vazios = não mexe. Mantém estabelecimento, filial e observação já cadastrados.
 */
/** Código da empresa no Questor ligada a um cliente do financeiro (estab 1 quando houver filiais). */
export async function empresaDoCliente(codigocliente: number): Promise<number | null> {
  const r = await questor("GET", "/empresas/cadastro", { query: { apenas_ativas: "false" } });
  if (r.status !== 200) return null;
  const lista = ((r.json as { dados?: { codigoempresa: number; codigoestab?: number; codigocliente?: number | null }[] })?.dados ?? []).filter((e) => Number(e.codigocliente) === codigocliente);
  const e = lista.find((x) => Number(x.codigoestab ?? 1) === 1) ?? lista[0];
  return e ? Number(e.codigoempresa) : null;
}

export async function salvarDaOS(d: { codigoempresa: number | null; codigocliente: number; nome: string; franquia: number; valor: number; os: string }, quem: string): Promise<ContratoExcedente> {
  const atual = await contratoDoCliente(d.codigocliente);
  // A O.S. só precisa do código financeiro: a empresa do Questor (para contar os funcionários) é achada por ele.
  if (!d.codigoempresa && !atual?.codigoempresa) d = { ...d, codigoempresa: await empresaDoCliente(d.codigocliente) };
  const contrato: Partial<ContratoExcedente> = {
    ...(atual ?? { filial: false, codigoestab: null, qtdManual: null }),
    id: atual?.id,
    codigoempresa: d.codigoempresa ?? atual?.codigoempresa ?? null,
    codigocliente: d.codigocliente,
    nome: atual?.nome || d.nome,
    franquia: d.franquia,
    valor: d.valor,
    obs: `Pela O.S. ${d.os} (${quem}, ${new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })})`,
  };
  const erro = validarContrato(contrato);
  if (erro) throw new Error(erro);
  const cad = await salvarContrato(contrato, quem);
  return cad.contratos.find((c) => c.codigocliente === d.codigocliente && (!atual || c.id === atual.id))!;
}
