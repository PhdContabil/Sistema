// Fiscal › Notas Fiscais › Consultar notas (SERVIDOR).
// Lê do ADN (Portal Nacional) as NFS-e em que a empresa é prestadora ou tomadora,
// pela distribuição por NSU, com o certificado da PHD (procuração eletrônica).
// Nada é guardado: o XML (gzip+base64, como vem do ADN) vai direto para a tela.
import https from "node:https";
import { gunzipSync } from "node:zlib";
import { db, EMPRESA_CERT_PHD, registrarFalhaDanfse } from "@/lib/nfse/procuracao";
import { carregarEmpresa, cifrar, decifrar } from "@/lib/nfse/empresas";
import { abrirPfx } from "@/lib/nfse/nacional";
import { baixarDanfseOficial, NacionalError } from "@/lib/nfse/nacional";
import { gerarDanfse } from "@/lib/nfse/danfse";
import { retencoesFederais } from "@/lib/fiscal/nfse-zen-formato";

type Cert = Awaited<ReturnType<typeof carregarEmpresa>>["cert"];
const ADN = "https://adn.nfse.gov.br";
const dig = (v: unknown) => String(v ?? "").replace(/\D/g, "");

// ------------------------------------------------------------------ cadastro
export interface EmpresaConsulta {
  codigoempresa: number; nome: string; cnpj: string; criado_por: string | null; criado_em: string;
  /** Certificado A1 do próprio cliente (o arquivo e a senha nunca saem do servidor). */
  cert_validade: string | null; cert_titular: string | null; cert_cnpj: string | null; cert_enviado_por: string | null; cert_enviado_em: string | null;
}
const CAMPOS_CONS = "codigoempresa,nome,cnpj,criado_por,criado_em,cert_validade,cert_titular,cert_cnpj,cert_enviado_por,cert_enviado_em";

export async function listarEmpresasConsulta(): Promise<EmpresaConsulta[]> {
  const { data, error } = await db().from("fiscal_nfse_consulta_empresas").select(CAMPOS_CONS).order("nome");
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as EmpresaConsulta[];
}

/**
 * Certificado do próprio cliente para a consulta: confere senha, validade e CNPJ
 * (mesma raiz) e grava cifrado. Enquanto válido, a consulta usa ele.
 */
export async function salvarCertConsulta(cod: number, pfx: Buffer, senha: string, email: string) {
  const { data } = await db().from("fiscal_nfse_consulta_empresas").select("nome,cnpj").eq("codigoempresa", cod).maybeSingle();
  const e = data as { nome: string; cnpj: string } | null;
  if (!e) throw new NacionalError("Empresa não cadastrada na consulta.");
  if (pfx.length < 500 || pfx.length > 60_000) throw new NacionalError("Arquivo de certificado inválido (.pfx ou .p12).");
  const c = abrirPfx(pfx, senha);
  if (c.validade.getTime() < Date.now()) throw new NacionalError(`Este certificado venceu em ${c.validade.toLocaleDateString("pt-BR")}.`);
  if (!c.cnpj) throw new NacionalError("Não achei o CNPJ no certificado. Precisa ser o e-CNPJ A1 da empresa.");
  if (c.cnpj.slice(0, 8) !== dig(e.cnpj).slice(0, 8)) throw new NacionalError(`Este certificado é do CNPJ ${c.cnpj} (${c.titular.split(":")[0]}), não da ${e.nome}.`);
  const { error } = await db().from("fiscal_nfse_consulta_empresas").update({
    cert_pfx_enc: cifrar(pfx), cert_senha_enc: cifrar(Buffer.from(senha, "utf8")),
    cert_validade: c.validade.toISOString(), cert_cnpj: c.cnpj, cert_titular: c.titular.split(":")[0],
    cert_enviado_por: email, cert_enviado_em: new Date().toISOString(),
  }).eq("codigoempresa", cod);
  if (error) throw new Error(error.message);
  cacheCertCliente.clear();
  return { titular: c.titular.split(":")[0], cnpj: c.cnpj, validade: c.validade.toISOString() };
}

export async function removerCertConsulta(cod: number, email: string) {
  const { error } = await db().from("fiscal_nfse_consulta_empresas").update({
    cert_pfx_enc: null, cert_senha_enc: null, cert_validade: null, cert_cnpj: null, cert_titular: null,
    cert_enviado_por: email, cert_enviado_em: new Date().toISOString(),
  }).eq("codigoempresa", cod);
  if (error) throw new Error(error.message);
  cacheCertCliente.clear();
}

const cacheCertCliente = new Map<string, { em: string; cert: Cert }>();
/**
 * Qual certificado usar para consultar o CNPJ: o do próprio cliente, se houver e
 * estiver no prazo; vencido ou sem certificado, o da PHD (procuração eletrônica).
 */
async function certParaConsulta(cnpj: string): Promise<{ cert: Cert; origem: "cliente" | "phd"; aviso: string }> {
  const { data } = await db().from("fiscal_nfse_consulta_empresas").select("cert_pfx_enc,cert_senha_enc,cert_validade,cert_enviado_em").eq("cnpj", cnpj).not("cert_pfx_enc", "is", null).limit(1);
  const e = data?.[0] as { cert_pfx_enc: string; cert_senha_enc: string; cert_validade: string | null; cert_enviado_em: string | null } | undefined;
  let aviso = "";
  if (e) {
    if (e.cert_validade && Date.parse(e.cert_validade) > Date.now()) {
      try {
        const marca = e.cert_enviado_em ?? "";
        let c = cacheCertCliente.get(cnpj);
        if (!c || c.em !== marca) { c = { em: marca, cert: abrirPfx(decifrar(e.cert_pfx_enc), decifrar(e.cert_senha_enc).toString("utf8")) }; cacheCertCliente.set(cnpj, c); }
        return { cert: c.cert, origem: "cliente", aviso };
      } catch { aviso = "Não consegui abrir o certificado do cliente; consultei pela procuração da PHD."; }
    } else aviso = "Certificado do cliente vencido; consultei pela procuração da PHD.";
  }
  const { cert } = await carregarEmpresa(EMPRESA_CERT_PHD);
  return { cert, origem: "phd", aviso };
}

export async function cadastrarEmpresaConsulta(e: { codigoempresa: number; nome: string; cnpj: string }, email: string) {
  const cnpj = dig(e.cnpj);
  if (!Number(e.codigoempresa)) throw new NacionalError("Escolha a empresa.");
  if (cnpj.length !== 14) throw new NacionalError("A empresa precisa ter CNPJ (14 números).");
  const { error } = await db().from("fiscal_nfse_consulta_empresas")
    .upsert({ codigoempresa: Number(e.codigoempresa), nome: String(e.nome).trim(), cnpj, criado_por: email }, { onConflict: "codigoempresa" });
  if (error) throw new Error(error.message);
}

export async function removerEmpresaConsulta(cod: number) {
  const { error } = await db().from("fiscal_nfse_consulta_empresas").delete().eq("codigoempresa", cod);
  if (error) throw new Error(error.message);
}

// ------------------------------------------------------------------ ADN
function getJson(url: string, c: Cert): Promise<{ status: number; json: Record<string, unknown> | null; texto: string }> {
  return new Promise((resolve, reject) => {
    const agent = new https.Agent({ key: c.keyPem, cert: c.chainPem, minVersion: "TLSv1.2", keepAlive: false });
    const req = https.request(url, { method: "GET", agent, timeout: 25_000, headers: { Accept: "application/json" } }, (res) => {
      const partes: Buffer[] = [];
      res.on("data", (d) => partes.push(d));
      res.on("end", () => {
        const texto = Buffer.concat(partes).toString("utf8");
        let json: Record<string, unknown> | null = null;
        try { json = JSON.parse(texto); } catch { /* não é JSON */ }
        resolve({ status: res.statusCode ?? 0, json, texto });
      });
    });
    req.on("timeout", () => req.destroy(new Error("tempo esgotado")));
    req.on("error", (e) => reject(new NacionalError(`Sem resposta do Portal Nacional (${e.message}).`)));
    req.end();
  });
}

/** Lê campo ignorando maiúsculas (o ADN já trocou o "case" entre versões). */
const campo = (o: Record<string, unknown>, nome: string) => {
  const k = Object.keys(o).find((x) => x.toLowerCase() === nome.toLowerCase());
  return k ? o[k] : undefined;
};
const tag = (xml: string, t: string) => new RegExp(`<(?:\\w+:)?${t}>([^<]*)</(?:\\w+:)?${t}>`).exec(xml)?.[1]?.trim() ?? "";
const bloco = (xml: string, t: string) => new RegExp(`<(?:\\w+:)?${t}[\\s>][\\s\\S]*?</(?:\\w+:)?${t}>`).exec(xml)?.[0] ?? "";

export interface NotaConsulta {
  nsu: number; chave: string; numero: string; competencia: string; emissao: string;
  prestador_doc: string; prestador_nome: string; tomador_doc: string; tomador_nome: string;
  valor: number; descricao: string; tipo: "emitida" | "recebida"; cancelada: boolean;
  /** Retenções na fonte (R$). total = soma; liquido = valor líquido da nota. */
  retencoes: Retencoes;
  /** XML como veio do ADN: gzip em base64. */
  xml_gz: string;
}

export interface Retencoes { iss: number; pis: number; cofins: number; csll: number; ir: number; inss: number; total: number; liquido: number }

/** Retenções da nota: ISS retido (tpRetISSQN 2/3) e federais (PIS/COFINS separados da CSLL como no Zen). */
function lerRetencoes(xml: string): Retencoes {
  const inf = bloco(xml, "infNFSe") || xml, dps = bloco(inf, "infDPS");
  const valDps = bloco(dps, "valores"), valNfse = bloco(inf.replace(dps, ""), "valores");
  const tribMun = bloco(valDps, "tribMun"), tribFed = bloco(valDps, "tribFed"), pc = bloco(tribFed, "piscofins");
  const iss = ["2", "3"].includes(tag(tribMun, "tpRetISSQN")) ? Number(tag(valNfse, "vISSQN") || 0) : 0;
  const f = retencoesFederais({ tpRetPisCofins: tag(pc, "tpRetPisCofins"), vPis: tag(pc, "vPis"), vCofins: tag(pc, "vCofins"), vRetCSLL: tag(tribFed, "vRetCSLL") });
  const r = { iss, pis: Number(f.pis), cofins: Number(f.cofins), csll: Number(f.csll), ir: Number(tag(tribFed, "vRetIRRF") || 0), inss: Number(tag(tribFed, "vRetCP") || 0) };
  const total = Math.round(Object.values(r).reduce((a, v) => a + (Number.isFinite(v) ? v : 0), 0) * 100) / 100;
  return { ...r, total, liquido: Number(tag(valNfse, "vLiq") || 0) };
}

function lerNota(xml: string, cnpj: string) {
  const emit = bloco(xml, "emit"), toma = bloco(xml, "toma");
  const pDoc = tag(emit, "CNPJ") || tag(emit, "CPF");
  return {
    numero: tag(xml, "nNFSe"), competencia: tag(xml, "dCompet"), emissao: (tag(xml, "dhEmi") || tag(xml, "dhProc")).slice(0, 10),
    prestador_doc: pDoc, prestador_nome: tag(emit, "xNome"),
    tomador_doc: tag(toma, "CNPJ") || tag(toma, "CPF"), tomador_nome: tag(toma, "xNome"),
    valor: Number(tag(bloco(xml, "vServPrest"), "vServ") || tag(xml, "vLiq") || 0),
    retencoes: lerRetencoes(xml),
    descricao: tag(xml, "xDescServ"), tipo: (pDoc === cnpj ? "emitida" : "recebida") as "emitida" | "recebida",
  };
}

/**
 * Lê as notas a partir do NSU informado, até acabar ou até o tempo da função
 * apertar. Quem chama repete com `proximoNsu` enquanto `incompleto` for true.
 * `ate` (AAAA-MM-DD): o ADN entrega em ordem de chegada; quando uma página
 * inteira já é de notas emitidas mais de 45 dias depois do fim do período, para.
 */
export async function capturarNotas(cnpjEntrada: string, nsuInicial = 0, orcamentoMs = 45_000, ate = "") {
  const limite = /^d{4}-d{2}-d{2}$/.test(ate) ? new Date(Date.parse(ate) + 45 * 864e5).toISOString().slice(0, 10) : "";
  let passou = false;
  const cnpj = dig(cnpjEntrada);
  if (cnpj.length !== 14) throw new NacionalError("CNPJ inválido.");
  const { cert, origem, aviso } = await certParaConsulta(cnpj);
  const t0 = Date.now();
  const notas: NotaConsulta[] = [];
  const canceladas: string[] = [];
  let nsu = nsuInicial, incompleto = false;
  for (let pag = 0; ; pag++) {
    if (Date.now() - t0 > orcamentoMs || notas.length > 1500) { incompleto = true; break; }
    const r = await getJson(`${ADN}/contribuintes/DFe/${nsu}?cnpjConsulta=${cnpj}&lote=true`, cert);
    if (r.status === 404 || (r.json && /NENHUM_DOCUMENTO/i.test(String(campo(r.json, "StatusProcessamento") ?? "")))) break;
    if (r.status !== 200 || !r.json) {
      const erros = r.json ? JSON.stringify(campo(r.json, "Erros") ?? r.json).slice(0, 400) : r.texto.slice(0, 300).replace(/\s+/g, " ");
      const dica = r.status === 401 || r.status === 403 || /procura|autoriz|permiss/i.test(erros)
        ? (origem === "cliente" ? " — o certificado do cliente foi recusado; confira se é o e-CNPJ correto." : " — confira se a procuração eletrônica do cliente para a PHD inclui a consulta de NFS-e.") : "";
      throw new NacionalError(`Portal Nacional HTTP ${r.status}: ${erros}${dica}`);
    }
    const lote = (campo(r.json, "LoteDFe") ?? []) as Record<string, unknown>[];
    if (!lote.length) break;
    let maior = nsu, notasPag = 0, dentro = 0;
    for (const d of lote) {
      const n = Number(campo(d, "NSU") ?? 0);
      if (n > maior) maior = n;
      const gz = String(campo(d, "ArquivoXml") ?? "");
      if (!gz) continue;
      let xml = "";
      try { xml = gunzipSync(Buffer.from(gz, "base64")).toString("utf8"); } catch { continue; }
      const tipoDoc = String(campo(d, "TipoDocumento") ?? "").toUpperCase();
      const chave = String(campo(d, "ChaveAcesso") ?? "") || tag(xml, "chNFSe");
      if (tipoDoc === "EVENTO" || /<(?:\w+:)?pedRegEvento/.test(xml)) {
        // 101101 = cancelamento; 105102 = cancelamento por substituição (a nota substituta vem à parte)
        if (/101101|105102/.test(xml)) canceladas.push(tag(xml, "chNFSe") || chave);
        continue;
      }
      if (!/<(?:\w+:)?infNFSe/.test(xml)) continue;
      const nota = { nsu: n, chave: dig(chave), cancelada: false, xml_gz: gz, ...lerNota(xml, cnpj) };
      notasPag++;
      if (!limite || !nota.emissao || nota.emissao <= limite) dentro++;
      notas.push(nota);
    }
    if (limite && notasPag > 0 && dentro === 0) { passou = true; break; }
    // O ADN devolve os documentos DEPOIS do NSU pedido (DFe/50 traz 51…100): a próxima
    // página parte do maior NSU recebido. Com "maior + 1" pulava um documento a cada página.
    if (maior <= nsu) break;
    nsu = maior;
    if (lote.length < 50) break;
  }
  return { notas, canceladas, proximoNsu: nsu, incompleto: incompleto && !passou, origem, aviso };
}

/** PDF de uma nota consultada: DANFSe oficial do ADN; se falhar, gerado do XML. */
export async function pdfDaConsulta(chave: string, xmlGz: string): Promise<{ pdf: Buffer; oficial: boolean; motivo: string }> {
  const { cert } = await carregarEmpresa(EMPRESA_CERT_PHD);
  const of = await baixarDanfseOficial(dig(chave), 1, cert);
  if (of.pdf) return { pdf: of.pdf, oficial: true, motivo: "" };
  await registrarFalhaDanfse(dig(chave), of.motivo);
  const xml = gunzipSync(Buffer.from(xmlGz, "base64")).toString("utf8");
  return { pdf: await gerarDanfse(xml, dig(chave), 1), oficial: false, motivo: of.motivo };
}
