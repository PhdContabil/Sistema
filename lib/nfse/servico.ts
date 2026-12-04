// Emissão de NFS-e da PHD dentro do Núcleo — SERVIDOR.
//
// Padrão Nacional de NFS-e (Sefin Nacional). A prefeitura de Taboão
// (eTransparência) deixou de funcionar em 11/2026.
//   1. importar  — RPS do Questor (ou CSV do nSQL) vira linhas em nfse_notas;
//   2. emitir    — uma DPS por chamada (a Sefin não recebe lote); nDPS = número
//                  da RPS. A NFS-e volta na hora: guarda chave e XML;
//   3. pdf/zen   — DANFSe gerado do XML, publicado no Zen; número de volta no Questor.
import { createClient } from "@supabase/supabase-js";
import { linhaParaNota, type LinhaBruta, type NotaNfse } from "./formato";
import { validarNac, type NotaNac } from "./nacional-formato";
import { problemasConfig } from "./nacional-formato";
import { emitirNacional, consultarNfse, ibgePorCep, conferirCertificado, baixarDanfseOficial, NacionalError } from "./nacional";
import { carregarEmpresa } from "./empresas";
import { gerarDanfse } from "./danfse";
import { elegivel, emPool, motivoAgrupado, proximaRodada } from "./agendador";
import { gravarNfseNoQuestor, getRpsNfse } from "../questor";
import { acaoReimportacao, dataParaGravar, diferencasTomador, mesclarTomador, mensagemErroSefin, ATUALIZAVEIS, type Existente } from "./atualizacao";
import { consultarCliente, uploadArquivo, importarDocumento, consultarDocumentos, hasQuestorZenToken, ClienteNaoEncontradoError, QuestorZenError } from "../questor-zen";
import { decidirEnvio, podeComecarEnvio, timeoutEnvio, recusaDefinitiva, acharDocumento, aConferir, LOCK_ZEN_MS, MIN_PARA_ENVIAR_MS, type Decisao } from "./zen-envio";
import { randomUUID } from "node:crypto";

/** Categoria do Edoc onde o app Python já publicava as NFS-e. */
const CATEGORIA_ZEN_NFSE = process.env.NFSE_ZEN_CATEGORIA ?? "57eab0380e380f1558afbccf";

export function db() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Banco indisponível.");
  return createClient(url, key, { auth: { persistSession: false } });
}

export interface LinhaNfse {
  id: number; codigoempresa: number; rps_serie: string; rps_numero: number; origem: string; arquivo: string | null;
  data_prestacao: string; valor: number; descricao: string; codigo_servico: string; observacao: string | null;
  tomador: NotaNfse["tomador"]; problemas: string[]; status: string; protocolo: string | null; erro: string | null;
  numero_nota: string | null; serie_nota: string | null; codigo_verificacao: string | null; data_emissao: string | null;
  link_pdf: string | null; pdf_ok: boolean; zen_documento_id: string | null; zen_erro: string | null;
  emitido_por: string | null; emitido_em: string | null;
  chave_acesso: string | null; nfse_xml: string | null; ambiente: number | null; questor_ok?: boolean;
}

/** Linha do banco -> DPS. O IBGE do tomador vem do Questor ou, se faltar, do CEP (ViaCEP). */
async function paraNac(l: LinhaNfse): Promise<NotaNac> {
  const t = l.tomador as NotaNfse["tomador"] & { ibge?: string };
  let ibge = (t.ibge ?? "").replace(/\D/g, "");
  if (ibge.length !== 7) {
    ibge = (await ibgePorCep(t.cep)) ?? "";
    if (ibge) await db().from("nfse_notas").update({ tomador: { ...t, ibge } }).eq("id", l.id);
  }
  return {
    nDPS: l.rps_numero, dCompet: l.data_prestacao, valor: Number(l.valor), descricao: l.descricao,
    infoCompl: l.observacao ?? "",
    tomador: {
      cpf_cnpj: t.cpf_cnpj, razao_social: t.razao_social, inscricao_municipal: t.inscricao_municipal, email: t.email,
      tipo_logradouro: t.tipo_logradouro, logradouro: t.logradouro, numero: t.numero, complemento: t.complemento,
      bairro: t.bairro, cep: t.cep, ibge,
    },
  };
}

const hojeBR = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);

/**
 * Grava as linhas importadas. RPS já emitida (ou marcada manual) não é
 * sobrescrita: reimportar o mesmo CSV é seguro.
 */
export async function importar(linhas: LinhaBruta[], origem: "csv" | "questor", arquivo: string | null, email: string, dataManual?: string | null, codigoempresa = 725) {
  const sb = db();
  // Data de prestação/competência informada na tela (exceção do mês atual) vale para todas as RPS do lote.
  const manual = dataManual && /^\d{4}-\d{2}-\d{2}$/.test(dataManual) ? dataManual : null;
  const notas = linhas.map((l) => linhaParaNota(l)).filter((x) => x.nota.rps_numero > 0)
    .map((x) => (manual ? { ...x, nota: { ...x.nota, data_prestacao: manual } } : x));
  const numeros = notas.map((x) => x.nota.rps_numero);
  const { data: existentes } = await sb.from("nfse_notas").select("rps_serie,rps_numero,status,data_manual,data_prestacao,tomador").eq("codigoempresa", codigoempresa).in("rps_numero", numeros.length ? numeros : [0]);
  const porChave = new Map((existentes ?? []).map((e) => [`${e.rps_serie}-${e.rps_numero}`, e as Existente & { tomador: Record<string, unknown> | null }]));

  // Novas entram; pendente/erro são atualizadas com o que veio (Questor é a fonte);
  // emitida/manual/emitindo/ignorada ficam como estão.
  let atualizadas = 0;
  const novas = notas.filter((x) => acaoReimportacao(porChave.get(`${x.nota.rps_serie}-${x.nota.rps_numero}`)) !== "manter").map(({ nota: n0, problemas }) => {
    const e = porChave.get(`${n0.rps_serie}-${n0.rps_numero}`);
    if (e) atualizadas++;
    const d = dataParaGravar(n0.data_prestacao, e, manual);
    return {
      codigoempresa, rps_serie: n0.rps_serie, rps_numero: n0.rps_numero, origem, arquivo,
      data_prestacao: d.data, data_manual: d.manual, valor: n0.valor, descricao: n0.descricao,
      codigo_servico: n0.codigo_servico, observacao: n0.observacao || null,
      tomador: mesclarTomador(e?.tomador, n0.tomador as unknown as Record<string, unknown>),
      problemas, status: "pendente", erro: null, importado_por: email, atualizado_em: new Date().toISOString(),
    };
  });
  if (novas.length) {
    const { error } = await sb.from("nfse_notas").upsert(novas, { onConflict: "codigoempresa,rps_serie,rps_numero" });
    if (error) throw new Error(error.message);
  }
  return {
    lidas: linhas.length, gravadas: novas.length - atualizadas, atualizadas, jaEmitidas: notas.length - novas.length,
    comProblema: novas.filter((n) => n.problemas.length).length,
  };
}

/** Notas avulsas (digitadas na tela) ficam numa série à parte, para não disputar número com as RPS do Questor. */
export const SERIE_AVULSA = "AV";
/** Série da DPS das avulsas: a seguinte à da empresa (1 -> 2). */
const serieDpsAvulsa = (serieEmpresa: string) => String((Number(serieEmpresa) || 1) + 1);

export interface DadosAvulsa {
  documento?: string; nome?: string; email?: string; cep?: string; tipo_logradouro?: string; logradouro?: string;
  numero?: string; complemento?: string; bairro?: string; municipio?: string; uf?: string;
  valor?: number | string; data?: string; descricao?: string; observacao?: string;
}

/** Cria uma nota avulsa (consumidor final / manual). Entra na lista como pendente, para conferir e emitir. */
export async function criarAvulsa(codigoempresa: number, d: DadosAvulsa, email: string): Promise<{ id: number; numero: number }> {
  const sb = db();
  const doc = String(d.documento ?? "").replace(/\D/g, "");
  if (doc.length !== 0 && doc.length !== 11 && doc.length !== 14) throw new Error("CPF com 11 dígitos, CNPJ com 14, ou deixe em branco (consumidor final).");
  const nome = String(d.nome ?? "").trim();
  if (doc && !nome) throw new Error("Informe o nome do tomador.");
  const bruto = String(d.valor ?? "").trim();
  const valor = Number(bruto.includes(",") ? bruto.replace(/\./g, "").replace(",", ".") : bruto);
  if (!(valor > 0)) throw new Error("Informe o valor da nota.");
  const data = String(d.data ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || data > hojeBR()) throw new Error("Data de prestação inválida (não pode ser futura).");
  const descricao = String(d.descricao ?? "").trim();
  if (!descricao) throw new Error("Descreva o serviço.");
  const cep = String(d.cep ?? "").replace(/\D/g, "");
  if (doc.length === 14 && (cep.length !== 8 || !String(d.logradouro ?? "").trim() || !String(d.bairro ?? "").trim())) {
    throw new Error("Tomador com CNPJ precisa de CEP, logradouro e bairro.");
  }
  const tomador = {
    cpf_cnpj: doc, razao_social: nome || "CONSUMIDOR FINAL", tipo_pessoa: doc.length === 14 ? "J" : "F",
    inscricao_municipal: "", email: String(d.email ?? "").trim(), tipo_logradouro: String(d.tipo_logradouro ?? "").trim(),
    logradouro: String(d.logradouro ?? "").trim(), numero: String(d.numero ?? "").trim() || "S/N",
    complemento: String(d.complemento ?? "").trim(), bairro: String(d.bairro ?? "").trim(),
    municipio: String(d.municipio ?? "").trim().toUpperCase(), uf: String(d.uf ?? "").trim().toUpperCase(), cep,
  };
  for (let tentativa = 0; tentativa < 4; tentativa++) {
    const { data: ult } = await sb.from("nfse_notas").select("rps_numero").eq("codigoempresa", codigoempresa)
      .eq("rps_serie", SERIE_AVULSA).order("rps_numero", { ascending: false }).limit(1);
    const numero = (ult?.[0]?.rps_numero ?? 0) + 1;
    const { data: nova, error } = await sb.from("nfse_notas").insert({
      codigoempresa, rps_serie: SERIE_AVULSA, rps_numero: numero, origem: "avulsa", data_prestacao: data,
      valor: Math.round(valor * 100) / 100, descricao, codigo_servico: "", observacao: String(d.observacao ?? "").trim() || null,
      tomador, problemas: [], status: "pendente", importado_por: email,
    }).select("id").single();
    if (!error && nova) return { id: nova.id, numero };
    if (!/duplicate|unique/i.test(error?.message ?? "")) throw new Error(error?.message ?? "Falha ao criar a nota.");
  }
  throw new Error("Não consegui reservar o número da nota avulsa. Tente de novo.");
}

/**
 * Relê UMA RPS no Questor e atualiza tomador/valor/descrição/data (só pendente/erro;
 * data editada à mão é preservada). Volta o que mudou. Lança se o Questor falhar.
 */
export async function atualizarDoQuestor(id: number): Promise<{ mudou: string[]; mensagem: string }> {
  const l = await obter(id);
  if (l.origem !== "questor") throw new Error("Só notas importadas do Questor podem ser atualizadas por ele.");
  if (acaoReimportacao(l as unknown as Existente) !== "atualizar") throw new Error("Só dá para atualizar nota pendente ou com erro.");
  const r = await getRpsNfse({ rps_inicio: l.rps_numero, rps_fim: l.rps_numero, codigoempresa: l.codigoempresa });
  const achada = (r.dados ?? []).map((x) => linhaParaNota(x as LinhaBruta)).find((x) => x.nota.rps_numero === l.rps_numero && x.nota.rps_serie === l.rps_serie);
  if (!achada) throw new Error(`RPS ${l.rps_numero} não encontrada no Questor.`);
  const n = achada.nota;
  const tomador = mesclarTomador(l.tomador as unknown as Record<string, unknown>, n.tomador as unknown as Record<string, unknown>);
  const mudou = diferencasTomador(l.tomador as unknown as Record<string, unknown>, tomador);
  const d = dataParaGravar(n.data_prestacao, l as unknown as Existente, null);
  if (Number(l.valor) !== Number(n.valor)) mudou.push("valor");
  if ((l.descricao ?? "") !== (n.descricao ?? "")) mudou.push("descricao");
  if (l.data_prestacao !== d.data) mudou.push("data");
  const { data: ok } = await db().from("nfse_notas").update({
    tomador, valor: n.valor, descricao: n.descricao, codigo_servico: n.codigo_servico, observacao: n.observacao || null,
    data_prestacao: d.data, problemas: achada.problemas, atualizado_em: new Date().toISOString(),
    ...(mudou.length ? { status: "pendente", erro: null } : {}),
  }).eq("id", id).in("status", ATUALIZAVEIS as unknown as string[]).select("id");
  if (!ok?.length) throw new Error("A nota mudou de status; nada foi alterado.");
  return { mudou, mensagem: mudou.length ? `RPS ${l.rps_numero} atualizada do Questor (${mudou.join(", ")}). Pode emitir de novo.` : `RPS ${l.rps_numero}: nada mudou no Questor.` };
}

export async function listar(filtro: { empresa?: number; status?: string; de?: number; ate?: number }) {
  let q = db().from("nfse_notas").select("*").eq("codigoempresa", filtro.empresa ?? 725).order("rps_numero", { ascending: false }).limit(500);
  if (filtro.status) q = q.eq("status", filtro.status);
  if (filtro.de) q = q.gte("rps_numero", filtro.de);
  if (filtro.ate) q = q.lte("rps_numero", filtro.ate);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []) as LinhaNfse[];
}

async function obter(id: number): Promise<LinhaNfse> {
  const { data } = await db().from("nfse_notas").select("*").eq("id", id).maybeSingle();
  if (!data) throw new Error("Nota não encontrada.");
  return data as LinhaNfse;
}

export type ResultadoEmissao =
  | { ok: true; protocolo: string; numero: string | null; pdf: string }
  | { ok: false; aguardar: false; erro: string };

/**
 * Emite UMA nota no Padrão Nacional. A NFS-e volta na resposta; em seguida o
 * PDF é gerado, publicado no Zen e o número vai para o Questor.
 */
export async function emitirNota(id: number, email: string): Promise<ResultadoEmissao> {
  const sb = db();
  const l = await obter(id);
  if (l.status === "emitida" || l.status === "manual") return { ok: false, aguardar: false, erro: "Esta nota já foi emitida." };
  if (l.problemas?.length) return { ok: false, aguardar: false, erro: `Corrija antes de emitir: ${l.problemas.join("; ")}` };

  let emp: Awaited<ReturnType<typeof carregarEmpresa>>;
  try { emp = await carregarEmpresa(l.codigoempresa); }
  catch (e) { return { ok: false, aguardar: false, erro: e instanceof Error ? e.message : "Empresa sem configuração." }; }
  // Antes de emitir, relê a RPS no Questor (tomador pode ter sido corrigido lá). Questor fora: segue com o que tem.
  let l2 = l;
  if (l.origem === "questor") {
    try { const r = await atualizarDoQuestor(id); if (r.mudou.length) l2 = await obter(id); } catch { /* segue com o snapshot */ }
    if (l2.problemas?.length) return { ok: false, aguardar: false, erro: `Corrija antes de emitir: ${l2.problemas.join("; ")}` };
  }
  const nota = await paraNac(l2);
  if (l.rps_serie === SERIE_AVULSA) nota.serie = serieDpsAvulsa(emp.cfg.serie);
  const prob = validarNac(nota, hojeBR(), emp.cfg.cnpj);
  if (prob.length) return { ok: false, aguardar: false, erro: prob.join("; ") };

  // Trava contra duplo clique / duas abas.
  const { data: preso } = await sb.from("nfse_notas").update({ status: "emitindo", atualizado_em: new Date().toISOString() })
    .eq("id", id).in("status", ["pendente", "erro"]).select("id");
  if (!preso?.length) return { ok: false, aguardar: false, erro: "Esta nota já está sendo emitida." };

  try {
    const r = await emitirNacional(nota, emp.cfg, emp.cert);
    if (!r.ok) {
      const msg = r.codigos.includes("E0014")
        ? `${r.erro} — Este número de DPS (${l.rps_numero}) já foi usado no Portal Nacional: provavelmente a nota JÁ FOI EMITIDA. Confira no portal e marque como manual.`
        : mensagemErroSefin(r.erro, r.codigos);
      await sb.from("nfse_notas").update({ status: "erro", erro: msg, atualizado_em: new Date().toISOString() }).eq("id", id);
      return { ok: false, aguardar: false, erro: msg };
    }
    await sb.from("nfse_notas").update({
      status: "emitida", erro: null, protocolo: r.chave, chave_acesso: r.chave, numero_nota: r.nNFSe,
      data_emissao: r.dhProc, nfse_xml: r.nfseXml, valor_liquido: r.vLiq ? Number(r.vLiq) : null,
      ambiente: emp.cfg.ambiente, emitido_por: email, emitido_em: new Date().toISOString(), atualizado_em: new Date().toISOString(),
    }).eq("id", id);
    // PDF/Zen/Questor ficam para depois (tela ao fim do lote e agendador a cada 10 min):
    // a emissão volta rápido e o lote anda.
    return { ok: true, protocolo: r.chave, numero: r.nNFSe, pdf: "PDF e Zen em seguida" };
  } catch (e) {
    const msg = e instanceof NacionalError || e instanceof Error ? e.message : "Falha ao emitir.";
    await sb.from("nfse_notas").update({ status: "erro", erro: msg, atualizado_em: new Date().toISOString() }).eq("id", id);
    return { ok: false, aguardar: false, erro: msg };
  }
}

/** Troca a data de prestação (competência) de uma RPS ainda não emitida. */
export async function alterarData(id: number, data: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) throw new Error("Data inválida.");
  if (data > new Date().toISOString().slice(0, 10)) throw new Error("A prefeitura não aceita data futura.");
  const { data: r } = await db().from("nfse_notas").update({ data_prestacao: data, data_manual: true, atualizado_em: new Date().toISOString() })
    .eq("id", id).in("status", ["pendente", "erro", "ignorada"]).select("id");
  if (!r?.length) throw new Error("Só dá para mudar a data de RPS ainda não emitida.");
}

/** Confere a nota sem emitir: dados do tomador, IBGE, certificado A1 e configuração. */
export async function verificarNota(id: number): Promise<{ status: "ok" | "erro"; mensagem: string }> {
  const l = await obter(id);
  try {
    const { empresa, cfg, cert: c } = await carregarEmpresa(l.codigoempresa);
    const nota = await paraNac(l);
    if (l.rps_serie === SERIE_AVULSA) nota.serie = serieDpsAvulsa(cfg.serie);
    const prob = [...(l.problemas ?? []), ...validarNac(nota, hojeBR(), cfg.cnpj)];
    const falta = problemasConfig(cfg);
    if (falta.length) prob.push(`Configuração da ${empresa.nome} incompleta: ${falta.join(", ")}`);
    try { conferirCertificado(c, cfg.cnpj); } catch (e) { prob.push(e instanceof Error ? e.message : "Certificado inválido"); }
    if (prob.length) return { status: "erro", mensagem: `RPS ${l.rps_numero}: ${prob.join("; ")}` };
    return { status: "ok", mensagem: `RPS ${l.rps_numero}: pronta para o Portal Nacional (${cfg.ambiente === 1 ? "PRODUÇÃO" : "produção restrita / teste"}). Certificado válido até ${c.validade.toLocaleDateString("pt-BR")}. Nada foi emitido.` };
  } catch (e) {
    return { status: "erro", mensagem: e instanceof Error ? e.message : "Falha ao verificar." };
  }
}

/** Nota emitida direto no Portal Nacional, à mão: marca e segue para a próxima. */
export async function marcarManual(id: number, email: string) {
  await db().from("nfse_notas").update({
    status: "manual", erro: null, emitido_por: email, emitido_em: new Date().toISOString(), atualizado_em: new Date().toISOString(),
  }).eq("id", id).neq("status", "emitida");
}

export async function ignorar(id: number, voltar: boolean) {
  await db().from("nfse_notas").update({ status: voltar ? "pendente" : "ignorada", atualizado_em: new Date().toISOString() })
    .eq("id", id).in("status", voltar ? ["ignorada", "manual"] : ["pendente", "erro"]);
}

function nomePdf(numeroNota: string, razao: string) {
  const s = razao.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 50);
  return `NFSe_${numeroNota}_${s}.pdf`;
}

type LinhaZen = LinhaNfse & { zen_xml_erro?: string | null; pdf_origem?: string | null; zen_xml_documento_id?: string | null; zen_lock_em?: string | null; pdf_tentativas?: number | null;
  zen_pdf_envio_em?: string | null; zen_xml_envio_em?: string | null; zen_lock_dono?: string | null };

/**
 * Trava por nota, atômica (UPDATE ... WHERE livre-ou-vencida), com validade de 15 min —
 * bem maior que a função (60 s): tela e agendador nunca processam a mesma nota juntos.
 * Só quem travou solta (dono).
 */
async function travarZen(id: number, dono: string): Promise<boolean> {
  const limite = new Date(Date.now() - LOCK_ZEN_MS).toISOString();
  const { data } = await db().from("nfse_notas").update({ zen_lock_em: new Date().toISOString(), zen_lock_dono: dono })
    .eq("id", id).or(`zen_lock_em.is.null,zen_lock_em.lt.${limite}`).select("id");
  return !!data?.length;
}
const soltarZen = (id: number, dono: string) => db().from("nfse_notas").update({ zen_lock_em: null, zen_lock_dono: null }).eq("id", id).eq("zen_lock_dono", dono);

type Parte = "pdf" | "xml";
const COL = {
  pdf: { id: "zen_documento_id", envio: "zen_pdf_envio_em", erro: "zen_erro" },
  xml: { id: "zen_xml_documento_id", envio: "zen_xml_envio_em", erro: "zen_xml_erro" },
} as const;
const A_CONFERIR = (p: Parte) => `Envio do ${p === "pdf" ? "PDF" : "XML"} sem confirmação do Zen: confira no Zen se chegou e use "Conferi" na tela.`;

/** Grava o id do documento (só se ainda não houver — nunca troca/zera id gravado). */
async function gravarId(id: number, p: Parte, doc: string, extra: Record<string, unknown> = {}) {
  await db().from("nfse_notas").update({ [COL[p].id]: doc, [COL[p].envio]: null, [COL[p].erro]: null, ...extra }).eq("id", id).is(COL[p].id, null);
}

/** Procura no Zen (só leitura) um documento já publicado com o mesmo título e cliente. */
async function procurarNoZen(titulo: string, codigoCliente: string, desde: string | null | undefined, prazo: number): Promise<string | null> {
  const t = Math.min(15_000, timeoutEnvio(prazo));
  if (t < 5_000) return null;
  const ini = new Date(new Date(desde ?? Date.now() - 30 * 86_400_000).getTime() - 86_400_000).toISOString().slice(0, 10);
  const fim = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  try { return acharDocumento(await consultarDocumentos(ini, fim, CATEGORIA_ZEN_NFSE, t), titulo, codigoCliente); }
  catch { return null; }
}

/**
 * Envia UMA parte (PDF ou XML) ao Zen com a marcação "em envio" gravada ANTES do
 * POST /documentos. Se o id não voltar gravado, a marcação fica → "a conferir".
 */
async function enviarParte(id: number, p: Parte, reenviar: boolean, prazo: number, arquivo: () => Promise<{ nome: string; bytes: Buffer; tipo: string }>,
  doc: Parameters<typeof importarDocumento>[0], extraOk: Record<string, unknown> = {}): Promise<{ status: "ok" | "pendente" | "erro" | "a_conferir"; msg: string }> {
  const sb = db();
  if (!podeComecarEnvio(prazo)) return { status: "pendente", msg: "sem tempo nesta chamada" };
  const a = await arquivo();
  if (!podeComecarEnvio(prazo)) return { status: "pendente", msg: "sem tempo nesta chamada" };
  let codigoArquivo: string;
  try { codigoArquivo = await uploadArquivo(a.nome, a.bytes, a.tipo, timeoutEnvio(prazo)); } // upload sozinho não cria documento
  catch (e) {
    const msg = e instanceof Error ? e.message : "Falha no upload.";
    await sb.from("nfse_notas").update({ [COL[p].erro]: msg.slice(0, 400) }).eq("id", id);
    return { status: "erro", msg };
  }
  if (timeoutEnvio(prazo) < MIN_PARA_ENVIAR_MS - 8_000) return { status: "pendente", msg: "sem tempo nesta chamada" };
  // Marcação "em envio" — atômica: só marca se ainda não há id (nem marcação, salvo reenvio conferido).
  let q = sb.from("nfse_notas").update({ [COL[p].envio]: new Date().toISOString(), [COL[p].erro]: null }).eq("id", id).is(COL[p].id, null);
  if (!reenviar) q = q.is(COL[p].envio, null);
  const { data: marcou, error: errMarca } = await q.select("id");
  if (errMarca || !marcou?.length) return { status: "a_conferir", msg: "não foi possível marcar o envio; nada enviado" };
  let docId: string;
  try { docId = await importarDocumento({ ...doc, codigoArquivo, timeoutMs: timeoutEnvio(prazo) }); }
  catch (e) {
    const msg = e instanceof Error ? e.message : "Falha no Zen.";
    if (e instanceof QuestorZenError && recusaDefinitiva(e.status)) {
      // O Zen recusou (ex.: sem permissão): nada foi criado; pode tentar de novo depois.
      await sb.from("nfse_notas").update({ [COL[p].envio]: null, [COL[p].erro]: msg.slice(0, 400) }).eq("id", id).is(COL[p].id, null);
      return { status: "erro", msg };
    }
    await sb.from("nfse_notas").update({ [COL[p].erro]: A_CONFERIR(p) }).eq("id", id).is(COL[p].id, null);
    return { status: "a_conferir", msg };
  }
  await gravarId(id, p, docId, extraOk);
  return { status: "ok", msg: "" };
}

/** Tela: "Conferi no Zen: chegou" — marca a parte como enviada (sem enviar nada). */
export async function confirmarNoZen(id: number, p: Parte, email: string) {
  await gravarId(id, p, `conferido-manual:${email.split("@")[0]}`, p === "pdf" ? { pdf_ok: true } : {});
}

/**
 * Publica a NFS-e no Zen: o DANFSe (oficial do ADN; se não vier, a réplica no
 * leiaute da NT 008/2026 gerada do XML oficial) + o XML oficial da nota, como
 * dois documentos do cliente na mesma categoria/competência. Grava o número no
 * Questor. Pode rodar de novo: o que já foi feito não se repete (nada duplica
 * no Zen; PDF já enviado não é substituído — só sobe o XML que faltar).
 */
export async function baixarEPublicar(id: number, opts: { aceitarProvisorio?: boolean; reenviar?: Parte; prazo?: number } = {}): Promise<{ status: "ok" | "pendente" | "erro"; mensagem: string }> {
  const sb = db();
  // Prazo da função (maxDuration 60 s): nenhum envio ao Zen começa sem folga para terminar antes.
  const prazo = opts.prazo ?? Date.now() + 50_000;
  const l = (await obter(id)) as LinhaZen;
  await sb.from("nfse_notas").update({ pdf_tentativas: (l.pdf_tentativas ?? 0) + 1, pdf_ultima_tentativa: new Date().toISOString() }).eq("id", id);
  if (l.status !== "emitida") return { status: "erro", mensagem: "Só há PDF para notas emitidas pelo Núcleo (as manuais ficam no Portal Nacional)." };
  if (!l.chave_acesso) return { status: "erro", mensagem: "A nota não tem chave de acesso." };

  let xml = l.nfse_xml;
  if (!xml) {
    const emp = await carregarEmpresa(l.codigoempresa);
    xml = await consultarNfse(l.chave_acesso, (l.ambiente === 1 ? 1 : 2), emp.cert);
    if (!xml) return { status: "pendente", mensagem: "A Sefin ainda não devolveu o XML da NFS-e. Tente de novo em alguns minutos." };
    await sb.from("nfse_notas").update({ nfse_xml: xml }).eq("id", id);
  }
  const numero = l.numero_nota ?? String(l.rps_numero);

  // Número da NFS-e de volta no RPS do Questor (só em produção; não trava o resto).
  // A rota de gravação do Questor só cobre o escritório da PHD Contábil (725).
  if (l.ambiente === 1 && l.codigoempresa === 725 && l.rps_serie !== SERIE_AVULSA && l.numero_nota && !l.questor_ok) {
    try {
      const r = await gravarNfseNoQuestor(l.rps_serie, l.rps_numero, {
        usuario: "nucleo-financeiro", numero_nfse: l.numero_nota, serie_nfse: "nacional",
        codigo_verificacao: l.chave_acesso, data_emissao: l.data_emissao ?? new Date().toISOString(),
      }, { dryRun: false, idempotencyKey: `nucleo-nfse-${l.rps_serie}-${l.rps_numero}-${l.numero_nota}` });
      await sb.from("nfse_notas").update(r.ok
        ? { questor_ok: true, questor_erro: null }
        : { questor_erro: `HTTP ${r.status}: ${JSON.stringify(r.corpo.detail ?? r.corpo.erro ?? "").slice(0, 300)}` }).eq("id", id);
    } catch (e) {
      await sb.from("nfse_notas").update({ questor_erro: e instanceof Error ? e.message : "falha" }).eq("id", id);
    }
  }

  const completo = !!l.zen_documento_id && !!l.zen_xml_documento_id;
  if (completo) return { status: "ok", mensagem: `NFS-e ${numero}: PDF e XML já estavam no Zen.` };

  // Fora do Zen (teste, sem token, consumidor final): só garante o PDF.
  const semZen = l.ambiente !== 1 ? "teste — não vai para o Zen" : !hasQuestorZenToken() ? "Zen não configurado" : !l.tomador.cpf_cnpj ? "consumidor final, sem cliente no Zen" : "";
  if (semZen) {
    if (!l.pdf_ok) { await pdfOficialOuReplica(l, xml); await sb.from("nfse_notas").update({ pdf_ok: true, atualizado_em: new Date().toISOString() }).eq("id", id); }
    return { status: "ok", mensagem: `NFS-e ${numero}: PDF ok (${semZen}).` };
  }

  const dono = randomUUID();
  if (!(await travarZen(id, dono))) return { status: "pendente", mensagem: `NFS-e ${numero}: já está sendo enviada ao Zen.` };
  try {
    // Relê depois da trava: outra chamada pode ter acabado de publicar.
    const atual = (await obter(id)) as LinhaZen;
    const dec: Record<Parte, Decisao> = {
      pdf: decidirEnvio({ id: atual.zen_documento_id, envioEm: atual.zen_pdf_envio_em }, { reenviarConferido: opts.reenviar === "pdf" }),
      xml: decidirEnvio({ id: atual.zen_xml_documento_id, envioEm: atual.zen_xml_envio_em, erro: atual.zen_xml_erro }, { reenviarConferido: opts.reenviar === "xml" }),
    };
    if (dec.pdf === "pronto" && dec.xml === "pronto") return { status: "ok", mensagem: `NFS-e ${numero}: PDF e XML já estavam no Zen.` };
    let cliente: Awaited<ReturnType<typeof consultarCliente>>;
    try { cliente = await consultarCliente(l.tomador.cpf_cnpj); }
    catch (e) {
      const msg = e instanceof ClienteNaoEncontradoError ? "Cliente não cadastrado no Zen (CRM > Clientes)." : e instanceof Error ? e.message : "Falha no Zen.";
      if (dec.pdf === "enviar") await sb.from("nfse_notas").update({ zen_erro: msg }).eq("id", id);
      return { status: "ok", mensagem: `NFS-e ${numero}: não subiu para o Zen: ${msg}` };
    }
    const [a, m, d] = l.data_prestacao.split("-");
    const base = { codigoCategoria: CATEGORIA_ZEN_NFSE, codigoCliente: cliente.CodigoCliente, dataCompetencia: `${d}/${m}/${a}`, valor: Number(l.valor).toFixed(2) };
    const razao = l.tomador.razao_social.slice(0, 50);
    const titulo: Record<Parte, string> = { pdf: `NFS-e ${numero} - ${razao}`, xml: `NFS-e ${numero} - XML - ${razao}` };

    // "A conferir": nunca reenvia sozinho. Só tenta achar no Zen (leitura) e, se achar, grava o id.
    for (const p of ["pdf", "xml"] as const) {
      if (dec[p] !== "a_conferir") continue;
      const desde = p === "pdf" ? atual.zen_pdf_envio_em : atual.zen_xml_envio_em ?? /^ENVIANDO (\S+)/.exec(atual.zen_xml_erro ?? "")?.[1];
      const achado = await procurarNoZen(titulo[p], cliente.CodigoCliente, desde ?? l.emitido_em, prazo);
      if (achado) { await gravarId(id, p, achado, p === "pdf" ? { pdf_ok: true } : {}); dec[p] = "pronto"; }
      else await sb.from("nfse_notas").update({ [COL[p].erro]: A_CONFERIR(p) }).eq("id", id).is(COL[p].id, null);
    }

    const msgs: string[] = [];
    const st: { pior: "ok" | "pendente" | "erro" } = { pior: "ok" };
    const anota = (s: string, txt: string) => { msgs.push(txt); if (s === "erro" || s === "a_conferir") st.pior = "erro"; else if (s === "pendente" && st.pior === "ok") st.pior = "pendente"; };

    // 1) PDF (só se ainda não foi; nunca substitui o que já está no Zen).
    let origem = atual.pdf_origem ?? null;
    if (dec.pdf === "enviar") {
      const r = await enviarParte(id, "pdf", opts.reenviar === "pdf", prazo, async () => {
        const pdf = await pdfOficialOuReplica(l, xml!);
        origem = pdf.origem;
        return { nome: nomePdf(numero, l.tomador.razao_social), bytes: pdf.bytes, tipo: "application/pdf" };
      }, {
        ...base, codigoArquivo: "", titulo: titulo.pdf,
        observacao: `NFS-e (Padrão Nacional) emitida pelo Núcleo Contábil. RPS ${l.rps_serie}-${l.rps_numero}.`,
      }, { pdf_ok: true, atualizado_em: new Date().toISOString() });
      if (r.status === "ok") await sb.from("nfse_notas").update({ pdf_origem: origem }).eq("id", id);
      anota(r.status, r.status === "ok" ? `PDF (${origem === "oficial" ? "DANFSe oficial" : "réplica do DANFSe"}) enviado` : r.status === "a_conferir" ? "PDF a conferir no Zen" : `PDF: ${r.msg}`);
    } else if (dec.pdf === "a_conferir") anota("a_conferir", "PDF a conferir no Zen");

    // 2) XML oficial da nota (segundo documento).
    if (dec.xml === "enviar") {
      const r = await enviarParte(id, "xml", opts.reenviar === "xml", prazo,
        async () => ({ nome: `NFSe_${numero}.xml`, bytes: Buffer.from(xml!, "utf8"), tipo: "application/xml" }), {
          ...base, codigoArquivo: "", titulo: titulo.xml,
          observacao: `XML oficial da NFS-e (Padrão Nacional), chave ${l.chave_acesso}. RPS ${l.rps_serie}-${l.rps_numero}.`,
        });
      anota(r.status, r.status === "ok" ? "XML enviado" : r.status === "a_conferir" ? "XML a conferir no Zen" : `XML: ${r.msg}`);
    } else if (dec.xml === "a_conferir") anota("a_conferir", "XML a conferir no Zen");

    return { status: st.pior, mensagem: `NFS-e ${numero} no Zen: ${msgs.join("; ") || "nada a enviar"}.` };
  } finally {
    await soltarZen(id, dono);
  }
}

/**
 * PDF da nota: primeiro o DANFSe OFICIAL do Portal Nacional (ADN); se não vier
 * (qualquer falha), a réplica gerada do XML oficial no leiaute da NT 008/2026.
 * `gravar` = registra o motivo da falha do oficial na nota.
 */
async function pdfOficialOuReplica(l: LinhaNfse, xml: string, gravar = true): Promise<{ bytes: Buffer; origem: "oficial" | "replica" }> {
  try {
    const emp = await carregarEmpresa(l.codigoempresa);
    const r = await baixarDanfseOficial(l.chave_acesso!, l.ambiente === 1 ? 1 : 2, emp.cert);
    if (r.pdf) {
      if (gravar) await db().from("nfse_notas").update({ pdf_oficial_erro: null }).eq("id", l.id);
      return { bytes: r.pdf, origem: "oficial" };
    }
    if (gravar) await registrarFalhaOficial(l, r.motivo);
  } catch (e) {
    if (gravar) await registrarFalhaOficial(l, e instanceof Error ? e.message : "falha");
  }
  return { bytes: await gerarDanfse(xml, l.chave_acesso!, l.ambiente ?? 2), origem: "replica" };
}

async function registrarFalhaOficial(l: LinhaNfse, motivo: string) {
  await db().from("nfse_notas").update({ pdf_oficial_erro: motivo.slice(0, 400) }).eq("id", l.id);
}

/** PDF da nota para abrir/baixar na tela: o oficial do Portal se vier; senão a réplica. */
export async function pdfDaNota(id: number): Promise<{ nome: string; bytes: Buffer }> {
  const l = await obter(id);
  if (!l.chave_acesso) throw new Error("Nota sem chave de acesso.");
  const xml = l.nfse_xml ?? (await consultarNfse(l.chave_acesso, (l.ambiente === 1 ? 1 : 2), (await carregarEmpresa(l.codigoempresa)).cert));
  if (!xml) throw new Error("XML da NFS-e ainda indisponível.");
  return { nome: nomePdf(l.numero_nota ?? String(l.rps_numero), l.tomador.razao_social), bytes: (await pdfOficialOuReplica(l, xml, false)).bytes };
}

/**
 * Agendador (pg_cron de hora em hora, encadeado): PDF + XML no Zen e Questor
 * das notas emitidas que ainda não fecharam.
 */
type LinhaPend = { id: number; zen_documento_id: string | null; zen_xml_documento_id: string | null; pdf_ok: boolean; pdf_origem: string | null; questor_ok: boolean | null; rps_serie: string;
  codigoempresa: number; tomador: { cpf_cnpj?: string } | null; pdf_tentativas: number | null; pdf_ultima_tentativa: string | null; emitido_em: string | null;
  pdf_oficial_erro: string | null; zen_erro: string | null; zen_xml_erro: string | null; zen_pdf_envio_em: string | null; zen_xml_envio_em: string | null };

const vaiAoZen = (n: LinhaPend) => !!n.tomador?.cpf_cnpj;
const faltaZen = (n: LinhaPend) => vaiAoZen(n) && (!n.zen_documento_id || !n.zen_xml_documento_id);
const conferirZen = (n: LinhaPend) => { const c = aConferir(n); return vaiAoZen(n) && (c.pdf || c.xml); };

/** Todas as emitidas em produção, mais antigas primeiro. */
async function emitidasProducao(): Promise<LinhaPend[]> {
  const todas: LinhaPend[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await db().from("nfse_notas")
      .select("id,zen_documento_id,zen_xml_documento_id,pdf_ok,pdf_origem,questor_ok,rps_serie,codigoempresa,tomador,pdf_tentativas,pdf_ultima_tentativa,emitido_em,pdf_oficial_erro,zen_erro,zen_xml_erro,zen_pdf_envio_em,zen_xml_envio_em")
      .eq("status", "emitida").eq("ambiente", 1)
      .order("emitido_em", { ascending: true, nullsFirst: true }).order("id").range(de, de + 999);
    if (error) throw new Error(error.message);
    todas.push(...((data ?? []) as LinhaPend[]));
    if ((data ?? []).length < 1000) break;
  }
  return todas;
}

/** As que ainda não fecharam (PDF, Zen — PDF e XML — ou Questor). */
async function pendentesPdf(): Promise<LinhaPend[]> {
  return (await emitidasProducao()).filter((n) => !n.pdf_ok || faltaZen(n)
    || (!n.questor_ok && n.codigoempresa === 725 && n.rps_serie !== SERIE_AVULSA));
}

/**
 * Agendador (pg_cron de hora em hora, encadeado): publica no Zen (DANFSe
 * oficial ou réplica + XML) e grava no Questor as notas que não fecharam — mais antigas primeiro, várias ao
 * mesmo tempo, com espera crescente por nota (nunca desiste). Para antes do
 * limite da função e devolve quantas ainda estão na vez ("restantes"); o
 * pg_cron chama de novo até zerar.
 */
export async function processarPendentesPdf(orcamentoMs = 50_000, concorrencia = 4) {
  const inicio = Date.now();
  const pend = await pendentesPdf();
  const naVez = pend.filter((n) => elegivel(n));
  const res = { pendentesTotal: pend.length, naVez: naVez.length, tentadas: 0, ok: 0, pendentes: 0, erros: 0, restantes: 0, emEspera: pend.length - naVez.length, aConferir: pend.filter(conferirZen).length };
  const prazo = inicio + orcamentoMs;
  // Sem Promise.race: cada nota termina (o envio ao Zen já respeita o prazo) antes de a função responder —
  // responder com envio em andamento fazia a Vercel congelar a função no meio do POST (id nunca gravado).
  res.tentadas = await emPool(naVez, concorrencia, prazo - MIN_PARA_ENVIAR_MS, async (n) => {
    const r = await baixarEPublicar(n.id, { prazo }).catch(() => ({ status: "erro" as const, mensagem: "" }));
    if (r.status === "ok") res.ok++; else if (r.status === "pendente") res.pendentes++; else res.erros++;
  });
  res.restantes = naVez.length - res.tentadas;
  return res;
}

/** Resumo para a tela: no Zen com DANFSe oficial / com réplica, XML enviado, pendentes e motivos. */
export async function resumoPendentesPdf(codigoempresa?: number) {
  const todas = (await emitidasProducao()).filter((n) => codigoempresa == null || n.codigoempresa === codigoempresa);
  const noZen = todas.filter((n) => n.zen_documento_id);
  const pend = todas.filter((n) => faltaZen(n));
  const motivos: Record<string, number> = {};
  for (const n of pend) {
    const m = motivoAgrupado(null, n.zen_erro ?? n.zen_xml_erro, !n.zen_documento_id ? "PDF" : "XML");
    motivos[m] = (motivos[m] ?? 0) + 1;
  }
  const ultima = todas.map((n) => n.pdf_ultima_tentativa).filter(Boolean).sort().pop() ?? null;
  return {
    zenOficial: noZen.filter((n) => n.pdf_origem === "oficial").length,
    zenReplica: noZen.filter((n) => n.pdf_origem !== "oficial").length,
    xmlEnviado: todas.filter((n) => n.zen_xml_documento_id).length,
    pendentes: pend.length,
    aConferir: todas.filter(conferirZen).length,
    semPdfNoZen: pend.filter((n) => !n.zen_documento_id).length,
    soFaltaXml: pend.filter((n) => n.zen_documento_id && !n.zen_xml_documento_id).length,
    consumidorFinal: todas.filter((n) => !vaiAoZen(n)).length,
    emEspera: pend.filter((n) => !elegivel(n)).length,
    ultimaTentativa: ultima, proximaRodada: proximaRodada().toISOString(),
    motivos: Object.entries(motivos).sort((a, b) => b[1] - a[1]).map(([motivo, qtd]) => ({ motivo, qtd })),
  };
}
