// Fiscal · ISS SP (DAMSP) — SERVIDOR.
// Cadastro das Senhas Web, processamento por empresa (lê guias, emite as
// pendentes, guarda o PDF), rodada noturna em lotes e envio ao Zen
// (Tributário › Retenções Municipais) e ao Tareffa.
import { db } from "@/lib/nfse/procuracao";
import { cifrar, decifrar } from "@/lib/nfse/empresas";
import { entrar, contribuintes, listarGuias, emitirGuia, pdfDaGuia, PrefeituraSpError, type GuiaSp } from "./iss-sp-portal";
import { consultarCategorias, consultarCliente, uploadArquivo, importarDocumento, hasQuestorZenToken, ClienteNaoEncontradoError, QuestorZenError } from "@/lib/questor-zen";
import { acharCategoria, listarCategorias, type NoCategoria } from "@/lib/dare-sp-zen-formato";
import { publicarNoTareffa, tareffaConfigurado } from "@/lib/tareffa-documentos";

const BUCKET = "iss-sp-guias";
const dig = (v: unknown) => String(v ?? "").replace(/\D/g, "");

export interface EmpresaIssSp {
  codigoempresa: number; nome: string; cnpj: string; usuario: string; ativo: boolean; emitir_auto: boolean;
  ultima_execucao: string | null; ultima_competencia: string | null; ultimo_status: string | null; ultimo_erro: string | null;
}
export interface GuiaIssSp {
  id: number; codigoempresa: number; ccm: string; razao: string | null; competencia: string; numero_guia: string;
  situacao: "a_emitir" | "emitida"; valor: number | null; vencimento: string | null; emissao: string | null; pdf_path: string | null;
  zen_documento_id: string | null; zen_erro: string | null; tareffa_documento_id: string | null; tareffa_erro: string | null; atualizado_em: string;
}
const CAMPOS_EMP = "codigoempresa,nome,cnpj,usuario,ativo,emitir_auto,ultima_execucao,ultima_competencia,ultimo_status,ultimo_erro";

/** Hoje em Brasília (AAAA-MM-DD). */
export function hojeBrasilia(): string {
  return new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
}
/** Competência que o robô trata por padrão: o mês anterior (as guias vencem no dia 10). */
export function competenciaPadrao(hoje = hojeBrasilia()): string {
  const [a, m] = hoje.split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 2, 1));
  return d.toISOString().slice(0, 7);
}

// ------------------------------------------------------------------ cadastro
export async function listarEmpresas(): Promise<EmpresaIssSp[]> {
  const { data, error } = await db().from("iss_sp_empresas").select(CAMPOS_EMP).order("nome");
  if (error) throw new Error(error.message);
  return (data ?? []) as EmpresaIssSp[];
}

export async function salvarEmpresa(e: { codigoempresa: number; nome: string; cnpj: string; usuario: string; senha?: string; ativo?: boolean; emitir_auto?: boolean }, email: string) {
  if (!Number(e.codigoempresa)) throw new Error("Escolha a empresa.");
  const usuario = dig(e.usuario);
  if (![11, 14].includes(usuario.length)) throw new Error("Login da Senha Web: informe o CPF ou CNPJ.");
  const linha: Record<string, unknown> = {
    codigoempresa: Number(e.codigoempresa), nome: String(e.nome).trim(), cnpj: dig(e.cnpj), usuario,
    ativo: e.ativo ?? true, emitir_auto: e.emitir_auto ?? true, criado_por: email,
  };
  if (e.senha) linha.senha_enc = cifrar(Buffer.from(e.senha, "utf8"));
  else {
    const { data } = await db().from("iss_sp_empresas").select("codigoempresa").eq("codigoempresa", linha.codigoempresa).maybeSingle();
    if (!data) throw new Error("Informe a Senha Web.");
  }
  const { error } = await db().from("iss_sp_empresas").upsert(linha, { onConflict: "codigoempresa" });
  if (error) throw new Error(error.message);
}

export async function alterarEmpresa(cod: number, campos: { ativo?: boolean; emitir_auto?: boolean }) {
  const { error } = await db().from("iss_sp_empresas").update(campos).eq("codigoempresa", cod);
  if (error) throw new Error(error.message);
}
export async function removerEmpresa(cod: number) {
  const { error } = await db().from("iss_sp_empresas").delete().eq("codigoempresa", cod);
  if (error) throw new Error(error.message);
}

export async function listarGuiasDb(competencia: string): Promise<GuiaIssSp[]> {
  const { data, error } = await db().from("iss_sp_guias").select("*").eq("competencia", competencia).order("razao");
  if (error) throw new Error(error.message);
  return (data ?? []) as GuiaIssSp[];
}

// ------------------------------------------------------------------ robô
export interface ResultadoEmpresa { codigoempresa: number; ok: boolean; guias: number; emitidas: number; mensagem: string }

async function gravarGuia(cod: number, g: GuiaSp, extra: Partial<GuiaIssSp> = {}) {
  const { data, error } = await db().from("iss_sp_guias").upsert({
    codigoempresa: cod, ccm: g.ccm, razao: g.razao, competencia: g.competencia, numero_guia: g.numero,
    situacao: g.situacao, valor: g.valor, vencimento: g.vencimento, emissao: g.emissao, atualizado_em: new Date().toISOString(), ...extra,
  }, { onConflict: "ccm,competencia,numero_guia" }).select("id").single();
  if (error) throw new Error(error.message);
  return (data as { id: number }).id;
}

async function guardarPdf(ccm: string, competencia: string, numero: string, pdf: Buffer) {
  const caminho = `${ccm}/${competencia}/DAMSP_${numero}.pdf`;
  const { error } = await db().storage.from(BUCKET).upload(caminho, pdf, { contentType: "application/pdf", upsert: true });
  if (error) throw new Error(`Guardar PDF: ${error.message}`);
  return caminho;
}

export async function baixarPdfGuardado(caminho: string): Promise<Buffer> {
  const { data, error } = await db().storage.from(BUCKET).download(caminho);
  if (error || !data) throw new Error(`PDF não encontrado (${error?.message ?? caminho}).`);
  return Buffer.from(await data.arrayBuffer());
}

/**
 * Uma empresa: entra com a Senha Web, lê as guias do mês em todos os CCMs que
 * o login enxerga, emite as "a emitir" (se emitir_auto e ainda no prazo, ou se
 * `forcarEmissao`), baixa o PDF das emitidas que ainda não temos e envia ao Zen
 * e ao Tareffa. Nunca lança: o resultado vai para a empresa (ultimo_status).
 */
export async function processarEmpresa(cod: number, competencia = competenciaPadrao(), opc: { forcarEmissao?: boolean; enviar?: boolean } = {}): Promise<ResultadoEmpresa> {
  const { data: e } = await db().from("iss_sp_empresas").select("codigoempresa,nome,cnpj,usuario,senha_enc,emitir_auto").eq("codigoempresa", cod).maybeSingle();
  if (!e) return { codigoempresa: cod, ok: false, guias: 0, emitidas: 0, mensagem: "Empresa não cadastrada." };
  const [ano, mes] = competencia.split("-").map(Number);
  let guias = 0, emitidas = 0; const avisos: string[] = [];
  let ok = true, mensagem = "";
  try {
    const s = await entrar(e.usuario, decifrar(e.senha_enc).toString("utf8"));
    const { lista, html } = await contribuintes(s);
    if (!lista.length) throw new PrefeituraSpError("O login não tem nenhum contribuinte (CCM) em Guias de Pagamento.");
    for (const c of lista) {
      const doMes = await listarGuias(s, c, ano, mes, html);
      // Some "a emitir" que não está mais na lista (foi emitida por fora).
      await db().from("iss_sp_guias").delete().eq("ccm", c.ccm).eq("competencia", competencia).eq("situacao", "a_emitir");
      for (const g of doMes) {
        guias++;
        if (g.situacao === "a_emitir") {
          const noPrazo = !g.vencimento || g.vencimento >= hojeBrasilia();
          if (!(opc.forcarEmissao || (e.emitir_auto && noPrazo))) { await gravarGuia(cod, g); continue; }
          g.numero = await emitirGuia(s, g);
          g.situacao = "emitida"; g.emissao = hojeBrasilia();
          emitidas++;
        }
        const { data: ja } = await db().from("iss_sp_guias").select("id,pdf_path,zen_documento_id,tareffa_documento_id").eq("ccm", g.ccm).eq("competencia", g.competencia).eq("numero_guia", g.numero).maybeSingle();
        let pdfPath = (ja as { pdf_path?: string } | null)?.pdf_path ?? null;
        if (!pdfPath) pdfPath = await guardarPdf(g.ccm, g.competencia, g.numero, await pdfDaGuia(s, g.numero));
        const id = await gravarGuia(cod, g, { pdf_path: pdfPath });
        if (opc.enviar !== false) {
          if (!(ja as { zen_documento_id?: string } | null)?.zen_documento_id) { const m = await enviarAoZen(id); if (m) avisos.push(`Zen: ${m}`); }
          if (!(ja as { tareffa_documento_id?: string } | null)?.tareffa_documento_id) { const m = await enviarAoTareffa(id); if (m) avisos.push(`Tareffa: ${m}`); }
        }
      }
    }
    mensagem = guias ? `${guias} guia(s)${emitidas ? `, ${emitidas} emitida(s) agora` : ""}${avisos.length ? ` · ${avisos[0]}` : ""}` : "Sem guia no mês.";
  } catch (x) {
    ok = false;
    mensagem = x instanceof Error ? x.message : "Falha.";
  }
  await db().from("iss_sp_empresas").update({
    ultima_execucao: new Date().toISOString(), ultima_competencia: competencia,
    ultimo_status: ok ? (guias ? "com_guia" : "sem_guia") : "erro", ultimo_erro: ok ? (avisos.join(" | ") || null) : mensagem,
  }).eq("codigoempresa", cod);
  return { codigoempresa: cod, ok, guias, emitidas, mensagem };
}

/**
 * Rodada (cron): empresas ativas que ainda não rodaram hoje, em paralelo de 3,
 * até o tempo apertar. Quem chama repete enquanto `restantes` > 0.
 */
export async function rodada(orcamentoMs = 45_000, paralelo = 3) {
  const t0 = Date.now();
  const inicioHoje = new Date(`${hojeBrasilia()}T03:00:00Z`).toISOString(); // 00:00 em Brasília
  const { data, error } = await db().from("iss_sp_empresas").select("codigoempresa,ultima_execucao")
    .eq("ativo", true).or(`ultima_execucao.is.null,ultima_execucao.lt.${inicioHoje}`).order("ultima_execucao", { ascending: true, nullsFirst: true }).limit(200);
  if (error) throw new Error(error.message);
  const fila = (data ?? []).map((r) => (r as { codigoempresa: number }).codigoempresa);
  const feitas: ResultadoEmpresa[] = [];
  const comp = competenciaPadrao();
  const trabalhador = async () => {
    while (fila.length && Date.now() - t0 < orcamentoMs) {
      const cod = fila.shift()!;
      feitas.push(await processarEmpresa(cod, comp));
      await new Promise((r) => setTimeout(r, 1500)); // ritmo: não martelar a Prefeitura
    }
  };
  await Promise.all(Array.from({ length: paralelo }, trabalhador));
  return { processadas: feitas.length, erros: feitas.filter((f) => !f.ok).length, restantes: fila.length };
}

// ------------------------------------------------------------------ Zen
const MES_NOME = ["", "01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"];
const compBR = (c: string) => `${MES_NOME[Number(c.slice(5, 7))]}/${c.slice(0, 4)}`;
export const tituloIss = (c: string) => `ISS Retido São Paulo ${compBR(c)}`;

let categoriaCache: string | null = null;
async function categoriaRetencoes(): Promise<string> {
  const fixa = process.env.QUESTOR_ZEN_CATEGORIA_ISS_SP?.trim();
  if (fixa) return fixa;
  if (categoriaCache) return categoriaCache;
  const arvore = (await consultarCategorias()) as unknown as NoCategoria[];
  const cod = acharCategoria(arvore, "Tributário", "Retenções Municipais") ?? acharCategoria(arvore, "Tributario", "Retencoes Municipais");
  if (!cod) throw new Error(`Categoria "Tributário › Retenções Municipais" não existe no Zen. Crie no Edoc ou defina QUESTOR_ZEN_CATEGORIA_ISS_SP. Existentes: ${listarCategorias(arvore).slice(0, 40).join("; ")}`);
  return (categoriaCache = cod);
}

async function guiaComEmpresa(id: number) {
  const { data } = await db().from("iss_sp_guias").select("*, iss_sp_empresas(nome,cnpj)").eq("id", id).maybeSingle();
  if (!data) throw new Error("Guia não encontrada.");
  return data as GuiaIssSp & { iss_sp_empresas: { nome: string; cnpj: string } };
}

/** Envia a guia ao Edoc do Zen. Nunca lança: devolve o motivo da falha (ou null). */
export async function enviarAoZen(id: number): Promise<string | null> {
  try {
    if (!hasQuestorZenToken()) throw new Error("Questor Zen não configurado (QUESTOR_ZEN_TOKEN).");
    const g = await guiaComEmpresa(id);
    if (!g.pdf_path) throw new Error("Guia sem PDF.");
    const categoria = await categoriaRetencoes();
    let cliente: string;
    try { cliente = (await consultarCliente(g.iss_sp_empresas.cnpj)).CodigoCliente; } catch (e) {
      if (e instanceof ClienteNaoEncontradoError) throw new Error(`${g.iss_sp_empresas.nome} não está no CRM do Zen.`);
      throw e;
    }
    const nome = `DAMSP ${g.competencia.replace("-", "")} ${dig(g.iss_sp_empresas.cnpj)} guia ${g.numero_guia}.pdf`;
    const arq = await uploadArquivo(nome, await baixarPdfGuardado(g.pdf_path));
    const base = { codigoCategoria: categoria, codigoCliente: cliente, codigoArquivo: arq, titulo: tituloIss(g.competencia), observacao: `DAMSP nº ${g.numero_guia} · Núcleo Contábil` };
    let doc: string;
    try {
      doc = await importarDocumento({ ...base, dataVencimento: g.vencimento ? g.vencimento.split("-").reverse().join("/") : "", dataCompetencia: compBR(g.competencia), valor: (g.valor ?? 0).toFixed(2).replace(".", ",") });
    } catch (e) {
      if (!(e instanceof QuestorZenError && e.status >= 400 && e.status < 500)) throw e;
      doc = await importarDocumento(base);
    }
    await db().from("iss_sp_guias").update({ zen_documento_id: doc, zen_erro: null, zen_em: new Date().toISOString() }).eq("id", id);
    return null;
  } catch (e) {
    const m = e instanceof Error ? e.message : "falha";
    await db().from("iss_sp_guias").update({ zen_erro: m }).eq("id", id);
    return m;
  }
}

/** Publica no Tareffa (baixa do serviço). Nunca lança. */
export async function enviarAoTareffa(id: number): Promise<string | null> {
  try {
    if (!tareffaConfigurado()) throw new Error("Tareffa não configurado no servidor.");
    const g = await guiaComEmpresa(id);
    if (!g.pdf_path) throw new Error("Guia sem PDF.");
    const nome = `${tituloIss(g.competencia).replace("/", "-")} ${dig(g.iss_sp_empresas.cnpj)}.pdf`;
    const r = await publicarNoTareffa(nome, await baixarPdfGuardado(g.pdf_path));
    await db().from("iss_sp_guias").update({ tareffa_documento_id: r.documentoId, tareffa_erro: null, tareffa_em: new Date().toISOString() }).eq("id", id);
    return null;
  } catch (e) {
    const m = e instanceof Error ? e.message : "falha";
    await db().from("iss_sp_guias").update({ tareffa_erro: m }).eq("id", id);
    return m;
  }
}
