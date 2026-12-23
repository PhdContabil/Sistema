// Cliente server-side da API Questor. NUNCA importe isto em um componente client:
// a chave X-API-Key só pode existir no servidor (LGPD / dados PII).
import type { ConciliacaoResponse } from "./conciliacao";
import type {
  AnaliseLimiteResponse, DctfwebResponse, IcmsDifalResponse, IcmsCompetenciaResponse,
} from "./fiscal";
import type { ConsolidacaoResponse, SocioItem } from "./contabil";
import type { PerfilResponse } from "./dissidio-tipos";
import type { FuncionariosAtivosResponse } from "./trabalhista";
import type { PlanoInforme } from "./informe-rendimentos";
import type { PlanoLucro, PlanoAjuste } from "./lucros-distribuidos";

const BASE = process.env.QUESTOR_API_URL ?? "https://phdfibra.dyndns.org";
const KEY = process.env.QUESTOR_API_KEY;
const WRITE_KEY = process.env.QUESTOR_WRITE_KEY;

export class QuestorError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function get<T>(path: string): Promise<T> {
  if (!KEY) {
    throw new QuestorError(
      "QUESTOR_API_KEY não configurada no servidor. Defina a variável de ambiente.",
      500
    );
  }
  // Uma nova tentativa se a conexão com a API cair no meio ("fetch failed" — oscilação de rede/dyndns).
  const buscar = () => fetch(`${BASE}${path}`, {
    headers: { "X-API-Key": KEY },
    // dados lidos em tempo real; sem cache do Next
    cache: "no-store",
  });
  let res: Response;
  try { res = await buscar(); }
  catch {
    await new Promise((r) => setTimeout(r, 1500));
    try { res = await buscar(); }
    catch { throw new QuestorError("Não foi possível conectar à API do Questor (servidor fora do ar ou rede instável). Tente de novo em instantes.", 503); }
  }
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = await res.json();
      const d = body?.detail ?? detail;
      detail = Array.isArray(d)
        ? d.map((x: { loc?: unknown[]; msg?: string }) => `${(x.loc ?? []).slice(-1)[0] ?? ""}: ${x.msg ?? ""}`).join("; ")
        : typeof d === "string" ? d : JSON.stringify(d);
    } catch {
      /* ignore */
    }
    throw new QuestorError(`Erro ${res.status} na API Questor: ${detail}`, res.status);
  }
  return (await res.json()) as T;
}

export function getConciliacaoHonorarios(cnpj?: string, detalhado = false): Promise<ConciliacaoResponse> {
  const q = new URLSearchParams();
  if (cnpj) q.set("cnpj", cnpj);
  if (detalhado) q.set("detalhado", "true");
  const qs = q.toString() ? `?${q.toString()}` : "";
  return get<ConciliacaoResponse>(`/fiscal/conciliacao-honorarios${qs}`);
}

export interface EmpresaCadastro {
  codigoempresa: number;
  nome: string | null;
  cnpj: string | null;
  ativa: boolean;
}

/** Cadastro de empresas. `apenasAtivas=false` traz também as encerradas. */
export function getEmpresas(apenasAtivas = true): Promise<{ total: number; dados: EmpresaCadastro[] }> {
  const qs = apenasAtivas ? "" : "?apenas_ativas=false";
  return get<{ total: number; dados: EmpresaCadastro[] }>(`/empresas${qs}`);
}

/**
 * Cadastro detalhado de uma empresa (endereço, sócios etc.) por código Questor.
 * Usado no mail-merge de contratos, migrado do Paralegal System
 * (`/api/questor/empresas/cadastro?codigoempresa=...&detalhado=true`).
 * O formato exato dos campos varia conforme o Questor; por isso o tipo é solto.
 */
export interface EmpresaCadastroDetalhado {
  codigoempresa?: number | string;
  nomeempresa?: string | null;
  nome?: string | null;
  tipologradouro?: string | null;
  enderecoestab?: string | null;
  endereco?: string | null;
  numenderestab?: string | number | null;
  numero?: string | number | null;
  complenderestab?: string | null;
  complemento?: string | null;
  bairroenderestab?: string | null;
  bairro?: string | null;
  nomemunic?: string | null;
  cidade?: string | null;
  siglaestado?: string | null;
  uf?: string | null;
  cependerestab?: string | null;
  cep?: string | null;
  inscrfederal?: string | null;
  cnpj?: string | null;
  email?: string | null;
  socios?: SocioContratoQuestor[];
  quadrosocietario?: SocioContratoQuestor[];
  [chave: string]: unknown;
}

export interface SocioContratoQuestor {
  nomesocio?: string | null;
  nome?: string | null;
  inscrfederal?: string | null;
  cpf?: string | null;
  dddcelular?: string | null;
  dddfone?: string | null;
  numerocelular?: string | null;
  numerofone?: string | null;
  email?: string | null;
  codigosocio?: string | number | null;
  codigo?: string | number | null;
  [chave: string]: unknown;
}

// ---- Financeiro: títulos a receber em aberto (relatório Inadimplentes e Contas a Receber) ----
export interface TituloAberto {
  id: string; documento: string; descricao: string; competencia: string; vencimento: string;
  valor_original: number; valor_atualizado: number; multa?: number; juros?: number; dias_atraso: number; situacao: "VENCIDO" | "A_VENCER";
}
export interface ClienteTitulos {
  codigocliente: number; codigoempresa: number | null; cnpj: string; razao: string;
  titulos: TituloAberto[]; totais: { qtd: number; valor_original: number; valor_atualizado: number };
}

/** Mesmo cálculo do relatório (juros e multa após 31 dias, data base = hoje). */
export async function getTitulosAbertos(opts: { codigoempresa?: number; resumo?: boolean; escritorio?: number } = {}): Promise<ClienteTitulos[]> {
  // Mesmos parâmetros do relatório do Questor Financeiro (Inadimplentes e Contas a Receber):
  // vencimentos de 01/01/2000 até hoje, juros e multa calculados sempre na data da consulta.
  const hoje = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const p = new URLSearchParams({
    calcular_juros: "true",
    data_inicial: "2000-01-01",
    data_final: hoje,
    data_base_juros: hoje,
  });
  if (opts.escritorio) p.set("escritorio", String(opts.escritorio));
  if (opts.codigoempresa) p.set("codigoempresa", String(opts.codigoempresa));
  if (opts.resumo) p.set("resumo", "true");
  const r = await get<{ clientes: ClienteTitulos[] }>(`/financeiro/titulos-abertos?${p}`);
  return r.clientes ?? [];
}

export async function getEmpresaCadastroDetalhado(codigoEmpresa: string | number, incluirEncerradas = false): Promise<EmpresaCadastroDetalhado> {
  const resp = await get<EmpresaCadastroDetalhado | EmpresaCadastroDetalhado[] | { dados: EmpresaCadastroDetalhado[] }>(
    `/empresas/cadastro?codigoempresa=${encodeURIComponent(String(codigoEmpresa))}&detalhado=true${incluirEncerradas ? "&apenas_ativas=false" : ""}`
  );
  const linhas = Array.isArray(resp) ? resp : Array.isArray((resp as { dados?: unknown }).dados) ? (resp as { dados: EmpresaCadastroDetalhado[] }).dados : [resp as EmpresaCadastroDetalhado];
  const d = linhas[0];
  if (!d) throw new QuestorError("Empresa não encontrada no Questor.", 404);
  return d;
}

/** Todos os estabelecimentos (matriz + filiais) de uma empresa — uma linha por estab. */
export async function getEstabelecimentos(codigoEmpresa: string | number): Promise<EmpresaCadastroDetalhado[]> {
  const resp = await get<EmpresaCadastroDetalhado | EmpresaCadastroDetalhado[] | { dados: EmpresaCadastroDetalhado[]; estabelecimentos?: EmpresaCadastroDetalhado[] }>(
    `/empresas/cadastro?codigoempresa=${encodeURIComponent(String(codigoEmpresa))}&detalhado=true`
  );
  const r = resp as { dados?: EmpresaCadastroDetalhado[]; estabelecimentos?: EmpresaCadastroDetalhado[] };
  const linhas = Array.isArray(resp) ? resp : Array.isArray(r.dados) ? r.dados : [resp as EmpresaCadastroDetalhado];
  // Alguns formatos trazem os estabelecimentos dentro da empresa.
  const dentro = linhas.flatMap((l) => (Array.isArray((l as { estabelecimentos?: unknown }).estabelecimentos) ? ((l as { estabelecimentos: EmpresaCadastroDetalhado[] }).estabelecimentos.map((e) => ({ ...l, ...e, estabelecimentos: undefined }))) : []));
  return dentro.length ? dentro : linhas;
}

/** Consolidação Departamental: agregados por empresa e mês (valor + quantidade). */
export function getConsolidacaoDepartamental(
  params: { ano: number; cnpj?: string; codigoempresa?: number }
): Promise<ConsolidacaoResponse> {
  const q = new URLSearchParams();
  q.set("ano", String(params.ano));
  if (params.cnpj) q.set("cnpj", params.cnpj);
  if (params.codigoempresa) q.set("codigoempresa", String(params.codigoempresa));
  return get<ConsolidacaoResponse>(`/contabil/consolidacao-departamental?${q.toString()}`);
}

/** Quadro societário. Por padrão só os sócios atuais. */
export function getSocios(incluirDesligados = false): Promise<{ total: number; dados: SocioItem[] }> {
  const qs = incluirDesligados ? "?incluir_desligados=true" : "";
  return get<{ total: number; dados: SocioItem[] }>(`/rh/socios${qs}`);
}

/**
 * Perfil da carteira por ANO-CALENDÁRIO: médias mensais de cada ano e o
 * honorário vigente no fim de cada um. É a base da Análise de Dissídio.
 */
export function getPerfilEmpresas(
  params: { anos: number[]; detalhado?: boolean; regime?: string; codigoempresa?: number }
): Promise<PerfilResponse> {
  const q = new URLSearchParams();
  q.set("anos", params.anos.join(","));
  if (params.detalhado) q.set("detalhado", "true");
  if (params.regime) q.set("regime", params.regime);
  if (params.codigoempresa) q.set("codigoempresa", String(params.codigoempresa));
  return get<PerfilResponse>(`/empresas/perfil?${q.toString()}`);
}

export function getAnaliseLimite(params: { ano?: number; cnpj?: string } = {}): Promise<AnaliseLimiteResponse> {
  const q = new URLSearchParams();
  if (params.ano) q.set("ano", String(params.ano));
  if (params.cnpj) q.set("cnpj", params.cnpj);
  const qs = q.toString() ? `?${q.toString()}` : "";
  return get<AnaliseLimiteResponse>(`/fiscal/analise-limite${qs}`);
}

export function getDctfwebObrigadas(params: { ano?: number; mes?: number; origem?: string; cnpj?: string } = {}): Promise<DctfwebResponse> {
  const q = new URLSearchParams();
  if (params.ano) q.set("ano", String(params.ano));
  if (params.mes) q.set("mes", String(params.mes));
  if (params.origem) q.set("origem", params.origem);
  if (params.cnpj) q.set("cnpj", params.cnpj);
  const qs = q.toString() ? `?${q.toString()}` : "";
  return get<DctfwebResponse>(`/fiscal/dctfweb-obrigadas${qs}`);
}

/** Grupos de processamento do DP: empresa -> grupo (leitura, grátis). */
export function getGruposProcessamento(): Promise<{ total?: number; dados: { codigoempresa: number | string; codigogrupoproc: number | null; descrgrupoproc: string | null }[] }> {
  return get(`/rh/grupos-processamento`);
}

/**
 * ICMS DIFAL — referência real por empresa/estabelecimento/competência/tipo.
 * Painel de leitura em Apuração de Impostos; `meses` é o tamanho da janela
 * (1–36, padrão 6 na própria API).
 */
export function getIcmsDifal(
  params: { meses?: number; cnpj?: string; codigoempresa?: number; competencia?: string; tipo_imposto?: string; incluir_zerados?: boolean } = {}
): Promise<IcmsDifalResponse> {
  const q = new URLSearchParams();
  if (params.meses) q.set("meses", String(params.meses));
  if (params.cnpj) q.set("cnpj", params.cnpj);
  if (params.codigoempresa) q.set("codigoempresa", String(params.codigoempresa));
  if (params.competencia) q.set("competencia", params.competencia);
  if (params.tipo_imposto) q.set("tipo_imposto", params.tipo_imposto);
  if (params.incluir_zerados) q.set("incluir_zerados", "true");
  const qs = q.toString() ? `?${q.toString()}` : "";
  return get<IcmsDifalResponse>(`/fiscal/icms-difal${qs}`);
}

/** Funcionários ativos (sem dados de salário) — usado só como sugestão na Folha de Pagamento. */
export function getFuncionariosAtivos(cnpj?: string): Promise<FuncionariosAtivosResponse> {
  const qs = cnpj ? `?cnpj=${encodeURIComponent(cnpj)}` : "";
  return get<FuncionariosAtivosResponse>(`/rh/funcionarios-ativos${qs}`);
}

export function hasApiKey(): boolean {
  return Boolean(KEY);
}

// ---------------------------------------------------------------------------
// Cadastro de Empresa (escrita) — migrado de cadastro-empresa.js do Paralegal
// System (index.html antigo). Diferente de tudo acima, isto ESCREVE no
// Questor (cria empresa + sócios). A QUESTOR_API_KEY hoje está documentada
// como "somente-leitura" — os endpoints de escrita abaixo são o melhor
// palpite a partir do comportamento do sistema antigo (POST em
// "/cadastro-empresa" com {dados, dry_run, confirmar}, resposta com
// {ok, codigoempresa, codigocliente, tabelas, avisos} ou {erro/detail}).
// Se a chave/API real usar outro caminho, ajustar só as constantes de path
// abaixo — o resto (validação, tipos, dry-run) não muda.
// ---------------------------------------------------------------------------

/** Quem gravou: a API transforma o X-Usuario (e-mail) no usuário do Questor. Obrigatório nas gravações. */
function cabUsuario(body: unknown, usuario?: string): Record<string, string> {
  const u = usuario ?? (body && typeof body === "object" && typeof (body as { usuario?: unknown }).usuario === "string" ? (body as { usuario: string }).usuario : "");
  return u ? { "X-Usuario": u } : {};
}

async function post<T>(path: string, body: unknown, opts?: { idempotencyKey?: string; usuario?: string }): Promise<{ ok: boolean; status: number; corpo: T }> {
  if (!WRITE_KEY) {
    throw new QuestorError("QUESTOR_WRITE_KEY não configurada no servidor. Defina a variável de ambiente (chave de escrita, separada da QUESTOR_API_KEY de leitura).", 500);
  }
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json", "X-Write-Key": WRITE_KEY,
      ...(opts?.idempotencyKey ? { "Idempotency-Key": opts.idempotencyKey } : {}),
      ...cabUsuario(body, opts?.usuario),
    },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  let corpo: T;
  try {
    corpo = (await res.json()) as T;
  } catch {
    corpo = {} as T;
  }
  return { ok: res.ok, status: res.status, corpo };
}

export interface LookupItem {
  // A API do Questor devolve codigo como numero pra algumas listas
  // (naturezas juridicas, enquadramentos, etc.) e como string pra outras
  // (estados, CNAEs) -- mantem solto e deixa o <select> (HTML) lidar com a
  // conversao pra string.
  codigo: string | number;
  descricao: string;
  [chave: string]: unknown;
}

const LOOKUP_PATHS: Record<string, string> = {
  "naturezas-juridicas": "/lookups/naturezas-juridicas",
  enquadramentos: "/lookups/enquadramentos",
  "tabelas-feriado": "/lookups/tabelas-feriado",
  "tipos-logradouro": "/lookups/tipos-logradouro",
  estados: "/lookups/estados",
};

export type TipoLookupCadastro = keyof typeof LOOKUP_PATHS;

/** Listas fixas usadas no formulário de Cadastro de Empresa (natureza jurídica, enquadramento, tabela de feriado, tipo de logradouro, estados). */
export async function getLookupCadastroEmpresa(tipo: TipoLookupCadastro): Promise<LookupItem[]> {
  const path = LOOKUP_PATHS[tipo];
  if (!path) throw new QuestorError(`Lookup desconhecido: ${tipo}`, 400);
  // A API real do Questor envelopa toda lista em {total, dados: [...]},
  // nunca devolve um array solto — confirmado testando /lookups/* direto.
  const resp = await get<{ total?: number; dados?: LookupItem[] } | LookupItem[]>(path);
  return Array.isArray(resp) ? resp : (resp.dados ?? []);
}

/** Municípios de uma UF — usado no formulário de Cadastro de Empresa. */
export async function getLookupMunicipios(uf: string): Promise<LookupItem[]> {
  const resp = await get<{ total?: number; dados?: LookupItem[] } | LookupItem[]>(`/lookups/municipios?uf=${encodeURIComponent(uf)}`);
  return Array.isArray(resp) ? resp : (resp.dados ?? []);
}

/** Busca de CNAE por texto ou código — usado no formulário de Cadastro de Empresa. */
export async function buscarCnaes(q: string): Promise<LookupItem[]> {
  const resp = await get<{ total?: number; dados?: LookupItem[] } | LookupItem[]>(`/lookups/cnaes?q=${encodeURIComponent(q)}`);
  return Array.isArray(resp) ? resp : (resp.dados ?? []);
}
/** Sugere o próximo código de empresa livre num intervalo (padrão 1–1999, igual ao Paralegal System antigo). */
export async function proximoCodigoCadastroEmpresa(inicio = 1, fim = 1999): Promise<string | null> {
  const resp = await get<{ dados?: Array<{ codigo?: string | number }> } | Array<{ codigo?: string | number }>>(
    `/cadastro/proximo-codigo?inicio=${inicio}&fim=${fim}`
  );
  const lista = Array.isArray(resp) ? resp : (resp.dados ?? []);
  const codigo = lista[0]?.codigo;
  return codigo != null ? String(codigo) : null;
}

export interface SocioCadastroEmpresa {
  nomesocio: string;
  inscrfederal: string;
  datanasc?: string;
  datainicial: string;
  estadocivil?: string;
  numerorg?: string;
  siglaestadorg?: string;
  datarg?: string;
  nomemae: string;
  nomepai: string;
  declarafisicaescrit?: string;
  quantcotas?: string;
  percentcotas?: string;
  dddfone?: number;
  numerofone?: number;
  email?: string;
  // Endereco proprio do socio -- codigotipolograd/siglaestado/codigomunic
  // reaproveitam os mesmos nomes de campo (e valores) do endereco da
  // empresa; as colunas de texto sao sufixadas "socio".
  codigotipolograd?: string;
  siglaestado?: string;
  codigomunic?: string;
  enderecosocio?: string;
  numendersocio?: string;
  bairroendersocio?: string;
  cependersocio?: string;
  datainiciosocio?: string;
}

export interface DadosCadastroEmpresa {
  codigoempresa: string;
  nomeempresa: string;
  nomefantasia?: string;
  inscrfederal: string;
  tipoinscr?: number; // 1 = CPF, 2 = CNPJ
  codigonaturjurid: string;
  tipoenquad: string;
  codigotabferiado: string;
  datainicioativ: string;
  codigoativfederal: string;
  codigotipolograd: string;
  enderecoestab: string;
  numenderestab: string;
  complenderestab?: string;
  bairroenderestab?: string;
  siglaestado: string;
  codigomunic: string;
  cependerestab?: string;
  dddfone?: number;
  numerofone?: number;
  email?: string;
  capitalsocial?: string;
  valornominalcotas?: string;
  tiporegist?: number;
  numeroregist?: string;
  inscrmunic?: string;
  inscrestad?: string;
  apelidoestab?: string; // MEI: código financeiro do salão (53278 = avulso)
  socios: SocioCadastroEmpresa[];
}

export interface RespostaCadastroEmpresa {
  ok?: boolean;
  dry_run?: boolean;
  inscrfederal?: string;
  log_id?: string | number | null;
  reaproveitado?: boolean;
  codigoempresa?: string | number;
  codigocliente?: string | number;
  tabelas?: string[];
  avisos?: string[];
  erro?: unknown;
  detail?: unknown;
}

/**
 * Cria (ou pré-visualiza, com dryRun=true) uma empresa nova no Questor, igual
 * ao POST /api/cadastro-empresa do Paralegal System antigo. Só realmente
 * grava quando dryRun=false e confirmar=true — mesma trava dupla do sistema
 * original (o "Pré-visualizar" chama com dry_run, o "Confirmar" chama com
 * confirmar:true).
 */
export async function criarCadastroEmpresa(
  dados: DadosCadastroEmpresa,
  opts: { dryRun: boolean; confirmar: boolean; idempotencyKey?: string; usuario?: string }
): Promise<{ ok: boolean; status: number; corpo: RespostaCadastroEmpresa }> {
  const query = new URLSearchParams({ dry_run: String(opts.dryRun) });
  // Sem o bloco "contrato" a API não grava pessoafincliente/servicocontrato
  // (parâmetros de cobrança). O Access sempre gravava com caixa 2 e
  // vencimento dia 10 -- mantém o mesmo padrão quando o formulário não manda.
  const comContrato = { contrato: { codigocaixaconta: 2, diavcto: 10 }, ...dados };
  return post<RespostaCadastroEmpresa>(`/cadastro/empresa?${query.toString()}`, comContrato, { idempotencyKey: opts.idempotencyKey, usuario: opts.usuario });
}

/** Cadastro Avulso: cliente só no financeiro (pessoa + pessoafinanceiro + endereço + contatos + contrato), sem empresa. */
export interface DadosCadastroAvulso {
  tipoinscr: number; // 1 = CPF, 2 = CNPJ
  nome: string;
  inscrfederal: string;
  cep: string;
  codigotipolograd: number;
  endereco: string;
  numero: string;
  complemento?: string;
  bairro: string;
  siglaestado: string;
  codigomunic: number;
  dddfone: number;
  numerofone: number;
  email: string;
}

export async function criarCadastroAvulso(
  dados: DadosCadastroAvulso,
  opts: { dryRun?: boolean; usuario?: string } = {}
): Promise<{ ok: boolean; status: number; corpo: Record<string, unknown> }> {
  // Converte o formulário do Núcleo para o PessoaFinanceiroIn da API.
  const numero = parseInt(String(dados.numero).replace(/\D/g, ""), 10);
  const corpo = {
    nome: dados.nome,
    tipoinscr: dados.tipoinscr,
    inscrfederal: String(dados.inscrfederal).replace(/\D/g, ""),
    endereco: {
      codigotipolograd: dados.codigotipolograd,
      logradouro: dados.endereco,
      numero: Number.isNaN(numero) ? null : numero,
      complemento: dados.complemento || null,
      bairro: dados.bairro,
      siglaestado: dados.siglaestado,
      codigomunic: dados.codigomunic,
      cep: String(dados.cep).replace(/\D/g, "") || null,
    },
    ddd: dados.dddfone || null,
    telefone: dados.numerofone ? String(dados.numerofone) : null,
    email: dados.email || null,
    // Mesmos parâmetros de cobrança que o Access gravava (caixa 2, vencimento dia 10).
    contrato: { codigocaixaconta: 2, diavcto: 10 },
  };
  return post<Record<string, unknown>>(`/cadastro/pessoa-financeiro?dry_run=${opts.dryRun ? "true" : "false"}`, corpo, { usuario: opts.usuario });
}

/**
 * ICMS por competência — DIFAL, substituição tributária e apuração.
 *
 * View `vw_icms_competencia`, com quatro códigos de imposto. NÃO é a mesma
 * coisa que `/fiscal/icms-difal`: esta inclui substituição tributária e
 * classifica por código de imposto; a outra, por texto derivado de CFOP. Os
 * totais não batem entre as duas, e isso é correto.
 *
 * Precedência dos filtros de período, definida pela própria API:
 * `competencia` > `ano` > `meses`.
 */
export async function getIcmsCompetencia(params: {
  meses?: number;
  ano?: number;
  competencia?: string;
  cnpj?: string;
  codigoempresa?: number;
  codigoestab?: number;
  codigoimposto?: string;
  incluir_zerados?: boolean;
} = {}): Promise<IcmsCompetenciaResponse> {
  const q = new URLSearchParams();
  if (params.competencia) q.set("competencia", params.competencia);
  else if (params.ano) q.set("ano", String(params.ano));
  else if (params.meses) q.set("meses", String(params.meses));
  if (params.cnpj) q.set("cnpj", params.cnpj);
  if (params.codigoempresa) q.set("codigoempresa", String(params.codigoempresa));
  if (params.codigoestab) q.set("codigoestab", String(params.codigoestab));
  if (params.codigoimposto) q.set("codigoimposto", params.codigoimposto);
  if (params.incluir_zerados) q.set("incluir_zerados", "true");

  const qs = q.toString();
  return get<IcmsCompetenciaResponse>(`/fiscal/icms-competencia${qs ? `?${qs}` : ""}`);
}

export interface CalendarioImpostoLinha {
  imposto: string;
  competencia: string;
  vencimentoquota1: string | null;
  vencimentoquota2?: string | null;
  vencimentoquota3?: string | null;
  quotas?: number;
  [chave: string]: unknown;
}

export interface CalendarioImpostoResponse {
  total: number;
  tem_mais?: boolean;
  dados: CalendarioImpostoLinha[];
  alertas?: { imposto: string; termina_em: string; [chave: string]: unknown }[];
  [chave: string]: unknown;
}

/**
 * Calendário de vencimento dos impostos (`vw_imposto_calendario`): o prazo que
 * o próprio Questor calculou, competência por competência, já com dia útil.
 * Par de `/fiscal/impostos-apurados` — aquele diz quanto, este diz quando.
 * Precedência dos filtros de período, definida pela API: `competencia` >
 * `ano` > `meses`.
 */
export function getImpostosCalendario(params: {
  competencia?: string; ano?: number; meses?: number; imposto?: string; limit?: number; offset?: number;
} = {}): Promise<CalendarioImpostoResponse> {
  const q = new URLSearchParams();
  if (params.competencia) q.set("competencia", params.competencia);
  else if (params.ano) q.set("ano", String(params.ano));
  else if (params.meses) q.set("meses", String(params.meses));
  if (params.imposto) q.set("imposto", params.imposto);
  if (params.limit) q.set("limit", String(params.limit));
  if (params.offset) q.set("offset", String(params.offset));
  const qs = q.toString();
  return get<CalendarioImpostoResponse>(`/fiscal/impostos-calendario${qs ? `?${qs}` : ""}`);
}

/** Cliente do financeiro (inclui avulsos, que não têm empresa contábil). GET /financeiro/clientes */
export interface ClienteFinanceiro {
  codigocliente: number;
  tipo: string; // "avulso" | "empresa"
  codigoempresa: number | null;
  nome: string;
  tipoinscr: number;
  inscrfederal: string;
  baixado: boolean;
  tipologradouro?: string | null;
  logradouro?: string | null;
  numero?: string | null;
  complemento?: string | null;
  bairro?: string | null;
  siglaestado?: string | null;
  nomemunic?: string | null;
  cep?: string | null;
  telefone?: string | null;
  email?: string | null;
  inscrestad?: string | null;
}

export async function buscarClientesFinanceiro(params: { cpf_cnpj?: string; nome?: string; incluirEmpresas?: boolean }): Promise<ClienteFinanceiro[]> {
  const qs = new URLSearchParams();
  if (params.cpf_cnpj) qs.set("cpf_cnpj", params.cpf_cnpj);
  if (params.nome) qs.set("nome", params.nome);
  if (params.incluirEmpresas) qs.set("incluir_empresas", "true");
  const resp = await get<{ total?: number; dados?: ClienteFinanceiro[] }>(`/financeiro/clientes?${qs.toString()}`);
  return resp.dados ?? [];
}
// ---------------------------------------------------------------------------
// Informe de Rendimentos (escrita) — módulo Contábil.
//
// Endpoint no ar na API do Questor (POST /contabil/informe-rendimentos, chave
// X-Write-Key). Padrão da API: dry_run=true — o parâmetro vai sempre explícito.
// Ver docs/informe-rendimentos-api-questor.md.
// ---------------------------------------------------------------------------

export interface RespostaInformeQuestor {
  ok?: boolean;
  dry_run?: boolean;
  /** Linhas que seriam (ou foram) gravadas, já com o SEQ definido pela API. */
  ecf?: Array<Record<string, unknown>>;
  f100?: Array<Record<string, unknown>>;
  avisos?: string[];
  /** true quando a mesma Idempotency-Key já tinha sido gravada: nada novo foi escrito. */
  repetido?: boolean;
  detail?: string;
  erro?: string;
}

export function hasWriteKey(): boolean {
  return Boolean(WRITE_KEY);
}

export async function lancarInformeRendimentos(
  plano: PlanoInforme,
  opts: { dryRun: boolean; idempotencyKey: string; usuario: string }
): Promise<{ ok: boolean; status: number; corpo: RespostaInformeQuestor }> {
  return post<RespostaInformeQuestor>(
    `/contabil/informe-rendimentos?dry_run=${opts.dryRun ? "true" : "false"}`,
    {
      codigoempresa: plano.codigoempresa,
      competencia: plano.competencia,
      tipo: plano.tipo,
      regime: plano.regime,
      ecf: plano.ecf.map(({ rotulo: _r, ...l }) => l),
      f100: plano.f100.map(({ rotulo: _r, ...l }) => l),
      usuario: opts.usuario,
    },
    { idempotencyKey: opts.idempotencyKey }
  );
}

/** Resposta de alterar/excluir: cada linha traz `acao` (atualizada, inserida, excluida). */
export interface RespostaAlteracaoInformeQuestor extends RespostaInformeQuestor {
  anterior?: unknown;
}

/** PATCH /contabil/informe-rendimentos/{empresa}: compara `atual` com `novo` e ajusta as linhas. */
export function alterarInformeRendimentos(
  codigoempresa: number,
  corpo: ReturnType<typeof import("./informe-rendimentos-alteracao").corpoAlterar>,
  opts: { dryRun: boolean; idempotencyKey: string }
) {
  return enviar<RespostaAlteracaoInformeQuestor>(
    "PATCH",
    `/contabil/informe-rendimentos/${codigoempresa}?dry_run=${opts.dryRun ? "true" : "false"}`,
    corpo,
    { idempotencyKey: opts.idempotencyKey }
  );
}

/** POST .../{empresa}/excluir (o DELETE com corpo nem sempre passa por proxies): apaga só as linhas informadas. */
export function excluirInformeRendimentos(
  codigoempresa: number,
  corpo: ReturnType<typeof import("./informe-rendimentos-alteracao").corpoExcluir>,
  opts: { dryRun: boolean; idempotencyKey: string }
) {
  return post<RespostaAlteracaoInformeQuestor>(
    `/contabil/informe-rendimentos/${codigoempresa}/excluir?dry_run=${opts.dryRun ? "true" : "false"}`,
    corpo,
    { idempotencyKey: opts.idempotencyKey }
  );
}

// ---------------------------------------------------------------------------
// Lucros Distribuídos (escrita) — módulo Contábil.
//
// Endpoints no ar na API do Questor (GET/POST/PATCH/DELETE em
// /contabil/lucros-distribuidos). Padrão: dry_run=true no POST e no PATCH,
// dry_run=false no DELETE — o parâmetro vai sempre explícito.
// Ver docs/lucros-distribuidos-api-questor.md.
// ---------------------------------------------------------------------------

async function enviar<T>(
  method: "PATCH" | "DELETE",
  path: string,
  body: unknown,
  opts?: { idempotencyKey?: string; usuario?: string }
): Promise<{ ok: boolean; status: number; corpo: T }> {
  if (!WRITE_KEY) {
    throw new QuestorError("QUESTOR_WRITE_KEY não configurada no servidor. Defina a variável de ambiente (chave de escrita, separada da QUESTOR_API_KEY de leitura).", 500);
  }
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      "X-Write-Key": WRITE_KEY,
      ...(opts?.idempotencyKey ? { "Idempotency-Key": opts.idempotencyKey } : {}),
      ...cabUsuario(body, opts?.usuario),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  let corpo: T;
  try {
    corpo = (await res.json()) as T;
  } catch {
    corpo = {} as T;
  }
  return { ok: res.ok, status: res.status, corpo };
}

export interface RespostaLucroQuestor {
  ok?: boolean;
  dry_run?: boolean;
  /** CODIGOOUTRORENDIMENTOPAGO definido pela API. */
  chave?: number;
  /** SEQ da linha da DP (INFORMERENDIMENTOOUTREND). */
  seq?: number;
  avisos?: string[];
  repetido?: boolean;
  detail?: string;
  erro?: string;
}

/** Um lançamento existente no Questor (OUTRORENDIMENTOPAGO + sócio + empresa). */
export interface LucroLancadoQuestor {
  codigoempresa: number;
  nomeestab: string | null;
  chave: number;
  codigosocio: number;
  nomesocio: string | null;
  competencia: string;
  datalctofis: string;
  valorrendpago: number;
  basecalcirrf: number | null;
  valorimposto: number | null;
  tipoisencao: number | null;
}

export async function listarLucrosDistribuidos(params: {
  codigoempresa?: number; inicio: string; fim: string;
}): Promise<LucroLancadoQuestor[]> {
  const qs = new URLSearchParams({ inicio: params.inicio, fim: params.fim });
  if (params.codigoempresa) qs.set("codigoempresa", String(params.codigoempresa));
  const r = await get<{ dados?: LucroLancadoQuestor[] }>(`/contabil/lucros-distribuidos?${qs.toString()}`);
  return r.dados ?? [];
}

export function lancarLucroDistribuido(
  plano: PlanoLucro,
  opts: { dryRun: boolean; idempotencyKey: string; usuario: string }
) {
  return post<RespostaLucroQuestor>(
    `/contabil/lucros-distribuidos?dry_run=${opts.dryRun ? "true" : "false"}`,
    { fiscal: plano.fiscal, dp: plano.dp, usuario: opts.usuario },
    { idempotencyKey: opts.idempotencyKey }
  );
}

export function ajustarLucroDistribuido(
  plano: PlanoAjuste,
  opts: { dryRun: boolean; idempotencyKey: string; usuario: string }
) {
  const e = plano.entrada;
  return enviar<RespostaLucroQuestor>(
    "PATCH",
    `/contabil/lucros-distribuidos/${e.codigoempresa}/${e.chave}?dry_run=${opts.dryRun ? "true" : "false"}`,
    { codigosocio: e.codigosocio, data_atual: e.dataAtual, fiscal: plano.fiscal, dp: plano.dp, usuario: opts.usuario },
    { idempotencyKey: opts.idempotencyKey }
  );
}

export function excluirLucroDistribuido(
  alvo: { codigoempresa: number; chave: number; codigosocio: number; dataAtual: string },
  opts: { idempotencyKey: string; usuario: string }
) {
  return enviar<RespostaLucroQuestor>(
    "DELETE",
    // A API assume dry_run=false no DELETE (diferente do POST/PATCH): o parâmetro vai explícito.
    `/contabil/lucros-distribuidos/${alvo.codigoempresa}/${alvo.chave}?dry_run=false`,
    { codigosocio: alvo.codigosocio, data_atual: alvo.dataAtual, usuario: opts.usuario },
    { idempotencyKey: opts.idempotencyKey }
  );
}
// ------------------------------------------------------------- RH / férias

/** Um período aquisitivo aberto (saldo > 0), como no relatório do Questor. */
export interface FeriasAVencerLinha {
  codigoempresa: number;
  codigofunccontr: number;
  nomefunc: string;
  dataadm: string | null;
  inicio_aquisitivo: string;
  fim_aquisitivo: string;
  saldo: number;
  limite_sem_dobra: string;
  dias_restantes: number;
}
export interface FeriasAVencerResponse { total: number; data_base: string; dados: FeriasAVencerLinha[] }

/** GET /rh/ferias-a-vencer. `cnpj` faz match por prefixo (raiz de 8 dígitos = todas as filiais). */
export function getFeriasAVencer(params: { cnpj?: string; dias?: number } = {}): Promise<FeriasAVencerResponse> {
  const q = new URLSearchParams();
  if (params.cnpj) q.set("cnpj", params.cnpj);
  if (params.dias) q.set("dias", String(params.dias));
  const qs = q.toString() ? `?${q.toString()}` : "";
  return get<FeriasAVencerResponse>(`/rh/ferias-a-vencer${qs}`);
}

/** GET /rh/ferias/funcionario/{empresa}/{func}: períodos (com saldo), recibos pagos e programações. */
export interface FeriasFuncionarioResponse {
  funcionario?: { codigoempresa: number; codigofunccontr: number; nomefunc: string };
  periodos: {
    datainicial: string; datafinal: string; sitperiodo: number; diasjapagos: number; diasabono: number;
    datalimpgto: string | null; direito: number; programado: number; saldo: number;
  }[];
  recibos: {
    datainicial: string; gozo: boolean; datainicialferias: string; datafinalferias: string;
    diasferias: number; diasabono: number; datapgto: string | null;
  }[];
  programacoes: {
    id: string | number; datainicial: string; inicprogferias: string; fimprogferias: string;
    diasferias: number; diasabono: number; datapgto: string | null; calculada: boolean;
  }[];
}

export function getFeriasFuncionario(codigoempresa: number, codigofunccontr: number): Promise<FeriasFuncionarioResponse> {
  return get<FeriasFuncionarioResponse>(`/rh/ferias/funcionario/${codigoempresa}/${codigofunccontr}`);
}

// ------------------------------------------------- RH / programação de férias
// POST/PATCH/DELETE /rh/ferias/programacao (escrita só nas empresas 725, 893
// e 128). Padrão do Núcleo: dry_run explícito; Idempotency-Key no POST.

export interface ProgramacaoFeriasIn {
  usuario: string;
  codigoempresa: number;
  codigofunccontr: number;
  inicio: string;
  dias_ferias: number;
  dias_abono?: number;
  datainicial_periodo?: string | null;
  data_pagamento?: string | null;
  adianta_13?: boolean;
}

export interface RespostaProgramacaoFerias {
  ok?: boolean;
  dry_run?: boolean;
  id?: number;
  data_pagamento?: string;
  saldo_restante?: number;
  erros?: unknown[];
  avisos?: unknown[];
  repetido?: boolean;
  detail?: unknown;
  erro?: string;
}

export function programarFeriasQuestor(
  dados: ProgramacaoFeriasIn,
  opts: { dryRun: boolean; idempotencyKey?: string }
) {
  return post<RespostaProgramacaoFerias>(
    `/rh/ferias/programacao?dry_run=${opts.dryRun ? "true" : "false"}`, dados,
    { idempotencyKey: opts.idempotencyKey }
  );
}

export function excluirProgramacaoFeriasQuestor(id: number, usuario: string, opts: { dryRun: boolean }) {
  return enviar<RespostaProgramacaoFerias>(
    "DELETE", `/rh/ferias/programacao/${id}?dry_run=${opts.dryRun ? "true" : "false"}`, { usuario }
  );
}

/** Serviços do escritório (SERVICOESCRIT) de um plano de caixa — ex.: 2709 = Paralegal. Valor: o atual (valorservicoescrit); se estiver zerado, o anterior (valorantservicoescrit). */
export async function getServicosEscritorio(conta: number): Promise<{ codigo: number; descricao: string; valor: number }[]> {
  const j = await get<{ dados?: Record<string, unknown>[] }>(`/lookups/servicos?limit=2000`);
  return (j.dados ?? [])
    .filter((x) => Number(x.conta) === conta)
    .map((x) => ({ codigo: Number(x.codigo), descricao: String(x.descricao ?? "").trim(), valor: Number(x.valor) || Number(x.valorant) || 0 }))
    .sort((a, b) => a.descricao.localeCompare(b.descricao));
}

/** Atividades municipais (tabela ATIVMUNIC do Questor) de um município — o que o cadastro de empresa valida. */
export async function getAtividadesMunicipais(uf: string, codigomunic: string | number): Promise<{ codigo: string; descricao: string }[]> {
  const j = await get<{ dados?: { codigo: string; descricao: string }[] }>(`/lookups/atividades-municipais?uf=${encodeURIComponent(uf)}&codigomunic=${encodeURIComponent(String(codigomunic))}`);
  return (j.dados ?? []).map((x) => ({ codigo: String(x.codigo), descricao: String(x.descricao ?? "").trim() }));
}

// ------------------------------------------------- Financeiro / NFS-e da PHD
// GET /financeiro/nfse/rps — pedida ao dev da API (docs/nfse-phd-api-questor.md).
// Enquanto não existir, devolve 404 e a tela usa o upload do CSV do nSQL.

export interface RpsNfseQuestor { [campo: string]: string | number | boolean | null }

export function getRpsNfse(params: { data_inicio?: string; data_fim?: string; rps_inicio?: number; rps_fim?: number; codigoempresa?: number }) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v != null && v !== "") q.set(k, String(v));
  return get<{ total: number; dados: RpsNfseQuestor[] }>(`/financeiro/nfse/rps?${q.toString()}`);
}

/** PATCH /financeiro/nfse/rps/{serie}/{numero}: grava no Questor o número da NFS-e emitida. */
export function gravarNfseNoQuestor(
  serie: string, numero: number,
  dados: { usuario: string; numero_nfse: string; serie_nfse?: string | null; codigo_verificacao: string; data_emissao: string },
  opts: { dryRun: boolean; idempotencyKey?: string }
) {
  return enviar<{ ok?: boolean; detail?: unknown; erro?: string }>(
    "PATCH", `/financeiro/nfse/rps/${encodeURIComponent(serie)}/${numero}?dry_run=${opts.dryRun ? "true" : "false"}`, dados,
    { idempotencyKey: opts.idempotencyKey }
  );
}
