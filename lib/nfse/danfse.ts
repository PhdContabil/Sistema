// DANFSe (PDF) gerado a partir do XML da NFS-e nacional — SERVIDOR.
// Usado quando o serviço oficial de DANFSe do ADN está fora do ar. Reproduz o
// leiaute do DANFSe v2.0 do Portal Nacional (mesmos blocos, rótulos, ordem e
// canhoto), em A4 retrato, com jsPDF + QR Code a partir do próprio XML.
import { jsPDF } from "jspdf";
import QRCode from "qrcode";
import { LOGO_NFSE, LOGO_NFSE_PROP } from "./logo-nfse";

function bloco(xml: string, nome: string): string {
  return new RegExp(`<(?:[\\w-]+:)?${nome}[\\s>][\\s\\S]*?</(?:[\\w-]+:)?${nome}>`).exec(xml)?.[0] ?? "";
}
function tag(xml: string, nome: string, dentroDe?: string): string {
  const base = dentroDe ? bloco(xml, dentroDe) : xml;
  const m = new RegExp(`<(?:[\\w-]+:)?${nome}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w-]+:)?${nome}>`).exec(base);
  return m ? m[1].replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&").trim() : "";
}

const brl = (v: string | number) => (v !== "" && v != null && !Number.isNaN(Number(v)) ? "R$ " + Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "-");
const brlOu = (v: string) => (v && Number(v) ? brl(v) : "-");
const dt = (v: string) => (v ? v.slice(0, 10).split("-").reverse().join("/") : "-");
const dth = (v: string) => (v ? dt(v) + (v.length > 10 ? " " + v.slice(11, 19) : "") : "-");
const docf = (v: string) => v.length === 14 ? v.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5") : v.length === 11 ? v.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4") : v || "-";
const cepf = (c: string) => { const v = c && c.length === 7 ? "0" + c : c; return v.length === 8 ? v.replace(/^(\d{2})(\d{3})(\d{3})$/, "$1.$2-$3") : v || "-"; };
const ibgef = (v: string) => (v.length === 7 ? `${v.slice(0, 2)}.${v.slice(2)}` : v || "-");
const fonef = (v: string) => (v.length >= 10 ? v.replace(/^(\d{2})(\d{4,5})(\d{4})$/, "($1) $2-$3") : v || "-");
const ctn = (v: string) => (v.length === 6 ? `${v.slice(0, 2)}.${v.slice(2, 4)}.${v.slice(4)}` : v || "-");
const nbsf = (v: string) => (v.length === 9 ? `${v.slice(0, 1)}.${v.slice(1, 5)}.${v.slice(5, 7)}.${v.slice(7)}` : v || "-");

const TRIB_ISSQN: Record<string, string> = { "1": "Operação Tributável", "2": "Imunidade", "3": "Exportação de Serviço", "4": "Não Incidência" };
const OP_SN: Record<string, string> = { "1": "Não Optante", "2": "Optante - Microempreendedor Individual (MEI)", "3": "Optante - Microempresa ou Empresa de Pequeno Porte (ME/EPP)" };
const REG_SN: Record<string, string> = {
  "1": "Regime de apuração dos tributos federais e municipal pelo Simples Nacional",
  "2": "Regime de apuração dos tributos federais pelo SN e o ISSQN pela NFS-e conforme respectiva legislação municipal do tributo",
  "3": "Regime de apuração dos tributos federais e municipal pela NFS-e conforme respectivas legislações federal e municipal de cada tributo",
};
const RET_ISS: Record<string, string> = { "1": "Não Retido", "2": "Retido pelo Tomador", "3": "Retido pelo Intermediário" };
const EMITENTE: Record<string, string> = { "1": "Prestador", "2": "Tomador", "3": "Intermediário" };

/** "São Paulo / SP" pelo código IBGE (API pública do IBGE); sem resposta, devolve "". */
async function municipioIbge(cod: string): Promise<string> {
  if (!/^\d{7}$/.test(cod)) return "";
  try {
    const r = await fetch(`https://servicodados.ibge.gov.br/api/v1/localidades/municipios/${cod}`, { signal: AbortSignal.timeout(5000) });
    const j = (await r.json()) as { nome?: string; microrregiao?: { mesorregiao?: { UF?: { sigla?: string } } } };
    const uf = j.microrregiao?.mesorregiao?.UF?.sigla;
    return j.nome ? `${j.nome}${uf ? " / " + uf : ""}` : "";
  } catch { return ""; }
}

export async function gerarDanfse(nfseXml: string, chave: string, ambiente: number): Promise<Buffer> {
  const x = nfseXml;
  const inf = bloco(x, "infNFSe") || x;
  const dps = bloco(x, "infDPS") || x;
  const fora = inf.replace(dps, "");
  const emit = bloco(fora, "emit");
  const toma = bloco(dps, "toma");
  const serv = bloco(dps, "serv");
  const vDps = bloco(dps, "valores");
  const vNf = bloco(fora, "valores");
  const munEmi = tag(fora, "xLocEmi");
  const ufEmi = tag(emit, "UF");
  const munToma = await municipioIbge(tag(toma, "cMun"));

  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  const L = 5, W = 200, R = L + W, cw = W / 4;
  const CINZA: [number, number, number] = [235, 235, 235];
  let y = 5;

  const hr = (yy = y) => { pdf.setDrawColor(0); pdf.setLineWidth(0.25); pdf.line(L, yy, R, yy); };
  const rot = (t: string | string[], xx: number, yy: number) => { pdf.setFont("helvetica", "bold"); pdf.setFontSize(6.2); pdf.setTextColor(0); pdf.text(t, xx, yy); };
  const val = (t: string | string[], xx: number, yy: number) => { pdf.setFont("helvetica", "normal"); pdf.setFontSize(7.6); pdf.text(t, xx, yy); };
  /**
   * Linha da grade (4 colunas). Item: [rótulo, valor, colunas, coluna inicial?]. O título da seção
   * ocupa a coluna 0. Rótulo, valor e título quebram linha dentro da própria coluna (nada se sobrepõe)
   * e a altura da linha acompanha o maior conteúdo.
   */
  const linha = (itens: [string, string, number?, number?][], opts: { secao?: string; destaque?: number } = {}) => {
    let col = opts.secao ? 1 : 0;
    const partes = itens.map(([r, v, n = 1, c]) => {
      const c0 = c ?? col; col = c0 + n;
      const larg = cw * n - 3;
      pdf.setFont("helvetica", "bold"); pdf.setFontSize(6.2);
      const rl = pdf.splitTextToSize(r, larg) as string[];
      pdf.setFont("helvetica", "normal"); pdf.setFontSize(7.6);
      const vl = pdf.splitTextToSize(v || "-", larg) as string[];
      return { c0, rl, vl };
    });
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(7.4);
    const tl = opts.secao ? (pdf.splitTextToSize(opts.secao, cw - 3) as string[]) : [];
    const altItem = (p: { rl: string[]; vl: string[] }) => 1.2 + p.rl.length * 2.5 + p.vl.length * 3.1 + 0.8;
    const alt = Math.max(7.2, 2 + tl.length * 3.2, ...partes.map(altItem));
    if (opts.secao) {
      pdf.setFillColor(...CINZA); pdf.rect(L, y, cw, 2 + tl.length * 3.2 + 0.6, "F");
      pdf.setFont("helvetica", "bold"); pdf.setFontSize(7.4); pdf.setTextColor(0); pdf.text(tl, L + 1.5, y + 3.4);
    }
    if (opts.destaque != null) { pdf.setFillColor(...CINZA); pdf.rect(L + cw * opts.destaque, y, cw, alt, "F"); }
    for (const p of partes) {
      const xx = L + 1.5 + p.c0 * cw;
      rot(p.rl, xx, y + 2.6);
      val(p.vl, xx, y + 2.6 + p.rl.length * 2.5 + 0.5);
    }
    y += alt;
  };
  const centro = (t: string) => { pdf.setFont("helvetica", "normal"); pdf.setFontSize(7.6); pdf.text(t, L + W / 2, y + 3, { align: "center" }); y += 3.8; hr(); };

  // ---- Cabeçalho ----
  pdf.addImage(LOGO_NFSE, "JPEG", L + 2, y + 1.5, 40, 40 / LOGO_NFSE_PROP);
  pdf.setFont("helvetica", "bold"); pdf.setFontSize(10); pdf.setTextColor(0);
  pdf.text("DANFSe v2.0", L + W / 2 - 8, y + 5, { align: "center" });
  pdf.text("Documento Auxiliar da NFS-e", L + W / 2 - 8, y + 9.5, { align: "center" });
  pdf.setFillColor(...CINZA); pdf.rect(R - 52, y, 52, 13, "F");
  pdf.setFont("helvetica", "normal"); pdf.setFontSize(8.5);
  pdf.text((pdf.splitTextToSize(`Município: ${munEmi || "-"}${ufEmi ? " - " + ufEmi : ""}`, 49) as string[])[0], R - 50.5, y + 4);
  pdf.setFontSize(6.5);
  pdf.text(`Ambiente Gerador: ${tag(fora, "ambGer") || "-"}`, R - 50.5, y + 7.5);
  pdf.text(`Tipo de Ambiente: ${tag(dps, "tpAmb") || ambiente}`, R - 50.5, y + 10.5);
  if (ambiente !== 1) { pdf.setTextColor(200, 0, 0); pdf.setFont("helvetica", "bold"); pdf.text("PRODUÇÃO RESTRITA - SEM VALOR JURÍDICO", L + W / 2 - 8, y + 12.5, { align: "center" }); pdf.setTextColor(0); }
  y += 13; hr();

  // ---- Identificação + QR ----
  const topo = y;
  const qr = await QRCode.toDataURL(`https://www.nfse.gov.br/ConsultaPublica/?tpc=1&chave=${chave}`, { margin: 0, width: 220 });
  pdf.addImage(qr, "PNG", R - 33, topo + 1.5, 15, 15);
  pdf.setFont("helvetica", "normal"); pdf.setFontSize(6.3);
  pdf.text(pdf.splitTextToSize("A autenticidade desta NFS-e pode ser verificada pela leitura deste código QR ou pela consulta da chave de acesso no portal nacional da NFS-e", cw - 2), R - cw + 0.5, topo + 19);
  rot("CHAVE DE ACESSO DA NFS-e", L + 1.5, y + 2.6); val(chave, L + 1.5, y + 5.6); y += 6.6;
  const idl = (a: [string, string][]) => { a.forEach(([r, v], i) => { rot(r, L + 1.5 + i * cw, y + 2.6); val(pdf.splitTextToSize(v || "-", cw - 3) as string[], L + 1.5 + i * cw, y + 5.6); }); y += 6.6; };
  pdf.setFontSize(7);
  idl([["NÚMERO DA NFS-e", tag(fora, "nNFSe")], ["COMPETÊNCIA DA NFS-e", dt(tag(dps, "dCompet"))], ["DATA E HORA DA EMISSÃO DA NFS-e", dth(tag(fora, "dhProc"))]]);
  idl([["NÚMERO DA DPS", tag(dps, "nDPS")], ["SÉRIE DA DPS", tag(dps, "serie")], ["DATA E HORA DA EMISSÃO DA DPS", dth(tag(dps, "dhEmi"))]]);
  idl([["EMITENTE DA NFS-e", EMITENTE[tag(dps, "tpEmit")] ?? "Prestador"], ["SITUAÇÃO DA NFS-e", "NFS-e Gerada"], ["FINALIDADE", "-"]]);
  y = Math.max(y, topo + 28); hr();

  // ---- Prestador ----
  const endEmit = [tag(emit, "xLgr"), tag(emit, "nro"), tag(emit, "xCpl"), tag(emit, "xBairro")].filter(Boolean).join(", ");
  linha([["CNPJ / CPF / NIF", docf(tag(emit, "CNPJ") || tag(emit, "CPF"))], ["Indicador Municipal (Inscrição)", tag(emit, "IM") || "-"], ["Telefone", fonef(tag(emit, "fone"))]], { secao: "PRESTADOR / FORNECEDOR" });
  linha([["Nome / Nome Empresarial", tag(emit, "xNome"), 2], ["Município / Sigla UF", munEmi ? `${munEmi} / ${ufEmi}` : "-"], ["Código IBGE / CEP", `${ibgef(tag(fora, "cLocEmi") || tag(emit, "cMun"))} / ${cepf(tag(emit, "CEP"))}`]]);
  linha([["Endereço", endEmit || "-", 2], ["E-mail", tag(emit, "email") || "-", 2]]);
  linha([["Simples Nacional na Data de Competência", OP_SN[tag(dps, "opSimpNac")] ?? "-"], ["Regime de Apuração Tributária pelo SN", REG_SN[tag(dps, "regApTribSN")] ?? "-", 3]]);
  hr();

  // ---- Tomador ----
  if (toma) {
    const endToma = [tag(toma, "xLgr"), tag(toma, "nro"), tag(toma, "xCpl"), tag(toma, "xBairro")].filter(Boolean).join(", ");
    linha([["CNPJ / CPF / NIF", docf(tag(toma, "CNPJ") || tag(toma, "CPF") || tag(toma, "NIF"))], ["Indicador Municipal (Inscrição)", tag(toma, "IM") || "-"], ["Telefone", fonef(tag(toma, "fone"))]], { secao: "TOMADOR / ADQUIRENTE" });
    linha([["Nome / Nome Empresarial", tag(toma, "xNome"), 2], ["Município / Sigla UF", munToma || "-"], ["Código IBGE / CEP", `${ibgef(tag(toma, "cMun"))} / ${cepf(tag(toma, "CEP"))}`]]);
    linha([["Endereço", endToma || "-", 2], ["E-mail", tag(toma, "email") || "-", 2]]);
    hr();
  } else centro("TOMADOR / ADQUIRENTE NÃO IDENTIFICADO NA NFS-e");
  centro("DESTINATÁRIO DA OPERAÇÃO NÃO IDENTIFICADO NA NFS-e");
  const interm = bloco(dps, "interm");
  if (interm) { linha([["CNPJ / CPF / NIF", docf(tag(interm, "CNPJ") || tag(interm, "CPF"))], ["Nome / Nome Empresarial", tag(interm, "xNome"), 2]], { secao: "INTERMEDIÁRIO" }); hr(); }
  else centro("INTERMEDIÁRIO DA OPERAÇÃO NÃO IDENTIFICADO NA NFS-e");

  // ---- Serviço ----
  const locPrest = tag(fora, "xLocPrestacao");
  linha([
    ["Código de Tributação Nacional/Municipal", `${ctn(tag(serv, "cTribNac"))} / ${tag(serv, "cTribMun") || "-"}`],
    ["Código da NBS", nbsf(tag(serv, "cNBS"))],
    ["Local da Prestação / Sigla UF / País", `${locPrest || "-"} / ${locPrest && locPrest === munEmi ? ufEmi : "-"} / -`],
  ], { secao: "SERVIÇO PRESTADO" });
  const xTrib = tag(fora, "xTribNac");
  if (xTrib) { pdf.setFontSize(7.6); val(pdf.splitTextToSize(xTrib, W - 3) as string[], L + 1.5, y + 3); y += 1.5 + (pdf.splitTextToSize(xTrib, W - 3) as string[]).length * 3.1; }
  linha([["Descrição do Serviço", tag(serv, "xDescServ"), 4]]);
  hr();

  // ---- Tributação municipal ----
  const ret = tag(vDps, "tpRetISSQN");
  const locInc = tag(fora, "xLocIncid");
  linha([["Tipo de Tributação do ISSQN", TRIB_ISSQN[tag(vDps, "tribISSQN")] ?? "-"], ["Município / Sigla UF / País de Incidência do ISSQN", locInc ? `${locInc} / ${ufEmi} / -` : "-", 2]], { secao: "TRIBUTAÇÃO MUNICIPAL (ISSQN)" });
  linha([["BC ISSQN", brlOu(tag(vNf, "vBC"))], ["Alíquota Aplicada", tag(vNf, "pAliqAplic") ? `${tag(vNf, "pAliqAplic")}%` : "-"], ["Retenção do ISSQN", RET_ISS[ret] ?? "-"], ["ISSQN Apurado", brlOu(tag(vNf, "vISSQN"))]]);
  hr();

  // ---- Tributação federal ----
  linha([["IRRF", brlOu(tag(vDps, "vRetIRRF"))], ["Contribuição Previdenciária - Retida", brlOu(tag(vDps, "vRetCP"))], ["Contribuições Sociais - Retidas", brlOu(tag(vDps, "vRetCSLL"))]], { secao: "TRIBUTAÇÃO FEDERAL (EXCETO CBS)" });
  linha([["PIS - Débito Apuração Própria", brlOu(tag(vDps, "vPis"))], ["COFINS - Débito Apuração Própria", brlOu(tag(vDps, "vCofins"))], ["Descrição Contrib. Sociais - Retidas", "-"]]);
  hr();

  // ---- IBS/CBS (ainda sem valores nas notas do Simples) ----
  linha([["CST / cClassTrib", "- / -"], ["Indicador de Operação / Código IBGE Incidência / Município Incidência / Sigla UF", "- / - / - / -", 2]], { secao: "TRIBUTAÇÃO IBS/CBS" });
  linha([["Exclusões e Reduções da Base de Cálculo", "R$ 0,00"], ["Base de Cálculo Após Exclusões e Reduções", "-"], ["Red. Alíquota IBS / Red. Alíquota CBS", "- / - / -"], ["Alíquota - IBS UF / IBS Mun", "- / -"]]);
  linha([["Alíq. Efetiva Municipal - IBS", "-"], ["Valor Apurado Municipal - IBS", "-"], ["Alíq. Efetiva Estadual - IBS", "-"], ["Valor Apurado Estadual - IBS", "-"]]);
  linha([["Valor Total Apurado - IBS", "-"], ["Alíquota - CBS", "-"], ["Alíquota Efetiva - CBS", "-"], ["Valor Total Apurado - CBS", "-"]]);
  hr();

  // ---- Valor total ----
  const vServ = tag(vDps, "vServ");
  const vLiq = tag(vNf, "vLiq") || vServ;
  linha([["VALOR DA OPERAÇÃO / SERVIÇO", brl(vServ)], ["Desconto Incondicionado", brlOu(tag(vDps, "vDescIncond"))], ["Desconto Condicionado", brlOu(tag(vDps, "vDescCond"))]], { secao: "VALOR TOTAL DA NFS-e" });
  linha([["Total das Retenções (ISSQN / Federais)", brlOu(tag(vNf, "vTotalRet"))], ["VALOR LÍQUIDO DA NFS-e", brl(vLiq)], ["Total do IBS/CBS", "R$ 0,00"], ["VALOR LÍQUIDO DA NFS-e + IBS/CBS", brl(vLiq)]], { destaque: 3 });
  hr();

  // ---- Informações complementares ----
  pdf.setFont("helvetica", "bold"); pdf.setFontSize(8.2); pdf.text("INFORMAÇÕES COMPLEMENTARES", L + 1.5, y + 3.9); y += 7;
  const pSN = tag(vDps, "pTotTribSN");
  const vAprox = pSN && vServ ? Math.round(Number(vServ) * Number(pSN)) / 100 : 0;
  const pF = tag(vDps, "pTotTribFed"), pE = tag(vDps, "pTotTribEst"), pM = tag(vDps, "pTotTribMun");
  const infos = [
    [tag(serv, "xInfComp"), tag(dps, "xInfComp")].filter(Boolean)[0] ?? "",
    `Inf. Cont.: (Valor aproximado de Tributos ${brl(vAprox)}${pSN ? ` - ${pSN}% Simples Nacional` : ""})`,
    `Totais aproximados dos Tributos cfe. Lei n° 12.741/2012: Federais: ${pF ? pF + "%" : "-"}; Estaduais: ${pE ? pE + "%" : "-"}; Municipais: ${pM ? pM + "%" : "-"};`,
  ].filter(Boolean).join("\n");
  const li = pdf.setFontSize(7.6).splitTextToSize(infos, W - 3) as string[];
  val(li, L + 1.5, y); y += li.length * 3.1;

  // ---- Canhoto ----
  const yc = 280;
  pdf.setDrawColor(0); pdf.setLineWidth(0.3); pdf.rect(L + 2, yc, W - 4, 9);
  pdf.line(L + 2 + cw, yc, L + 2 + cw, yc + 9); pdf.line(L + 2 + cw * 2, yc, L + 2 + cw * 2, yc + 9);
  rot("DATA CIENTIFICAÇÃO:", L + 3.5, yc + 2.8); rot("IDENTIFICAÇÃO E ASSINATURA", L + 3.5 + cw, yc + 2.8);
  rot("N° NFS-e / CHAVE NFS-e", L + 3.5 + cw * 2, yc + 2.8);
  pdf.setFont("helvetica", "normal"); pdf.setFontSize(7.4); pdf.text(`${tag(fora, "nNFSe")} / ${chave}`, L + 3.5 + cw * 2, yc + 6.4);

  pdf.setDrawColor(0); pdf.setLineWidth(0.3); pdf.rect(L, 5, W, 287);
  return Buffer.from(pdf.output("arraybuffer"));
}
