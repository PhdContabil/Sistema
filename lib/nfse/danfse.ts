// DANFSe (PDF) gerado a partir do XML oficial da NFS-e nacional — SERVIDOR.
// Réplica do DANFSe v2.0 conforme a Nota Técnica SE/CGNFS-e nº 008/2026 (Anexo I
// e item 2.4.5 — posições e tamanhos em cm), usada porque a API de DANFSe do ADN
// foi descontinuada. Todos os dados vêm do XML; o que não consta sai "-".
// A4 retrato, jsPDF + QR Code (consulta pública pela chave de acesso).
import { jsPDF } from "jspdf";
import QRCode from "qrcode";
import { LOGO_NFSE, LOGO_NFSE_PROP } from "./logo-nfse";

function bloco(xml: string, nome: string): string {
  return new RegExp(`<(?:[\\w-]+:)?${nome}[\\s>][\\s\\S]*?</(?:[\\w-]+:)?${nome}>`).exec(xml)?.[0] ?? "";
}
function tag(xml: string, nome: string, dentroDe?: string): string {
  const base = dentroDe ? bloco(xml, dentroDe) : xml;
  if (!base) return "";
  const m = new RegExp(`<(?:[\\w-]+:)?${nome}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w-]+:)?${nome}>`).exec(base);
  return m ? m[1].replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&").trim() : "";
}

const num = (v: string, casas = 2) => Number(v).toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });
const brl = (v: string) => (v !== "" && !Number.isNaN(Number(v)) ? "R$ " + num(v) : "-");
const pct = (v: string) => (v !== "" && !Number.isNaN(Number(v)) ? num(v) + "%" : "-");
const dt = (v: string) => (v ? v.slice(0, 10).split("-").reverse().join("/") : "-");
const dth = (v: string) => (v ? dt(v) + (v.length > 10 ? " " + v.slice(11, 19) : "") : "-");
const docf = (v: string) => v.length === 14 ? v.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5") : v.length === 11 ? v.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4") : v || "-";
const cepf = (c: string) => { const v = c && c.length === 7 ? "0" + c : c; return v.length === 8 ? v.replace(/^(\d{2})(\d{3})(\d{3})$/, "$1.$2-$3") : v || "-"; };
const fonef = (v: string) => (v.length >= 10 ? v.replace(/^(\d{2})(\d{4,5})(\d{4})$/, "($1) $2-$3") : v || "-");
const ctn = (v: string) => (v.length === 6 ? `${v.slice(0, 2)}.${v.slice(2, 4)}.${v.slice(4)}` : v || "-");
const nbsf = (v: string) => (v.length === 9 ? `${v.slice(0, 1)}.${v.slice(1, 5)}.${v.slice(5, 7)}.${v.slice(7)}` : v || "-");
const juntar = (...p: string[]) => p.map((x) => x || "-").join(" / ");

/** Sigla da UF pelos 2 primeiros dígitos do código IBGE. */
const UF_IBGE: Record<string, string> = {
  "11": "RO", "12": "AC", "13": "AM", "14": "RR", "15": "PA", "16": "AP", "17": "TO", "21": "MA", "22": "PI", "23": "CE", "24": "RN", "25": "PB",
  "26": "PE", "27": "AL", "28": "SE", "29": "BA", "31": "MG", "32": "ES", "33": "RJ", "35": "SP", "41": "PR", "42": "SC", "43": "RS", "50": "MS",
  "51": "MT", "52": "GO", "53": "DF",
};
const ufDe = (cod: string) => UF_IBGE[cod.slice(0, 2)] ?? "";

const TRIB_ISSQN: Record<string, string> = { "1": "Operação Tributável", "2": "Imunidade", "3": "Exportação de Serviço", "4": "Não Incidência" };
const OP_SN: Record<string, string> = { "1": "Não Optante", "2": "Optante - Microempreendedor Individual (MEI)", "3": "Optante - Microempresa ou Empresa de Pequeno Porte (ME/EPP)" };
const REG_SN: Record<string, string> = {
  "1": "Regime de apuração dos tributos federais e municipal pelo Simples Nacional",
  "2": "Regime de apuração dos tributos federais pelo SN e o ISSQN pela NFS-e conforme respectiva legislação municipal do tributo",
  "3": "Regime de apuração dos tributos federais e municipal pela NFS-e conforme respectivas legislações federal e municipal de cada tributo",
};
const REG_ESP: Record<string, string> = { "0": "Nenhum", "1": "Ato Cooperado (Cooperativa)", "2": "Estimativa", "3": "Microempresa Municipal", "4": "Notário ou Registrador", "5": "Profissional Autônomo", "6": "Sociedade de Profissionais", "9": "Outros" };
const RET_ISS: Record<string, string> = { "1": "Não Retido", "2": "Retido pelo Tomador", "3": "Retido pelo Intermediário" };
const EMITENTE: Record<string, string> = { "1": "Prestador", "2": "Tomador", "3": "Intermediário" };
const SITUACAO: Record<string, string> = { "100": "NFS-e Gerada", "101": "NFS-e de Substituição Gerada", "102": "NFS-e de Decisão Judicial", "103": "NFS-e Avulsa" };
const AMB_GER: Record<string, string> = { "1": "Prefeitura", "2": "Sefin Nacional NFS-e" };
const TP_AMB: Record<string, string> = { "1": "Produção", "2": "Homologação" };
const IMUNIDADE: Record<string, string> = { "0": "Imunidade (tipo não informado)", "1": "Patrimônio, renda ou serviços, uns dos outros", "2": "Templos de qualquer culto", "3": "Partidos políticos, entidades sindicais, educação e assistência social", "4": "Livros, jornais, periódicos e papel", "5": "Fonogramas e videofonogramas musicais" };
const SUSP: Record<string, string> = { "1": "Exigibilidade suspensa por decisão judicial", "2": "Exigibilidade suspensa por processo administrativo" };

/** "São Paulo" pelo código IBGE (API pública do IBGE); sem resposta, "". */
async function municipioIbge(cod: string): Promise<string> {
  if (!/^\d{7}$/.test(cod)) return "";
  try {
    const r = await fetch(`https://servicodados.ibge.gov.br/api/v1/localidades/municipios/${cod}`, { signal: AbortSignal.timeout(5000) });
    const j = (await r.json()) as { nome?: string };
    return j.nome ?? "";
  } catch { return ""; }
}

// ---- Grade oficial (NT 008/2026, item 2.4.5) em mm ----
const X0 = 3, LARG = 204, X1 = X0 + LARG;
const COL = [3, 54.1, 105.1, 156.2];
const CW = 50.9;
const LIN = 6.4;           // altura de linha dos blocos
const LIN_ID = 6.9;        // linhas da identificação / valor total
const Y_CANHOTO = 281;
const CINZA = 242;         // cinza claro (5%)

export async function gerarDanfse(nfseXml: string, chave: string, ambiente: number): Promise<Buffer> {
  const x = nfseXml;
  const inf = bloco(x, "infNFSe") || x;
  const dps = bloco(x, "infDPS") || x;
  const fora = inf.replace(dps, "");
  const emit = bloco(fora, "emit");
  const prest = bloco(dps, "prest");
  const toma = bloco(dps, "toma");
  const interm = bloco(dps, "interm");
  const dest = bloco(bloco(dps, "IBSCBS"), "dest");
  const serv = bloco(dps, "serv");
  const vDps = bloco(dps, "valores");
  const vNf = bloco(fora, "valores");
  const ibscbsNf = bloco(fora, "IBSCBS");
  const tpAmb = tag(dps, "tpAmb") || String(ambiente);

  const cMunEmit = tag(emit, "cMun") || tag(dps, "cLocEmi");
  const ufEmit = tag(emit, "UF") || ufDe(cMunEmit);
  const [munToma, munInterm, munDest, munEmitIbge] = await Promise.all([
    municipioIbge(tag(toma, "cMun")), municipioIbge(tag(interm, "cMun")), municipioIbge(tag(dest, "cMun")),
    tag(fora, "xLocEmi") ? Promise.resolve("") : municipioIbge(cMunEmit),
  ]);
  const munEmit = tag(fora, "xLocEmi") || munEmitIbge;

  const qr = await QRCode.toDataURL(`https://www.nfse.gov.br/ConsultaPublica/?tpc=1&chave=${chave}`, { margin: 0, width: 260, errorCorrectionLevel: "M" });

  const desenhar = (pdf: jsPDF, alturaDesc: number): { yDesc: number; yFim: number } => {
    let y = 3;
    const linhaH = (yy: number) => { pdf.setDrawColor(0); pdf.setLineWidth(0.18); pdf.line(X0, yy, X1, yy); };
    const fit = (t: string, larg: number, tam: number, negrito = false) => {
      pdf.setFont("helvetica", negrito ? "bold" : "normal"); pdf.setFontSize(tam);
      let s = (t || "-").replace(/\s+/g, " ").trim() || "-";
      if (pdf.getTextWidth(s) <= larg) return s;
      while (s.length > 1 && pdf.getTextWidth(s + "...") > larg) s = s.slice(0, -1);
      return s.trimEnd() + "...";
    };
    const rotulo = (t: string, xx: number, yy: number, larg: number, tam = 6) => { pdf.setTextColor(0); pdf.text(fit(t, larg, tam, true), xx, yy); };
    const valor = (t: string, xx: number, yy: number, larg: number) => { pdf.setTextColor(0); pdf.text(fit(t, larg, 7), xx, yy); };
    const sombra = (xx: number, yy: number, w: number, h: number) => { pdf.setFillColor(CINZA, CINZA, CINZA); pdf.rect(xx, yy, w, h, "F"); };
    /** Campo: rótulo (6 pt negrito) e conteúdo (7 pt) dentro de [col, col+n). */
    const campo = (col: number, r: string, v: string, n = 1, alt = LIN, tamRot = 6) => {
      const xx = COL[col] + 1.5, larg = CW * n - 2.5;
      rotulo(r, xx, y + 2.5, larg, tamRot);
      valor(v, xx, y + (alt > 6.6 ? 5.6 : 5.3), larg);
    };
    const titulo = (t: string, alt = LIN) => { sombra(X0, y, CW, alt); pdf.setTextColor(0); pdf.text(fit(t, CW - 2.5, 7, true), COL[0] + 1.5, y + 3.4); };
    const naoIdentificado = (t: string) => { pdf.setFont("helvetica", "bold"); pdf.setFontSize(7); pdf.text(t, X0 + LARG / 2, y + 4, { align: "center" }); y += LIN; linhaH(y); };

    // ---- Cabeçalho (1,16 cm, sombreado) ----
    sombra(X0, y, LARG, 11.6);
    const lw = 40, lh = 40 / LOGO_NFSE_PROP;
    pdf.addImage(LOGO_NFSE, "JPEG", 4.9, y + 1.4 + (8.5 - lh) / 2, lw, lh);
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(9); pdf.setTextColor(0);
    const cx = 54.1 + 101.9 / 2;
    pdf.text("DANFSe v2.0", cx, y + 4.2, { align: "center" });
    pdf.text("Documento Auxiliar da NFS-e", cx, y + 7.8, { align: "center" });
    if (tpAmb !== "1") { pdf.setTextColor(220, 0, 0); pdf.text("NFS-e SEM VALIDADE JURÍDICA", cx, y + 11.1, { align: "center" }); pdf.setTextColor(0); }
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(8);
    const mun = pdf.splitTextToSize(`Município: ${munEmit || "-"}${ufEmit ? " - " + ufEmit : ""}`, 49.5) as string[];
    pdf.text(mun.slice(0, 2), 157.7, y + 3.2);
    pdf.setFontSize(6);
    pdf.text(`Ambiente Gerador: ${AMB_GER[tag(fora, "ambGer")] ?? "-"}`, 157.7, y + 8.2);
    pdf.text(`Tipo de Ambiente: ${TP_AMB[tpAmb] ?? "-"}`, 157.7, y + 10.6);
    y += 11.6; linhaH(y);

    // ---- Dados da NFS-e ----
    const topo = y;
    pdf.addImage(qr, "PNG", 174.8, topo + 1.9, 15.2, 15.2);
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(6);
    pdf.text(["A autenticidade desta NFS-e pode ser verificada", "pela leitura deste código QR ou pela consulta da", "chave de acesso no portal nacional da NFS-e"], 158, topo + 20.6);
    rotulo("CHAVE DE ACESSO DA NFS-E", COL[0] + 1.5, y + 2.6, 150, 7);
    valor(chave, COL[0] + 1.5, y + 6, 150);
    y += 7.7;
    const idl = (itens: [string, string][], sombraPrimeiro = false) => {
      if (sombraPrimeiro) sombra(X0, y, CW, LIN_ID);
      itens.forEach(([r, v], i) => campo(i, r, v, 1, LIN_ID, 7));
      y += LIN_ID;
    };
    idl([["NÚMERO DA NFS-E", tag(fora, "nNFSe")], ["COMPETÊNCIA DA NFS-E", dt(tag(dps, "dCompet"))], ["DATA E HORA DA EMISSÃO DA NFS-E", dth(tag(fora, "dhProc"))]]);
    idl([["NÚMERO DA DPS", tag(dps, "nDPS")], ["SÉRIE DA DPS", tag(dps, "serie")], ["DATA E HORA DA EMISSÃO DA DPS", dth(tag(dps, "dhEmi"))]]);
    const fin = tag(fora, "finNFSe") || tag(dps, "finNFSe");
    idl([["EMITENTE DA NFS-E", EMITENTE[tag(dps, "tpEmit")] ?? "-"], ["SITUAÇÃO DA NFS-E", SITUACAO[tag(fora, "cStat")] ?? (tag(fora, "cStat") || "-")], ["FINALIDADE", fin === "0" ? "NFS-e regular" : fin || "-"]], true);
    y = Math.max(y, topo + 28.6); linhaH(y);

    // ---- Pessoas (prestador, tomador, destinatário, intermediário) ----
    const endereco = (b: string) => [tag(b, "xLgr"), tag(b, "nro"), tag(b, "xCpl"), tag(b, "xBairro")].filter(Boolean).join(", ") || "-";
    const pessoa = (secao: string, b: string, municipio: string, opts: { im?: boolean; uf?: string; ibge?: string } = {}) => {
      titulo(secao);
      campo(1, "CNPJ / CPF / NIF", docf(tag(b, "CNPJ") || tag(b, "CPF") || tag(b, "NIF")));
      if (opts.im !== false) campo(2, "Indicador Municipal (Inscrição)", tag(b, "IM"));
      campo(3, "Telefone", fonef(tag(b, "fone")));
      y += LIN;
      const cMun = opts.ibge ?? tag(b, "cMun");
      const uf = opts.uf ?? ufDe(cMun);
      const exterior = bloco(b, "endExt");
      campo(0, "Nome / Nome Empresarial", tag(b, "xNome"), 2);
      campo(2, "Município / Sigla UF", exterior ? `${tag(exterior, "xCidade") || "-"} / ${tag(exterior, "cPais") || "-"}` : `${municipio || "-"} / ${uf || "-"}`);
      campo(3, "Código IBGE / CEP", exterior ? `- / ${tag(exterior, "cEndPost") || "-"}` : `${cMun || "-"} / ${cepf(tag(b, "CEP"))}`);
      y += LIN;
      campo(0, "Endereço", endereco(b), 2);
      campo(2, "E-mail", tag(b, "email"), 2);
      y += LIN;
    };
    // Prestador: dados cadastrais do emitente (NFS-e) e regime da DPS.
    pessoa("PRESTADOR / FORNECEDOR", emit + prest, munEmit, { uf: ufEmit, ibge: cMunEmit });
    campo(0, "Simples Nacional na Data de Competência", OP_SN[tag(prest, "opSimpNac")] ?? "-");
    campo(1, "Regime de Apuração Tributária pelo SN", REG_SN[tag(prest, "regApTribSN")] ?? "-", 3);
    y += LIN; linhaH(y);

    if (toma) { pessoa("TOMADOR / ADQUIRENTE", toma, munToma); linhaH(y); }
    else naoIdentificado("TOMADOR / ADQUIRENTE DA OPERAÇÃO NÃO IDENTIFICADO NA NFS-e");
    if (dest) { pessoa("DESTINATÁRIO DA OPERAÇÃO", dest, munDest, { im: false }); linhaH(y); }
    else naoIdentificado(toma ? "O DESTINATÁRIO É O PRÓPRIO TOMADOR/ADQUIRENTE DA OPERAÇÃO" : "DESTINATÁRIO DA OPERAÇÃO NÃO IDENTIFICADO NA NFS-e");
    if (interm) { pessoa("INTERMEDIÁRIO DA OPERAÇÃO", interm, munInterm); linhaH(y); }
    else naoIdentificado("INTERMEDIÁRIO DA OPERAÇÃO NÃO IDENTIFICADO NA NFS-e");

    // ---- Serviço prestado ----
    const cLocPrest = tag(serv, "cLocPrestacao");
    const locPrest = tag(fora, "xLocPrestacao");
    titulo("SERVIÇO PRESTADO");
    campo(1, "Código de Tributação Nacional / Municipal", `${ctn(tag(serv, "cTribNac"))} / ${tag(serv, "cTribMun") || "-"}`);
    campo(2, "Código da NBS", nbsf(tag(serv, "cNBS")));
    campo(3, "Local da Prestação / Sigla UF / País", juntar(locPrest, cLocPrest ? ufDe(cLocPrest) : "", tag(serv, "cPaisPrestacao")));
    y += LIN;
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(7);
    valor(tag(fora, "xTribMun") || tag(fora, "xTribNac"), COL[0] + 1.5, y + 2.6, LARG - 3);
    y += 3.6;
    const yDesc = y;
    rotulo("Descrição do Serviço", COL[0] + 1.5, y + 2.4, 60);
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(7);
    const desc = pdf.splitTextToSize(tag(serv, "xDescServ") || "-", LARG - 3) as string[];
    const cabem = Math.max(1, Math.floor((alturaDesc - 3.6) / 3));
    const linhasDesc = desc.length > cabem ? [...desc.slice(0, cabem - 1), fit(desc[cabem - 1] + " " + desc.slice(cabem).join(" "), LARG - 3, 7)] : desc;
    pdf.text(linhasDesc, COL[0] + 1.5, y + 5.4, { lineHeightFactor: 1.2 });
    y += alturaDesc; linhaH(y);

    // ---- Tributação municipal ----
    const tribMun = bloco(vDps, "tribMun");
    const tribISS = tag(tribMun, "tribISSQN");
    if (!tribMun) naoIdentificado("TRIBUTAÇÃO MUNICIPAL (ISSQN) - OPERAÇÃO NÃO SUJEITA AO ISSQN");
    else {
      const cInc = tag(fora, "cLocIncid");
      titulo("TRIBUTAÇÃO MUNICIPAL (ISSQN)");
      campo(1, "Tipo de Tributação do ISSQN", TRIB_ISSQN[tribISS] ?? "-");
      campo(2, "Município / Sigla UF / País de Incidência do ISSQN", juntar(tag(fora, "xLocIncid"), cInc ? ufDe(cInc) : "", tag(tribMun, "cPaisResult")), 2);
      y += LIN;
      const regEsp = tag(prest, "regEspTrib");
      const linha2 = [REG_ESP[regEsp] ?? "", IMUNIDADE[tag(tribMun, "tpImunidade")] ?? "", SUSP[tag(tribMun, "tpSusp")] ?? "", tag(tribMun, "nProcesso")];
      if (linha2.some(Boolean)) {
        campo(0, "Regime Especial de Tributação do ISSQN", linha2[0]); campo(1, "Tipo de Imunidade do ISSQN", linha2[1]);
        campo(2, "Suspensão da Exigibilidade do ISSQN", linha2[2]); campo(3, "Número Processo Suspensão", linha2[3]);
        y += LIN;
      }
      const bm = bloco(tribMun, "BM");
      const vDed = tag(bloco(vDps, "vDedRed"), "vDR") || tag(bloco(vDps, "vDedRed"), "pDR");
      const linha3 = [tag(bm, "nBM"), tag(fora, "vCalcBM") || tag(bm, "vRedBCBM") || tag(bm, "pRedBCBM"), vDed, tag(vDps, "vDescIncond")];
      if (linha3.some(Boolean)) {
        campo(0, "Benefício Municipal", linha3[0]); campo(1, "Cálculo do BM", linha3[1] ? brl(linha3[1]) : "-");
        campo(2, "Total Deduções/Reduções", linha3[2] ? brl(linha3[2]) : "-"); campo(3, "Desconto Incondicionado", linha3[3] ? brl(linha3[3]) : "-");
        y += LIN;
      }
      campo(0, "BC ISSQN", brl(tag(vNf, "vBC"))); campo(1, "Alíquota Aplicada", pct(tag(vNf, "pAliqAplic")));
      campo(2, "Retenção do ISSQN", RET_ISS[tag(tribMun, "tpRetISSQN")] ?? "-"); campo(3, "ISSQN Apurado", brl(tag(vNf, "vISSQN")));
      y += LIN; linhaH(y);
    }

    // ---- Tributação federal ----
    const tribFed = bloco(vDps, "tribFed");
    const pisCof = bloco(tribFed, "piscofins");
    titulo("TRIBUTAÇÃO FEDERAL (EXCETO CBS)");
    campo(1, "IRRF", brl(tag(tribFed, "vRetIRRF"))); campo(2, "Contribuição Previdenciária - Retida", brl(tag(tribFed, "vRetCP")));
    campo(3, "Contribuições Sociais - Retidas", brl(tag(tribFed, "vRetCSLL")));
    y += LIN;
    const tpRetPC = tag(pisCof, "tpRetPisCofins");
    campo(0, "PIS - Débito Apuração Própria", brl(tag(pisCof, "vPis"))); campo(1, "COFINS - Débito Apuração Própria", brl(tag(pisCof, "vCofins")));
    campo(2, "Descrição Contrib. Sociais - Retidas", tpRetPC ? ({ "1": "PIS/COFINS/CSLL Retidos", "2": "PIS/COFINS/CSLL Não Retidos" } as Record<string, string>)[tpRetPC] ?? tpRetPC : "-", 2);
    y += LIN; linhaH(y);

    // ---- IBS / CBS ----
    const gIbs = bloco(dps, "IBSCBS");
    const tot = bloco(ibscbsNf, "totCIBS");
    const cInc2 = tag(ibscbsNf, "cLocalidadeIncid");
    titulo("TRIBUTAÇÃO IBS / CBS");
    campo(1, "CST / cClassTrib", juntar(tag(gIbs, "CST"), tag(gIbs, "cClassTrib")));
    campo(2, "Indicador de Operação / Código IBGE Incidência / Município Incidência / Sigla UF", juntar(tag(gIbs, "cIndOp"), cInc2, tag(ibscbsNf, "xLocalidadeIncid"), cInc2 ? ufDe(cInc2) : ""), 2);
    y += LIN;
    campo(0, "Exclusões e Reduções da Base de Cálculo", brl(tag(ibscbsNf, "vCalcReeRepRes") || ""));
    campo(1, "Base de Cálculo Após Exclusões e Reduções", brl(tag(ibscbsNf, "vBC")));
    campo(2, "Red. Alíquota IBS / Red. Alíquota CBS", juntar(tag(ibscbsNf, "pRedAliqUF"), tag(ibscbsNf, "pRedAliqMun"), tag(ibscbsNf, "pRedAliqCBS")));
    campo(3, "Alíquota - IBS UF / IBS Mun", juntar(tag(ibscbsNf, "pIBSUF"), tag(ibscbsNf, "pIBSMun")));
    y += LIN;
    campo(0, "Alíq. Efetiva Municipal - IBS", pct(tag(ibscbsNf, "pAliqEfetMun"))); campo(1, "Valor Apurado Municipal - IBS", brl(tag(tot, "vIBSMun")));
    campo(2, "Alíq. Efetiva Estadual - IBS", pct(tag(ibscbsNf, "pAliqEfetUF"))); campo(3, "Valor Apurado Estadual - IBS", brl(tag(tot, "vIBSUF")));
    y += LIN;
    campo(0, "Valor Total Apurado - IBS", brl(tag(tot, "vIBSTot"))); campo(1, "Alíquota - CBS", pct(tag(ibscbsNf, "pCBS")));
    campo(2, "Alíquota Efetiva - CBS", pct(tag(ibscbsNf, "pAliqEfetCBS"))); campo(3, "Valor Total Apurado - CBS", brl(tag(tot, "vCBS")));
    y += LIN; linhaH(y);

    // ---- Valor total ----
    titulo("VALOR TOTAL DA NFS-E", LIN_ID);
    campo(1, "VALOR DA OPERAÇÃO / SERVIÇO", brl(tag(vDps, "vServ")), 1, LIN_ID, 7);
    campo(2, "Desconto Incondicionado", brl(tag(vDps, "vDescIncond")), 1, LIN_ID);
    campo(3, "Desconto Condicionado", brl(tag(vDps, "vDescCond")), 1, LIN_ID);
    y += LIN_ID;
    sombra(COL[3], y, X1 - COL[3], LIN_ID);
    campo(0, "Total das Retenções (ISSQN / Federais)", brl(tag(vNf, "vTotalRet")), 1, LIN_ID);
    campo(1, "VALOR LÍQUIDO DA NFS-E", brl(tag(vNf, "vLiq")), 1, LIN_ID, 7);
    campo(2, "Total do IBS/CBS", brl(tag(tot, "vTotCIBS") || tag(ibscbsNf, "vTotCIBS")), 1, LIN_ID);
    campo(3, "VALOR LÍQUIDO DA NFS-E + IBS/CBS", brl(tag(fora, "vTotNF")), 1, LIN_ID, 7);
    y += LIN_ID; linhaH(y);

    // ---- Informações complementares ----
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(7); pdf.text("INFORMAÇÕES COMPLEMENTARES", COL[0] + 1.5, y + 3);
    const infos: string[] = [];
    const subst = tag(dps, "chSubstda"); if (subst) infos.push(`NFS-e Subst.: ${subst}`);
    const obra = bloco(serv, "obra"); if (obra) infos.push([tag(obra, "cObra") && `Cod. Obra: ${tag(obra, "cObra")}`, tag(obra, "inscImobFisc") && `Insc. Imob.: ${tag(obra, "inscImobFisc")}`].filter(Boolean).join(" "));
    const evt = bloco(serv, "atvEvento"); if (evt && tag(evt, "idAtvEvt")) infos.push(`Cod. Evt.: ${tag(evt, "idAtvEvt")}`);
    const ic = tag(bloco(serv, "infoCompl"), "xInfComp"); if (ic) infos.push(ic);
    const xOut = tag(fora, "xOutInf"); if (xOut) infos.push(xOut);
    const tt = bloco(vDps, "totTrib");
    const vt = bloco(tt, "vTotTrib"), pt = bloco(tt, "pTotTrib");
    const pSN = tag(tt, "pTotTribSN");
    const tribAprox = vt ? `Federais: ${brl(tag(vt, "vTotTribFed"))}; Estaduais: ${brl(tag(vt, "vTotTribEst"))}; Municipais: ${brl(tag(vt, "vTotTribMun"))};`
      : pt ? `Federais: ${pct(tag(pt, "pTotTribFed"))}; Estaduais: ${pct(tag(pt, "pTotTribEst"))}; Municipais: ${pct(tag(pt, "pTotTribMun"))};`
      : pSN ? `Simples Nacional: ${pct(pSN)};`
      : tag(tt, "indTotTrib") === "0" ? "Não informados;" : "-";
    infos.push(`Totais Aproximados dos Tributos cfe. Lei nº 12.741/2012: ${tribAprox}`);
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(7);
    const li = infos.flatMap((t) => pdf.splitTextToSize(t, LARG - 3) as string[]);
    const cabemInf = Math.max(1, Math.floor((Y_CANHOTO - 1 - (y + 6.2)) / 3) + 1);
    pdf.text(li.slice(0, cabemInf), COL[0] + 1.5, y + 6.2, { lineHeightFactor: 1.2 });
    const yFim = y + 6.2 + li.length * 3;

    // ---- Canhoto (bloco opcional, mantido como no modelo) ----
    pdf.setDrawColor(0); pdf.setLineWidth(0.18);
    pdf.rect(X0 + 0.5, Y_CANHOTO, LARG - 1, 6.7);
    pdf.line(COL[1], Y_CANHOTO, COL[1], Y_CANHOTO + 6.7); pdf.line(COL[2], Y_CANHOTO, COL[2], Y_CANHOTO + 6.7);
    rotulo("DATA CIENTIFICAÇÃO:", COL[0] + 1.5, Y_CANHOTO + 2.6, CW - 3, 6);
    rotulo("IDENTIFICAÇÃO E ASSINATURA", COL[1] + 1.5, Y_CANHOTO + 2.6, CW - 3, 6);
    rotulo("Nº NFS-E / CHAVE NFS-E", COL[2] + 1.5, Y_CANHOTO + 2.6, CW * 2 - 3, 6);
    valor(`${tag(fora, "nNFSe") || "-"} / ${chave}`, COL[2] + 1.5, Y_CANHOTO + 5.6, CW * 2 - 3);

    // Borda da página (1 pt)
    pdf.setLineWidth(0.35); pdf.rect(X0, 3, LARG, 287);

    if (tpAmb !== "1") {
      pdf.setTextColor(215, 215, 215); pdf.setFont("helvetica", "normal"); pdf.setFontSize(54);
      pdf.text("SEM VALOR FISCAL", 105, 170, { align: "center", angle: 35 });
      pdf.setTextColor(0);
    }
    return { yDesc, yFim };
  };

  // 1ª passada (só para medir): a descrição do serviço ocupa o espaço que sobrar,
  // como prevê a NT (blocos suprimidos aumentam a "Descrição do Serviço").
  const medir = new jsPDF({ unit: "mm", format: "a4" });
  const DESC_MIN = 12;
  const m = desenhar(medir, DESC_MIN);
  medir.setFont("helvetica", "normal"); medir.setFontSize(7);
  const precisa = 3.6 + (medir.splitTextToSize(tag(serv, "xDescServ") || "-", LARG - 3) as string[]).length * 3 + 1.5;
  const folga = Y_CANHOTO - 2 - m.yFim;                       // espaço livre no fim da página
  const livre = Math.max(0, folga);
  const alturaDesc = DESC_MIN + Math.min(livre, Math.max(precisa - DESC_MIN, livre / 2));

  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  pdf.setProperties({ title: `DANFSe ${chave}`, subject: "Documento Auxiliar da NFS-e (DANFSe v2.0)" });
  desenhar(pdf, alturaDesc);
  return Buffer.from(pdf.output("arraybuffer"));
}
