// Camada Questor do Sistema MEI (migrado do "MEI System" local).
// SOMENTE SERVIDOR: usa a X-API-Key de leitura. Mantém as regras do server.js
// antigo: mínimo de 120 ms entre chamadas, até 4 tentativas em 503/429/falha
// de rede, e cache da lista MEI por 10 minutos (por instância do servidor).

const BASE = (process.env.QUESTOR_API_URL ?? "https://phdfibra.dyndns.org").replace(/\/$/, "");
const KEY = process.env.QUESTOR_API_KEY ?? "";

let ultimo = 0;
const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

export async function q(
  caminho: string,
  params: Record<string, string | number | boolean | undefined | null> = {},
): Promise<{ status: number; json: Json }> {
  if (!KEY) return { status: 500, json: { erro: "QUESTOR_API_KEY não configurada no servidor." } };
  const url = new URL(BASE + caminho);
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, String(v));
  let status = 0;
  let txt = "";
  for (let t = 0; t < 4; t++) {
    const espera = Math.max(0, ultimo + 120 - Date.now());
    ultimo = Date.now() + espera;
    if (espera) await dormir(espera);
    try {
      const r = await fetch(url, { headers: { "X-API-Key": KEY, Accept: "application/json" }, cache: "no-store" });
      status = r.status;
      txt = await r.text();
      if (status !== 503 && status !== 429) break;
    } catch (e) {
      status = 0;
      txt = e instanceof Error ? e.message : String(e);
    }
    await dormir(500 * (t + 1) * (t + 1));
  }
  if (!status) return { status: 502, json: { erro: txt } };
  try { return { status, json: JSON.parse(txt) }; } catch { return { status, json: { erro: txt.slice(0, 300) } }; }
}

export const mascararDoc = (d: unknown) => {
  const s = String(d ?? "").replace(/\D/g, "");
  if (s.length === 14) return s.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
  if (s.length === 11) return s.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
  return s;
};

export interface MeiServico { descricao?: string; valor?: number; competfinalvalid?: string | null; periodicidade?: string }

export interface MeiItem {
  cod: number; codigocliente: number | null; razao: string; cnpj: string;
  salao: string; salaoCnpj: string; salaoCod: number | null;
  bloqueado: boolean; segmento: number | null;
  inicio: string | null; fim: string | null; ativo: boolean; mensal: number; clienteDesde: string | null; mensalNF: boolean;
  cidade: string; uf: string; email: string; cel: string; cpf: string; ie: string; im: string; cnae: string;
  endereco: string; compl: string; bairro: string; cep: string;
  mae: string; rg: string; nasc: string; titulo: string; whats: string; socio: string; apelido: string;
  servicos: MeiServico[];
  ativMunic: string;
}

let cache: { t: number; v: MeiItem[] } | null = null;
const TTL = 10 * 60 * 1000;
// Cache compartilhado entre as instâncias da Vercel (Storage do Supabase, bucket privado cache-nucleo):
// montar a lista são 3 consultas pesadas ao Questor (~8 s de CPU). Vale 6 h; "Atualizar dados",
// cadastro de MEI novo e alterações na ficha forçam a atualização.
const TTL_PERSISTIDO = 6 * 60 * 60 * 1000;
const BUCKET_CACHE = "cache-nucleo";
const ARQ_CACHE = "mei-lista-v2.json";
async function lerPersistido(ignorarValidade = false): Promise<{ t: number; v: MeiItem[] } | null> {
  try {
    const { supabaseAdmin } = await import("@/lib/societario/supabase");
    const { data } = await supabaseAdmin().storage.from(BUCKET_CACHE).download(ARQ_CACHE);
    if (!data) return null;
    const c = JSON.parse(await data.text()) as { t: number; v: MeiItem[] };
    return Array.isArray(c?.v) && (ignorarValidade || Date.now() - c.t < TTL_PERSISTIDO) ? c : null;
  } catch { return null; }
}
async function salvarPersistido(c: { t: number; v: MeiItem[] }) {
  try {
    const { supabaseAdmin } = await import("@/lib/societario/supabase");
    await supabaseAdmin().storage.from(BUCKET_CACHE).upload(ARQ_CACHE, JSON.stringify(c), { upsert: true, contentType: "application/json" });
  } catch { /* cache é só otimização */ }
}
/** Descarta o cache da lista (ex.: MEI novo cadastrado). */
export async function invalidarListaMEI() {
  cache = null;
  try {
    const { supabaseAdmin } = await import("@/lib/societario/supabase");
    await supabaseAdmin().storage.from(BUCKET_CACHE).remove([ARQ_CACHE]);
  } catch { /* ignora */ }
}
/** Escritórios do Questor que cobram mensalidade MEI (serviços fixos 72/102): PHD Contábil, PHD Negócios e PHD Digital. */
export const ESCRITORIOS_MEI: Record<number, string> = { 1: "PHD Contábil", 2: "PHD Negócios", 893: "PHD Digital" };
const SERVICOS_MENSALIDADE = [72, 102];

export interface MensalidadeMei {
  codigoescrit: number; codigocliente: number; cliente_nome: string; codigoservicoescrit: number;
  compldescr: string | null; codigoempresa_mei: number | null; valor: number;
  competinicialvalid: string | null; competfinalvalid: string | null;
}

/**
 * Mensalidades MEI vigentes dos três escritórios. A API devolve só o escritório 1 sem parâmetro,
 * então pede um por um (?codigoescrit=). O MEI vem dos 4 primeiros caracteres do compldescr
 * (codigoempresa_mei); quando a descrição começa com "[DICDATABASE]", lê o código depois dele; e quando
 * não há código (comum na PHD Digital), cai no cliente financeiro do próprio MEI (`meiPorCliente`).
 */
/** Código do MEI no início da descrição, ignorando marcadores como "[DICDATABASE]": "[DICDATABASE] 3737 - BRENDA" -> 3737. */
export function codigoMeiDaDescricao(compl: string | null | undefined): number | null {
  const m = String(compl ?? "").match(/^\s*(?:\[[^\]]*\]\s*)*(\d{1,4})\s*-/);
  return m ? Number(m[1]) : null;
}

/**
 * Cliente financeiro -> MEI, só para clientes que são do PRÓPRIO MEI: aparece em um único MEI e não é
 * salão de ninguém. Se vários MEIs têm o salão como cliente, ligar por ele jogaria as cobranças sem
 * código de todo o salão num MEI só (falsa "mensalidade duplicada").
 */
export function clientesDoProprioMei(meis: { cod: number; codigocliente: number | null; salaoCod?: number | null }[]): Map<number, number> {
  const usos = new Map<number, number[]>();
  for (const m of meis) if (m.codigocliente) usos.set(m.codigocliente, [...(usos.get(m.codigocliente) ?? []), m.cod]);
  const saloes = new Set(meis.map((m) => m.salaoCod).filter((c): c is number => !!c));
  const r = new Map<number, number>();
  for (const [cli, cods] of usos) if (cods.length === 1 && !saloes.has(cli)) r.set(cli, cods[0]);
  return r;
}

const servFixosCache = new Map<number, { t: number; dados: MensalidadeMei[] }>();
export async function mensalidadesMei(meiPorCliente: Map<number, number>, codigosMei?: Set<number>): Promise<{ dados: MensalidadeMei[]; falhas: string[] }> {
  const dados: MensalidadeMei[] = [];
  const falhas: string[] = [];
  // Os 3 escritórios em paralelo, cada um com no máximo 15 s. Se o Questor não responder a tempo,
  // usa a última leitura boa daquele escritório (até 6 h) em vez de estourar os 60 s da função (504).
  const escs = Object.keys(ESCRITORIOS_MEI).map(Number);
  const respostas = await Promise.all(escs.map(async (esc) => {
    const r = await Promise.race([
      q("/financeiro/servicos-fixos", esc === 1 ? {} : { codigoescrit: esc }),
      dormir(15_000).then(() => ({ status: 504, json: {} as Json })),
    ]);
    if (r.status === 200) { servFixosCache.set(esc, { t: Date.now(), dados: (r.json.dados ?? []) as MensalidadeMei[] }); return { esc, status: 200, dados: (r.json.dados ?? []) as MensalidadeMei[] }; }
    const c = servFixosCache.get(esc);
    if (c && Date.now() - c.t < 6 * 3600_000) return { esc, status: 200, dados: c.dados };
    return { esc, status: r.status, dados: [] as MensalidadeMei[] };
  }));
  for (const { esc, status, dados: lista } of respostas) {
    if (status !== 200) { falhas.push(`${ESCRITORIOS_MEI[esc]} (${status})`); continue; }
    for (const x of lista) {
      if (x.codigoescrit !== esc || x.competfinalvalid || !SERVICOS_MENSALIDADE.includes(x.codigoservicoescrit)) continue;
      // 1) o que a API já separou; 2) o código depois de "[DICDATABASE]" (só se for um MEI da carteira);
      // 3) o cliente financeiro do próprio MEI.
      const daDescricao = codigoMeiDaDescricao(x.compldescr);
      const mei = x.codigoempresa_mei
        || (daDescricao && (!codigosMei || codigosMei.has(daDescricao)) ? daDescricao : null)
        || meiPorCliente.get(x.codigocliente) || null;
      if (mei) dados.push({ ...x, codigoempresa_mei: mei });
    }
  }
  return { dados, falhas };
}

export const AVULSO_SALAO = 53278;
const ATIVO_ATE = "2100-12-31";
const hojeBR = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);

/**
 * Carteira MEI com as MESMAS regras do Access (validadas em 08/10/2026 contra o MeiSistema.accdb):
 * - quem é MEI: /mei/empresas (cfgempresagem.tipoenquad = 4 e código < 4000) = consultaMEI;
 * - ativo: dataencerativ = 31/12/2100 (o Access não usa a data de hoje);
 * - salão: Val(apelidoestab) = codigopessoafin; 53278 = avulso;
 * - bloqueado: último segmento = 2;
 * - mensalidade: servicofixo dos escritórios 1, 2 e 893 (mensalidadesMei), serviço 72/102, sem competfinalvalid,
 *   MEI = 4 primeiros caracteres do compldescr ou, sem isso, o cliente financeiro do próprio MEI.
 * Os dados cadastrais (endereço, sócio, IE/IM, CNAE) vêm de /empresas/cadastro.
 */
export async function listaMEI(forcar = false): Promise<MeiItem[]> {
  if (!forcar && cache && Date.now() - cache.t < TTL) return cache.v;
  const salvo = await lerPersistido(true);
  if (!forcar && salvo && Date.now() - salvo.t < TTL_PERSISTIDO) { cache = salvo; return salvo.v; }
  // Montar a lista consulta o Questor inteiro e às vezes passa de 60 s (504). Se não sair em 40 s,
  // devolve a última lista salva (mesmo vencida) em vez de deixar a tela sem nada.
  try {
    return await Promise.race([
      montarListaMEI(),
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error("Questor demorou mais de 40 s para montar a lista MEI.")), 40_000)),
    ]);
  } catch (e) {
    if (salvo) { cache = { t: Date.now() - TTL + 60_000, v: salvo.v }; return salvo.v; }
    throw e;
  }
}

async function montarListaMEI(): Promise<MeiItem[]> {
  const [me, r] = await Promise.all([
    q("/mei/empresas", { limit: 5000 }),
    q("/empresas/cadastro", { apenas_ativas: "false", detalhado: "true" }),
  ]);
  if (me.status !== 200) throw new Error(`Questor /mei/empresas ${me.status}: ${JSON.stringify(me.json).slice(0, 200)}`);
  const cad = new Map<number, Json>();
  if (r.status === 200) for (const e of r.json.dados ?? []) if (e.codigoestab === 1 || e.matriz) cad.set(e.codigoempresa, e);

  const mensal = new Map<number, { valor: number; desde: string | null; nf: boolean }>();
  try {
    const meiPorCliente = clientesDoProprioMei((me.json.dados ?? []).map((m: Json) => ({
      cod: m.codigoempresa,
      codigocliente: Number(m.codigocliente ?? cad.get(m.codigoempresa)?.codigocliente) || null,
      salaoCod: m.salao_codigopessoafin ?? null,
    })));
    const { dados } = await mensalidadesMei(meiPorCliente, new Set((me.json.dados ?? []).map((m: Json) => Number(m.codigoempresa))));
    for (const x of dados) {
      const a = mensal.get(x.codigoempresa_mei!) ?? { valor: 0, desde: null, nf: false };
      a.valor += +x.valor || 0;
      if (!a.desde || (x.competinicialvalid && x.competinicialvalid < a.desde)) a.desde = x.competinicialvalid ?? a.desde;
      if (x.codigoservicoescrit === 102) a.nf = true;
      mensal.set(x.codigoempresa_mei!, a);
    }
  } catch { /* segue sem mensalidade */ }

  const out: MeiItem[] = [];
  for (const m of me.json.dados ?? []) {
    const e = cad.get(m.codigoempresa) ?? {};
    const s = (e.socios ?? []).find((x: Json) => x.codigosocio === 1) ?? (e.socios ?? [])[0] ?? {};
    const salaoCod = m.salao_codigopessoafin ?? null;
    const mm = mensal.get(m.codigoempresa);
    out.push({
      cod: m.codigoempresa, codigocliente: m.codigocliente ?? e.codigocliente ?? null, razao: m.nome || e.nomeestab || "",
      cnpj: mascararDoc(m.cnpj ?? e.inscrfederal),
      salao: salaoCod === AVULSO_SALAO || !salaoCod ? "AVULSO" : (m.salao_nome || e.salao_nome || ""),
      salaoCnpj: e.salao_cnpj || "", salaoCod,
      bloqueado: !!m.bloqueado, segmento: m.codigosegmento ?? null,
      inicio: m.datainicioativ ?? null, fim: m.dataencerativ ?? null,
      // Ativo até o dia do encerramento (inclusive): quem tem baixa marcada para o futuro
      // continua no setor MEI (guias DAS etc.) até a data, mesmo já baixado no financeiro.
      ativo: (String(m.dataencerativ ?? "").slice(0, 10) || ATIVO_ATE) >= hojeBR(),
      mensal: Math.round((mm?.valor ?? 0) * 100) / 100, clienteDesde: mm?.desde ?? null, mensalNF: !!mm?.nf,
      cidade: m.municipio || e.nomemunic || "", uf: m.uf || e.siglaestado || "", email: e.email || s.email || "",
      cel: e.telefone || "", cpf: mascararDoc(s.inscrfederal), ie: e.inscrestad || "", im: e.inscrmunic || "",
      cnae: [e.codigoativfederal, e.ativfederal].filter(Boolean).join(" - "),
      endereco: [e.tipologradouro, e.enderecoestab].filter(Boolean).join(" ") + (e.numenderestab ? ", " + e.numenderestab : ""),
      compl: e.complenderestab || "", bairro: e.bairroenderestab || "", cep: e.cependerestab || "",
      mae: s.nomemae || "", rg: s.numerorg || "", nasc: s.datanasc || "", titulo: s.tituloeleitornumero || "",
      whats: s.numerocelular ? `(${s.dddcelular || ""}) ${s.numerocelular}` : "",
      socio: s.nomesocio || "", apelido: String(m.apelidoestab ?? ""), servicos: e.servicos ?? [],
      ativMunic: [e.codigoativmunic, e.descrativmunestab].filter(Boolean).join(" - "),
    });
  }
  out.sort((a, b) => a.cod - b.cod);
  cache = { t: Date.now(), v: out };
  await salvarPersistido(cache);
  return out;
}

/** Notas de saída (lctofis) de uma competência para até 60 empresas. */
export async function notasMEI(competencia: string, cods: number[]) {
  const lista = cods.filter(Boolean).slice(0, 60);
  const dados: Json[] = [];
  let truncado = false;
  const r1 = await q("/fiscal/lancamentos", { competencia, cods: lista.join(","), tipo: "saida" });
  if (r1.status === 200) {
    dados.push(...(r1.json.dados ?? []));
    truncado = !!r1.json.truncado;
  } else {
    for (let i = 0; i < lista.length; i += 6) {
      const rs = await Promise.all(lista.slice(i, i + 6).map((c) => q("/fiscal/lancamentos", { competencia, codigoempresa: c, tipo: "saida" })));
      for (const r of rs) if (r.status === 200) { dados.push(...(r.json.dados ?? [])); truncado = truncado || !!r.json.truncado; }
    }
  }
  return { competencia, total: dados.length, truncado, dados };
}
