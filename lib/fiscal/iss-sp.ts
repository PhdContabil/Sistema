// Fiscal · ISS SP (DAMSP) — SERVIDOR.
// Cadastro das Senhas Web, processamento por empresa (lê guias, emite as
// pendentes, guarda o PDF), rodada noturna em lotes e envio ao Zen
// (Tributário › Retenções Municipais) e ao Tareffa.
import crypto from "node:crypto";
import { db } from "@/lib/nfse/procuracao";
import { cifrar, decifrar } from "@/lib/nfse/empresas";
import { entrar, contribuintes, listarGuias, emitirGuia, pdfDaGuia, PrefeituraSpError, type GuiaSp } from "./iss-sp-portal";
import { consultarCategorias, consultarCliente, uploadArquivo, importarDocumento, hasQuestorZenToken, ClienteNaoEncontradoError, QuestorZenError } from "@/lib/questor-zen";
import { acharCategoria, listarCategorias, type NoCategoria } from "@/lib/dare-sp-zen-formato";
import { publicarNoTareffa, tareffaConfigurado } from "@/lib/tareffa-documentos";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

const BUCKET = "iss-sp-guias";
const dig = (v: unknown) => String(v ?? "").replace(/\D/g, "");

export interface EmpresaIssSp {
  codigoempresa: number; nome: string; cnpj: string; usuario: string; ativo: boolean; emitir_auto: boolean;
  ultima_execucao: string | null; ultima_competencia: string | null; ultimo_status: string | null; ultimo_erro: string | null;
  /** Tem Senha Web guardada (a senha em si nunca sai do servidor). */
  tem_senha: boolean;
}
export interface GuiaIssSp {
  id: number; codigoempresa: number; ccm: string; razao: string | null; competencia: string; numero_guia: string;
  situacao: "a_emitir" | "emitida"; valor: number | null; vencimento: string | null; emissao: string | null; pdf_path: string | null;
  zen_documento_id: string | null; zen_erro: string | null; tareffa_documento_id: string | null; tareffa_erro: string | null; atualizado_em: string;
}
const CAMPOS_EMP = "codigoempresa,nome,cnpj,usuario,ativo,emitir_auto,ultima_execucao,ultima_competencia,ultimo_status,ultimo_erro,solicitado_em,reservado_ate";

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
  const { data, error } = await db().from("iss_sp_empresas").select(CAMPOS_EMP + ",senha_enc").order("nome");
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as (EmpresaIssSp & { senha_enc?: string })[]).map(({ senha_enc, ...e }) => ({ ...e, tem_senha: !!senha_enc }));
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

export interface LinhaImportacao { cnpj: string; nome?: string; login?: string; senha?: string }
export interface ResumoImportacao { novas: number; atualizadas: number; semSenha: number; inativasQuestor: { cnpj: string; nome: string }[]; invalidas: number }

/**
 * Importa a planilha (exportação de clientes do Jettax): só CNPJs ativos na base do
 * Questor; a senha é cifrada aqui. Empresas novas entram em "só consultar"
 * (ou emitir automático, se pedido); as que já existiam mantêm o modo e são reativadas.
 */
export async function importarEmpresas(linhas: LinhaImportacao[], email: string, emitirAuto: boolean, ativas: { codigoempresa: number; nome: string; cnpj: string }[]): Promise<ResumoImportacao> {
  const porCnpj = new Map<string, { codigoempresa: number; nome: string; cnpj: string }[]>();
  for (const a of ativas) { const k = dig(a.cnpj); if (k) porCnpj.set(k, [...(porCnpj.get(k) ?? []), a]); }
  const { data: ja } = await db().from("iss_sp_empresas").select("codigoempresa");
  const existentes = new Set((ja ?? []).map((x) => (x as { codigoempresa: number }).codigoempresa));
  const res: ResumoImportacao = { novas: 0, atualizadas: 0, semSenha: 0, inativasQuestor: [], invalidas: 0 };
  const lote: Record<string, unknown>[] = [];
  const vistos = new Set<number>();
  for (const l of linhas) {
    const cnpj = dig(l.cnpj).padStart(14, "0");
    if (cnpj.length !== 14 || /^0+$/.test(cnpj)) { res.invalidas++; continue; }
    const senha = String(l.senha ?? "").trim();
    if (!senha) { res.semSenha++; continue; }
    const q = porCnpj.get(cnpj);
    if (!q?.length) { res.inativasQuestor.push({ cnpj, nome: String(l.nome ?? "") }); continue; }
    const e = q[0];
    if (vistos.has(e.codigoempresa)) continue;
    vistos.add(e.codigoempresa);
    let usuario = dig(l.login);
    if (usuario.length === 13 || usuario.length === 10) usuario = usuario.padStart(usuario.length === 13 ? 14 : 11, "0");
    if (![11, 14].includes(usuario.length)) usuario = cnpj;
    const linha: Record<string, unknown> = { codigoempresa: e.codigoempresa, nome: e.nome || String(l.nome ?? ""), cnpj, usuario, senha_enc: cifrar(Buffer.from(senha, "utf8")), ativo: true, criado_por: email };
    if (existentes.has(e.codigoempresa)) res.atualizadas++; else { res.novas++; linha.emitir_auto = emitirAuto; }
    lote.push(linha);
  }
  // upsert em duas levas: as novas levam emitir_auto; as existentes mantêm o modo.
  const novas = lote.filter((x) => "emitir_auto" in x), velhas = lote.filter((x) => !("emitir_auto" in x));
  for (const grupo of [novas, velhas]) for (let i = 0; i < grupo.length; i += 200) {
    const { error } = await db().from("iss_sp_empresas").upsert(grupo.slice(i, i + 200), { onConflict: "codigoempresa" });
    if (error) throw new Error(error.message);
  }
  return res;
}

export async function alterarEmpresa(cod: number, campos: { ativo?: boolean; emitir_auto?: boolean }) {
  const { error } = await db().from("iss_sp_empresas").update(campos).eq("codigoempresa", cod);
  if (error) throw new Error(error.message);
}
/** Ações em lote (empresas marcadas na tela). */
export async function alterarVarias(cods: number[], campos: { ativo?: boolean; emitir_auto?: boolean }) {
  if (!cods.length) return;
  const { error } = await db().from("iss_sp_empresas").update(campos).in("codigoempresa", cods);
  if (error) throw new Error(error.message);
}
/** "Rodar agora" em lote: só as ativas e com senha entram na fila. */
export async function solicitarVarias(cods: number[], competencia: string): Promise<number> {
  if (!cods.length) return 0;
  const { data, error } = await db().from("iss_sp_empresas").update({ solicitado_em: new Date().toISOString(), solicitado_comp: competencia, solicitado_emitir: false })
    .in("codigoempresa", cods).eq("ativo", true).neq("senha_enc", "").select("codigoempresa");
  if (error) throw new Error(error.message);
  return (data ?? []).length;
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

// ------------------------------------------------------------------ robô local
// A Prefeitura de SP derruba conexões vindas da nuvem (Vercel, EUA e São
// Paulo): quem fala com ela é o robô local num PC da PHD. O Núcleo só guarda a
// fila, recebe o resultado (guias + PDFs) e envia ao Zen e ao Tareffa.
const hash = (t: string) => crypto.createHash("sha256").update(t).digest("hex");

/** Gera o token do robô local (substitui o anterior). Só o PC fica com ele. */
export async function ativarAgente(email: string, maquina: string): Promise<string> {
  const token = crypto.randomBytes(32).toString("hex");
  const { error } = await db().from("iss_sp_agente").upsert({ id: 1, token_hash: hash(token), maquina: maquina.slice(0, 80), ativado_por: email, ativado_em: new Date().toISOString(), ultimo_contato: null });
  if (error) throw new Error(error.message);
  return token;
}

export async function agenteValido(token: string | null): Promise<boolean> {
  if (!token) return false;
  const { data } = await db().from("iss_sp_agente").select("token_hash").eq("id", 1).maybeSingle();
  const h = (data as { token_hash?: string } | null)?.token_hash;
  if (!h || h.length !== 64) return false;
  const ok = crypto.timingSafeEqual(Buffer.from(h), Buffer.from(hash(token)));
  if (ok) await db().from("iss_sp_agente").update({ ultimo_contato: new Date().toISOString() }).eq("id", 1);
  return ok;
}

export async function statusAgente() {
  const { data } = await db().from("iss_sp_agente").select("maquina,ativado_por,ativado_em,ultimo_contato").eq("id", 1).maybeSingle();
  return (data ?? null) as { maquina: string | null; ativado_por: string | null; ativado_em: string; ultimo_contato: string | null } | null;
}

/** "Rodar agora" / "Emitir guia": entra na fila; o robô local pega em até 1 minuto. */
export async function solicitar(cod: number, competencia: string, emitir: boolean) {
  const { error } = await db().from("iss_sp_empresas").update({ solicitado_em: new Date().toISOString(), solicitado_comp: competencia, solicitado_emitir: emitir }).eq("codigoempresa", cod);
  if (error) throw new Error(error.message);
}

/** Dia do mês da rodada automática (Brasília). */
export const DIA_AGENDADO = 6;
export const diaAgendado = (hoje = hojeBrasilia()) => Number(hoje.slice(8, 10)) === DIA_AGENDADO;

export interface Trabalho {
  codigoempresa: number; nome: string; usuario: string; senha: string; competencia: string;
  /** Emitir mesmo fora da regra (botão "Emitir guia"). */
  forcarEmissao: boolean;
  /** Regra da empresa: emite sozinho as "a emitir" ainda no prazo. */
  emitirAuto: boolean;
  hoje: string;
  /** Guias que já têm PDF guardado (o robô não baixa de novo). */
  comPdf: string[];
}

/**
 * Próximo trabalho: primeiro os pedidos da tela; no dia AGENDADO (dia 6 de
 * cada mês, a partir de 00h em Brasília) as empresas ativas que ainda não
 * rodaram nesse dia, uma atrás da outra até acabar. Reserva por 5 min.
 */
export async function proximoTrabalho(): Promise<Trabalho | null> {
  const agora = new Date(), livre = `reservado_ate.is.null,reservado_ate.lt.${agora.toISOString()}`;
  const sel = "codigoempresa,nome,usuario,senha_enc,emitir_auto,solicitado_em,solicitado_comp,solicitado_emitir";
  let { data } = await db().from("iss_sp_empresas").select(sel).not("solicitado_em", "is", null).or(livre).order("solicitado_em").limit(1);
  let pedido = true;
  if (!data?.length && diaAgendado()) {
    pedido = false;
    const inicioHoje = new Date(`${hojeBrasilia()}T03:00:00Z`).toISOString();
    ({ data } = await db().from("iss_sp_empresas").select(sel).eq("ativo", true)
      .or(`ultima_execucao.is.null,ultima_execucao.lt.${inicioHoje}`).or(livre)
      .order("ultima_execucao", { ascending: true, nullsFirst: true }).limit(1));
  }
  const e = data?.[0] as { codigoempresa: number; nome: string; usuario: string; senha_enc: string; emitir_auto: boolean; solicitado_comp: string | null; solicitado_emitir: boolean } | undefined;
  if (!e) return null;
  await db().from("iss_sp_empresas").update({ reservado_ate: new Date(agora.getTime() + 5 * 60e3).toISOString() }).eq("codigoempresa", e.codigoempresa);
  const competencia = (pedido && e.solicitado_comp) || competenciaPadrao();
  const { data: ja } = await db().from("iss_sp_guias").select("numero_guia").eq("codigoempresa", e.codigoempresa).eq("competencia", competencia).not("pdf_path", "is", null);
  return {
    codigoempresa: e.codigoempresa, nome: e.nome, usuario: e.usuario, senha: decifrar(e.senha_enc).toString("utf8"), competencia,
    forcarEmissao: pedido && e.solicitado_emitir, emitirAuto: e.emitir_auto, hoje: hojeBrasilia(),
    comPdf: (ja ?? []).map((g) => (g as { numero_guia: string }).numero_guia),
  };
}

export interface ResultadoAgente {
  codigoempresa: number; competencia: string; ok: boolean; erro?: string;
  /** CCMs lidos (para limpar "a emitir" que sumiram). */
  ccms: string[];
  guias: (GuiaSp & { emitidaAgora?: boolean; pdfBase64?: string })[];
}

/** Resultado do robô local: grava guias e PDFs, envia ao Zen e ao Tareffa e libera a empresa. */
export async function registrarResultado(r: ResultadoAgente): Promise<ResultadoEmpresa> {
  const cod = r.codigoempresa, avisos: string[] = [];
  let ok = r.ok, mensagem = r.erro ?? "", emitidas = 0;
  const guias = r.guias ?? [];
  try {
    if (r.ok) {
      for (const ccm of r.ccms ?? []) await db().from("iss_sp_guias").delete().eq("ccm", ccm).eq("competencia", r.competencia).eq("situacao", "a_emitir");
      for (const g of guias) {
        if (g.emitidaAgora) emitidas++;
        if (g.situacao === "a_emitir") { await gravarGuia(cod, g); continue; }
        const extra: Partial<GuiaIssSp> = {};
        if (g.pdfBase64) extra.pdf_path = await guardarPdf(g.ccm, g.competencia, g.numero, Buffer.from(g.pdfBase64, "base64"));
        const id = await gravarGuia(cod, g, extra);
        const { data: ja } = await db().from("iss_sp_guias").select("pdf_path,zen_documento_id,tareffa_documento_id").eq("id", id).single();
        const j = ja as { pdf_path: string | null; zen_documento_id: string | null; tareffa_documento_id: string | null };
        if (!j.pdf_path) continue;
        if (!j.zen_documento_id) { const m = await enviarAoZen(id); if (m) avisos.push(`Zen: ${m}`); }
        if (!j.tareffa_documento_id) { const m = await enviarAoTareffa(id); if (m) avisos.push(`Tareffa: ${m}`); }
      }
      mensagem = guias.length ? `${guias.length} guia(s)${emitidas ? `, ${emitidas} emitida(s) agora` : ""}${avisos.length ? ` · ${avisos[0]}` : ""}` : "Sem guia no mês.";
    }
  } catch (x) {
    ok = false; mensagem = x instanceof Error ? x.message : "Falha ao gravar o resultado.";
  }
  await db().from("iss_sp_empresas").update({
    ultima_execucao: new Date().toISOString(), ultima_competencia: r.competencia, reservado_ate: null,
    solicitado_em: null, solicitado_comp: null, solicitado_emitir: false,
    ultimo_status: ok ? (guias.length ? "com_guia" : "sem_guia") : "erro", ultimo_erro: ok ? (avisos.join(" | ") || null) : mensagem,
  }).eq("codigoempresa", cod);
  return { codigoempresa: cod, ok, guias: guias.length, emitidas, mensagem };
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
/** Palavra-chave que o Tareffa usa para reconhecer o documento da guia de ISS SP. */
export const CHAVE_TAREFFA_ISS = "DAMSPISS";

/**
 * A própria guia (é ela que o Tareffa manda ao cliente), com uma linha carimbada no
 * rodapé da 1ª página que o Tareffa lê para identificar e dar baixa na tarefa.
 */
async function pdfTareffa(g: GuiaIssSp & { iss_sp_empresas: { nome: string; cnpj: string } }): Promise<Buffer> {
  const c = dig(g.iss_sp_empresas.cnpj);
  const cnpj = c.length === 14 ? c.replace(/([0-9]{2})([0-9]{3})([0-9]{3})([0-9]{4})([0-9]{2})/, "$1.$2.$3/$4-$5") : c;
  const linha = [CHAVE_TAREFFA_ISS, `CNPJ: ${cnpj}`, `Competencia: ${compBR(g.competencia)}`, `Valor: R$ ${(g.valor ?? 0).toFixed(2).replace(".", ",")}`,
    `Vencimento: ${g.vencimento ? g.vencimento.split("-").reverse().join("/") : ""}`].join("  ");
  const doc = await PDFDocument.load(await baixarPdfGuardado(g.pdf_path!), { ignoreEncryption: true });
  const pag = doc.getPage(0);
  const fonte = await doc.embedFont(StandardFonts.Helvetica);
  pag.drawText(linha, { x: 20, y: 8, size: 7, font: fonte, color: rgb(0.35, 0.35, 0.35) });
  return Buffer.from(await doc.save());
}

export async function enviarAoTareffa(id: number): Promise<string | null> {
  try {
    if (!tareffaConfigurado()) throw new Error("Tareffa não configurado no servidor.");
    const g = await guiaComEmpresa(id);
    if (!g.pdf_path) throw new Error("Guia sem PDF.");
    const nome = `${tituloIss(g.competencia).replace("/", "-")} ${dig(g.iss_sp_empresas.cnpj)}.pdf`;
    const r = await publicarNoTareffa(nome, await pdfTareffa(g));
    await db().from("iss_sp_guias").update({ tareffa_documento_id: r.documentoId, tareffa_erro: null, tareffa_em: new Date().toISOString() }).eq("id", id);
    return null;
  } catch (e) {
    const m = e instanceof Error ? e.message : "falha";
    await db().from("iss_sp_guias").update({ tareffa_erro: m }).eq("id", id);
    return m;
  }
}
