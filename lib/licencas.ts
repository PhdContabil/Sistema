// Paralegal · Painel de Licenças — leitura do banco. SERVIDOR (service role).
// Somente leitura: a planilha é a fonte e os textos são mantidos como vieram.

import { db, soDigitos } from "./serpro/servidor";
import { getEmpresas, hasApiKey } from "./questor";
import {
  JANELA_MAXIMA_EDICAO, htmlRelatorioVencimentos, licencaEditavel, pareceMei, situacaoEmpresa, validarValorLicenca, vencimentosProximos,
  type TipoLicenca,
} from "./licencas-calculo";
import { enviarEmail } from "./pessoas/notificar";
import { q as questorMei } from "./mei/questor-mei";

export interface LicencaEmpresa {
  id: number;
  aba: "todas" | "medicos";
  cod_empresa: number;
  filial: number;
  empresa: string;
  cnpj: string | null;
  municipio: string | null;
  uf: string | null;
  cnae: string | null;
  visa: string | null;
  cli: string | null;
  municipal: string | null;
  conselho: string | null;
  inscricao: string | null;
  observacoes: string | null;
  atividade: string | null;
  tipo_atividade: string | null;
  estabelecimento: string | null;
  conselho_venc: string | null;
  ativa_questor: boolean;
  /** MEI não entra neste controle (o setor MEI tem o seu próprio). Marcado pelo sync com a lista de MEI do Questor. */
  mei: boolean;
  /** Tirada do painel à mão (ex.: empresa baixada). Some das telas e do relatório; a sincronização não desfaz. */
  excluida: boolean;
  excluida_motivo: string | null;
  origem: string;
  a_preencher: boolean;
  ordem: number;
  atualizado_em: string;
}

export interface ConselhoCnae { cnae: string; conselho: string }

const COLUNAS = "id, aba, cod_empresa, filial, empresa, cnpj, municipio, uf, cnae, visa, cli, municipal, conselho, inscricao, observacoes, atividade, tipo_atividade, estabelecimento, conselho_venc, ativa_questor, mei, excluida, excluida_motivo, origem, a_preencher, ordem, atualizado_em";

export async function listarLicencas(): Promise<{ empresas: LicencaEmpresa[]; conselhos: ConselhoCnae[]; atualizadoEm: string | null }> {
  const cli = db();
  const empresas: LicencaEmpresa[] = [];
  // O PostgREST devolve no máximo 1000 linhas por chamada: pagina.
  for (let de = 0; ; de += 1000) {
    const { data, error } = await cli.from("licencas_empresas").select(COLUNAS)
      .order("aba").order("ordem").range(de, de + 999);
    if (error) throw new Error(error.message);
    empresas.push(...(data as unknown as LicencaEmpresa[]));
    if (!data || data.length < 1000) break;
  }
  const { data: cons, error: e2 } = await cli.from("licencas_cnae_conselho").select("cnae, conselho").order("ordem");
  if (e2) throw new Error(e2.message);
  const atualizadoEm = empresas.reduce<string | null>((m, e) => (!m || e.atualizado_em > m ? e.atualizado_em : m), null);
  return { empresas, conselhos: (cons ?? []) as ConselhoCnae[], atualizadoEm };
}

// ---------------------------------------------------------------------------
// Edição pelo Núcleo (a planilha deixou de ser a fonte) — tudo fica no histórico.
// ---------------------------------------------------------------------------

const CAMPOS_LICENCA: TipoLicenca[] = ["visa", "cli", "municipal", "conselho"];
/** campo do formulário -> coluna do banco */
const COLUNA_LICENCA: Record<TipoLicenca, "visa" | "cli" | "municipal" | "conselho_venc"> = {
  visa: "visa", cli: "cli", municipal: "municipal", conselho: "conselho_venc",
};
const CAMPOS_TEXTO = ["conselho", "inscricao", "observacoes", "municipio", "uf", "cnae"] as const;
type CampoTexto = typeof CAMPOS_TEXTO[number];

export interface AlteracaoLicenca {
  /** VISA / C.L.I. / Municipal / vencimento do CREMESP: data DD/MM/AAAA ou uma das situações. */
  licencas?: Partial<Record<TipoLicenca, string>>;
  texto?: Partial<Record<CampoTexto, string>>;
}

export class ErroLicenca extends Error {
  constructor(msg: string, readonly status = 400) { super(msg); }
}

export async function atualizarLicenca(id: number, alt: AlteracaoLicenca, email: string): Promise<LicencaEmpresa> {
  const cli = db();
  const { data: atual, error } = await cli.from("licencas_empresas").select(COLUNAS).eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!atual) throw new ErroLicenca("Empresa não encontrada no controle.", 404);
  const antes = atual as unknown as LicencaEmpresa;

  const novo: Record<string, string | null> = {};
  const hojeBR = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  const sitAtual = situacaoEmpresa(antes, hojeBR, JANELA_MAXIMA_EDICAO);
  for (const tipo of CAMPOS_LICENCA) {
    const entrada = alt.licencas?.[tipo];
    if (entrada === undefined) continue;
    // Licença em dia fica travada: só se edita o que está vencendo, vencido ou sem informação.
    if (!licencaEditavel(sitAtual[tipo].estado)) {
      throw new ErroLicenca(`${tipo === "conselho" ? "Conselho de classe" : tipo === "cli" ? "C.L.I." : tipo.toUpperCase()} está em dia: a edição só é liberada quando entrar no prazo de alerta ou estiver vencida / sem informação.`, 409);
    }
    const r = validarValorLicenca(tipo, entrada);
    if (!r.ok) throw new ErroLicenca(`${tipo === "conselho" ? "Vencimento do conselho de classe" : tipo.toUpperCase()}: ${r.erro}`);
    novo[COLUNA_LICENCA[tipo]] = r.valor || null;
  }
  for (const c of CAMPOS_TEXTO) {
    const v = alt.texto?.[c];
    if (v === undefined) continue;
    const limpo = String(v).trim();
    if (limpo.length > 300) throw new ErroLicenca(`Texto muito longo em “${c}”.`);
    novo[c] = limpo || null;
  }

  const mudancas = Object.entries(novo).filter(([c, v]) => (antes[c as keyof LicencaEmpresa] ?? null) !== v);
  if (mudancas.length === 0) return antes;

  const toqueLicenca = mudancas.some(([c]) => ["visa", "cli", "municipal", "conselho_venc"].includes(c));
  const patch: Record<string, unknown> = {
    ...Object.fromEntries(mudancas),
    atualizado_em: new Date().toISOString(),
    atualizado_por: email,
    ...(toqueLicenca ? { a_preencher: false } : {}),
  };
  const { data: salvo, error: e2 } = await cli.from("licencas_empresas").update(patch).eq("id", id).select(COLUNAS).single();
  if (e2) throw new Error(e2.message);

  const { error: e3 } = await cli.from("licencas_historico").insert(mudancas.map(([campo, v]) => ({
    licenca_id: id, cod_empresa: antes.cod_empresa, filial: antes.filial, empresa: antes.empresa,
    campo, valor_antes: (antes[campo as keyof LicencaEmpresa] as string | null) ?? null, valor_depois: v, usuario: email,
  })));
  if (e3) throw new Error(`Salvou, mas falhou ao registrar o histórico: ${e3.message}`);
  return salvo as unknown as LicencaEmpresa;
}

/** Tira a empresa do painel (não apaga: marca `excluida`, e fica no histórico). */
export async function excluirLicenca(id: number, motivo: string, email: string): Promise<void> {
  const limpo = motivo.trim();
  if (!limpo) throw new ErroLicenca("Informe o motivo da exclusão.");
  if (limpo.length > 300) throw new ErroLicenca("Motivo muito longo.");
  const cli = db();
  const { data: atual, error } = await cli.from("licencas_empresas").select("id, cod_empresa, filial, empresa, excluida").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!atual) throw new ErroLicenca("Empresa não encontrada no controle.", 404);
  if (atual.excluida) return;
  const { error: e2 } = await cli.from("licencas_empresas").update({
    excluida: true, excluida_motivo: limpo, excluida_em: new Date().toISOString(), excluida_por: email,
  }).eq("id", id);
  if (e2) throw new Error(e2.message);
  const { error: e3 } = await cli.from("licencas_historico").insert({
    licenca_id: id, cod_empresa: atual.cod_empresa, filial: atual.filial, empresa: atual.empresa,
    campo: "exclusao", valor_antes: null, valor_depois: `Excluída do painel: ${limpo}`, usuario: email,
  });
  if (e3) throw new Error(`Excluiu, mas falhou ao registrar o histórico: ${e3.message}`);
}

export interface LinhaHistorico { id: number; campo: string; valor_antes: string | null; valor_depois: string | null; usuario: string | null; em: string }

export async function historicoLicenca(id: number): Promise<LinhaHistorico[]> {
  const { data, error } = await db().from("licencas_historico")
    .select("id, campo, valor_antes, valor_depois, usuario, em").eq("licenca_id", id).order("em", { ascending: false }).limit(60);
  if (error) throw new Error(error.message);
  return (data ?? []) as LinhaHistorico[];
}

// ---------------------------------------------------------------------------
// Carteira do Questor -> controle. Empresa nova entra sozinha, "A preencher".
// ---------------------------------------------------------------------------

export interface ResultadoSync { criadas: number; inativadas: number; reativadas: number; meis: number; aviso: string | null }
let ultimaSync = 0;
const INTERVALO_MS = 10 * 60 * 1000;

/** Códigos das empresas MEI no Questor (cfgempresagem.tipoenquad = 4). null = não consegui ler. */
async function codigosMei(): Promise<Set<number> | null> {
  try {
    const r = await questorMei("/mei/empresas", { limit: 5000 });
    if (r.status !== 200) return null;
    const lista: { codigoempresa?: number | string }[] = r.json?.dados ?? [];
    if (lista.length === 0) return null; // lista vazia = resposta suspeita
    return new Set(lista.map((m) => Number(m.codigoempresa)).filter((n) => n > 0));
  } catch {
    return null;
  }
}

export async function sincronizarQuestor(email: string, forcar = false): Promise<ResultadoSync> {
  const vazio: ResultadoSync = { criadas: 0, inativadas: 0, reativadas: 0, meis: 0, aviso: null };
  if (!forcar && Date.now() - ultimaSync < INTERVALO_MS) return vazio;
  if (!hasApiKey()) return { ...vazio, aviso: "API do Questor não configurada: não consegui buscar empresas novas." };

  let ativas: { codigoempresa: number; nome: string | null; cnpj: string | null }[];
  try {
    ativas = (await getEmpresas(true)).dados;
  } catch (e) {
    return { ...vazio, aviso: `Não consegui ler a carteira do Questor (${e instanceof Error ? e.message : "erro"}).` };
  }
  // Resposta pequena demais = provável falha do Questor: não mexe em nada (evita "inativar" a carteira inteira).
  if (ativas.length < 50) return { ...vazio, aviso: "O Questor devolveu uma carteira pequena demais; nada foi alterado." };

  // MEI não entra no controle do Paralegal. É MEI quem está na lista do Questor (a mesma do setor MEI) ou tem razão social
  // no padrão de MEI ("NOME + CPF" / "8 dígitos do CNPJ + NOME"), porque a lista só traz os já cadastrados no setor MEI.
  // Se ela não puder ser lida, não mexe em nada: melhor não criar nada do que trazer MEI por engano.
  const meis = await codigosMei();
  if (!meis) return { ...vazio, aviso: "Não consegui ler a lista de MEI do Questor; nada foi alterado." };
  ultimaSync = Date.now();

  const cli = db();
  const existentes: { id: number; cod_empresa: number; ativa_questor: boolean; mei: boolean; mei_manual: boolean; ordem: number; empresa: string; filial: number }[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await cli.from("licencas_empresas").select("id, cod_empresa, ativa_questor, mei, mei_manual, ordem, empresa, filial")
      .eq("aba", "todas").range(de, de + 999);
    if (error) throw new Error(error.message);
    existentes.push(...(data as typeof existentes));
    if (!data || data.length < 1000) break;
  }
  const codigosAtivos = new Set(ativas.map((e) => e.codigoempresa));
  const codigosNoControle = new Set(existentes.map((e) => e.cod_empresa));

  // Trava de segurança: se os códigos do controle quase não batem com os do Questor, algo está errado
  // (código trocado, carteira de outro ambiente...). Nesse caso não cria nem inativa nada.
  const distintos = [...codigosNoControle];
  const batem = distintos.filter((c) => codigosAtivos.has(c)).length;
  if (distintos.length > 0 && batem / distintos.length < 0.5) {
    return { ...vazio, aviso: "Os códigos do controle não batem com a carteira do Questor; nada foi alterado." };
  }

  // 1) Empresas ativas no Questor que ainda não estão no controle (só pessoa jurídica: CNPJ de 14 dígitos).
  let ordem = existentes.reduce((m, e) => Math.max(m, e.ordem), 0);
  const novas = ativas.filter((e) => !codigosNoControle.has(e.codigoempresa) && !meis.has(e.codigoempresa) && !pareceMei(e.nome) && soDigitos(e.cnpj).length === 14)
    .sort((a, b) => a.codigoempresa - b.codigoempresa);
  if (novas.length) {
    const { data: criadas, error } = await cli.from("licencas_empresas").insert(novas.map((e) => ({
      aba: "todas", cod_empresa: e.codigoempresa, filial: 1, empresa: (e.nome ?? `Empresa ${e.codigoempresa}`).trim(),
      cnpj: soDigitos(e.cnpj), origem: "questor", a_preencher: true, ativa_questor: true, ordem: ++ordem, atualizado_por: email,
    }))).select("id, cod_empresa, empresa, filial");
    if (error) throw new Error(error.message);
    await cli.from("licencas_historico").insert((criadas ?? []).map((c) => ({
      licenca_id: c.id, cod_empresa: c.cod_empresa, filial: c.filial, empresa: c.empresa,
      campo: "cadastro", valor_antes: null, valor_depois: "Entrou do Questor (a preencher)", usuario: email,
    })));
  }

  // 2) Saiu / voltou à carteira ativa do Questor.
  const idsInativar = existentes.filter((e) => e.ativa_questor && !codigosAtivos.has(e.cod_empresa)).map((e) => e.id);
  const idsReativar = existentes.filter((e) => !e.ativa_questor && codigosAtivos.has(e.cod_empresa)).map((e) => e.id);
  if (idsInativar.length) {
    const { error } = await cli.from("licencas_empresas").update({ ativa_questor: false }).in("id", idsInativar);
    if (error) throw new Error(error.message);
  }
  if (idsReativar.length) {
    const { error } = await cli.from("licencas_empresas").update({ ativa_questor: true }).in("id", idsReativar);
    if (error) throw new Error(error.message);
  }

  // 3) MEI sai do controle (sem apagar nada: só fica marcado e some das telas e do relatório).
  const idsMei = existentes.filter((e) => !e.mei && (meis.has(e.cod_empresa) || pareceMei(e.empresa))).map((e) => e.id);
  const idsNaoMei = existentes.filter((e) => e.mei && !e.mei_manual && !meis.has(e.cod_empresa) && !pareceMei(e.empresa)).map((e) => e.id);
  if (idsMei.length) {
    const { error } = await cli.from("licencas_empresas").update({ mei: true, a_preencher: false }).in("id", idsMei);
    if (error) throw new Error(error.message);
  }
  if (idsNaoMei.length) {
    const { error } = await cli.from("licencas_empresas").update({ mei: false }).in("id", idsNaoMei);
    if (error) throw new Error(error.message);
  }
  return { criadas: novas.length, inativadas: idsInativar.length, reativadas: idsReativar.length, meis: idsMei.length + idsNaoMei.length, aviso: null };
}

// ---------------------------------------------------------------------------
// Relatório mensal por e-mail (dia 15): licenças que vencem nos próximos 30 dias.
// Destinatários em app_config.licencas_relatorio_destinos (e-mails separados por vírgula).
// ---------------------------------------------------------------------------

const LINK_PAINEL = (process.env.NEXT_PUBLIC_SITE_URL || "https://system-contabilidade.vercel.app").replace(/\/$/, "") + "/m/paralegal/licencas";

export async function destinosRelatorio(): Promise<string[]> {
  const { data } = await db().from("app_config").select("valor").eq("chave", "licencas_relatorio_destinos").maybeSingle();
  return String(data?.valor ?? "").split(/[,;\s]+/).map((e) => e.trim()).filter((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e));
}

export async function enviarRelatorioVencimentos(opts: { para?: string[]; dias?: number } = {}):
  Promise<{ itens: number; enviados: string[]; falhas: string[]; aviso: string | null }> {
  const dias = opts.dias ?? 30;
  const para = opts.para ?? await destinosRelatorio();
  if (para.length === 0) return { itens: 0, enviados: [], falhas: [], aviso: "Nenhum destinatário configurado (app_config.licencas_relatorio_destinos)." };

  const { empresas } = await listarLicencas();
  const ativas = empresas.filter((e) => !e.excluida && (e.aba === "medicos" || (e.ativa_questor && !e.mei)));
  const hoje = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  const itens = vencimentosProximos(ativas, hoje, dias);
  const jaVencidas = ativas.filter((e) => e.aba === "todas" && situacaoEmpresa(e, hoje, dias).geral === "vencida").length;

  const html = htmlRelatorioVencimentos(itens, hoje, dias, LINK_PAINEL, jaVencidas);
  const [d, m, a] = [hoje.slice(8, 10), hoje.slice(5, 7), hoje.slice(0, 4)];
  const assunto = itens.length
    ? `Licenças a vencer em ${dias} dias: ${itens.length} (${d}/${m}/${a})`
    : `Licenças a vencer em ${dias} dias: nenhuma (${d}/${m}/${a})`;
  const enviados: string[] = [], falhas: string[] = [];
  for (const dest of para) ((await enviarEmail(dest, assunto, html)) ? enviados : falhas).push(dest);
  return { itens: itens.length, enviados, falhas, aviso: falhas.length ? "Alguns e-mails falharam (veja o log de notificações)." : null };
}
