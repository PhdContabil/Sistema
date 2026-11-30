// DANFSe (PDF) gerado a partir do XML da NFS-e nacional — SERVIDOR.
// Usado quando o serviço oficial de DANFSe do ADN está fora do ar. Segue o
// leiaute do DANFSe v1.0 do Portal Nacional (mesmos blocos, rótulos e ordem),
// em A4 retrato, montado com jsPDF + QR Code a partir do próprio XML.
import { jsPDF } from "jspdf";
import QRCode from "qrcode";

function bloco(xml: string, nome: string): string {
  return new RegExp(`<(?:[\\w-]+:)?${nome}[\\s>][\\s\\S]*?</(?:[\\w-]+:)?${nome}>`).exec(xml)?.[0] ?? "";
}
function tag(xml: string, nome: string, dentroDe?: string): string {
  const base = dentroDe ? bloco(xml, dentroDe) : xml;
  const m = new RegExp(`<(?:[\\w-]+:)?${nome}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w-]+:)?${nome}>`).exec(base);
  return m ? m[1].replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&").trim() : "";
}

const brl = (v: string) => (v ? "R$ " + Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "-");
const dt = (v: string) => (v ? v.slice(0, 10).split("-").reverse().join("/") : "-");
const dth = (v: string) => (v ? dt(v) + (v.length > 10 ? " " + v.slice(11, 19) : "") : "-");
const docf = (v: string) => v.length === 14 ? v.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5") : v.length === 11 ? v.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4") : v || "-";
const cepf = (c: string, v = c && c.length === 7 ? "0" + c : c) => (v.length === 8 ? v.replace(/^(\d{5})(\d{3})$/, "$1-$2") : v || "-");
const fonef = (v: string) => (v.length >= 10 ? v.replace(/^(\d{2})(\d{4,5})(\d{4})$/, "($1) $2-$3") : v || "-");
const ctn = (v: string) => (v.length === 6 ? `${v.slice(0, 2)}.${v.slice(2, 4)}.${v.slice(4)}` : v || "-");

const TRIB_ISSQN: Record<string, string> = { "1": "Operação Tributável", "2": "Imunidade", "3": "Exportação de Serviço", "4": "Não Incidência" };
const OP_SN: Record<string, string> = { "1": "Não Optante", "2": "Optante - Microempreendedor Individual (MEI)", "3": "Optante - Microempresa ou Empresa de Pequeno Porte (ME/EPP)" };
const REG_SN: Record<string, string> = {
  "1": "Regime de apuração dos tributos federais e municipal pelo SN",
  "2": "Regime de apuração dos tributos federais pelo SN e o ISSQN pela NFS-e conforme respectiva legislação municipal do tributo",
  "3": "Regime de apuração dos tributos federais e municipal pela NFS-e conforme respectivas legislações federal e municipal de cada tributo",
};
const REG_ESP: Record<string, string> = { "0": "Nenhum", "1": "Ato Cooperado", "2": "Estimativa", "3": "Microempresa Municipal", "4": "Notário ou Registrador", "5": "Profissional Autônomo", "6": "Sociedade de Profissionais" };
const RET_ISS: Record<string, string> = { "1": "Não Retido", "2": "Retido pelo Tomador", "3": "Retido pelo Intermediário" };

export async function gerarDanfse(nfseXml: string, chave: string, ambiente: number): Promise<Buffer> {
  const x = nfseXml;
  const inf = bloco(x, "infNFSe") || x;
  const dps = bloco(x, "infDPS") || x;
  const emit = bloco(inf, "emit");
  const toma = bloco(dps, "toma");
  const interm = bloco(dps, "interm");
  const serv = bloco(dps, "serv");
  const vDps = bloco(dps, "valores");
  const vNf = bloco(inf.replace(dps, ""), "valores");

  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  const L = 8, W = 194, R = L + W;
  let y = 8;

  const linhaH = () => { pdf.setDrawColor(0); pdf.setLineWidth(0.3); pdf.line(L, y, R, y); };
  const titulo = (t: string) => {
    linhaH();
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(7.5); pdf.setTextColor(0);
    pdf.text(t, L + 1, y + 3.4);
    y += 4.4;
  };
  /** Linha de campos: cada campo = [rótulo, valor, colunas (de 4)]. */
  const campos = (cs: [string, string, number?][]) => {
    let col = 0, alt = 7;
    const cw = W / 4;
    const partes = cs.map(([r, v, n = 1]) => {
      const larg = cw * n - 2;
      const vl = pdf.setFontSize(7).splitTextToSize(v || "-", larg) as string[];
      return { r, vl, n, larg };
    });
    for (const p of partes) alt = Math.max(alt, 4 + p.vl.length * 2.9);
    for (const p of partes) {
      const xx = L + 1 + col * cw;
      pdf.setFont("helvetica", "bold"); pdf.setFontSize(6); pdf.setTextColor(0); pdf.text(p.r, xx, y + 2.6);
      pdf.setFont("helvetica", "normal"); pdf.setFontSize(7); pdf.text(p.vl, xx, y + 5.6);
      col += p.n;
    }
    y += alt;
  };

  // ---- Cabeçalho ----
  pdf.setDrawColor(0); pdf.setLineWidth(0.3); pdf.rect(L, y, W, 15);
  // logotipo "NFS-e"
  pdf.setFillColor(0, 74, 135); pdf.roundedRect(L + 2, y + 2.5, 26, 10, 1.5, 1.5, "F");
  pdf.setTextColor(255); pdf.setFont("helvetica", "bold"); pdf.setFontSize(15); pdf.text("NFS-e", L + 15, y + 9.8, { align: "center" });
  pdf.setTextColor(0); pdf.setFontSize(11); pdf.text("DANFSe v1.0", L + W / 2, y + 6.3, { align: "center" });
  pdf.setFont("helvetica", "normal"); pdf.setFontSize(8.5); pdf.text("Documento Auxiliar da NFS-e", L + W / 2, y + 10.8, { align: "center" });
  const munEmi = tag(inf, "xLocEmi");
  pdf.setFont("helvetica", "bold"); pdf.setFontSize(7.5);
  pdf.text(pdf.splitTextToSize(munEmi ? `Município de ${munEmi}` : "", 52), R - 2, y + 6.3, { align: "right" });
  if (ambiente !== 1) { pdf.setTextColor(200, 0, 0); pdf.text("PRODUÇÃO RESTRITA - SEM VALOR JURÍDICO", R - 2, y + 11.5, { align: "right" }); pdf.setTextColor(0); }
  y += 15;

  // ---- Identificação da NFS-e + QR ----
  const topoId = y;
  pdf.setFont("helvetica", "bold"); pdf.setFontSize(6); pdf.text("Chave de Acesso da NFS-e", L + 1, y + 2.6);
  pdf.setFont("helvetica", "normal"); pdf.setFontSize(7.5); pdf.text(chave, L + 1, y + 5.8);
  y += 7.5;
  const wId = W - 46;
  const cid = (r: string, v: string, i: number) => {
    const xx = L + 1 + (i % 3) * (wId / 3);
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(6); pdf.text(r, xx, y + 2.6);
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(7); pdf.text(v || "-", xx, y + 5.6);
  };
  cid("Número da NFS-e", tag(inf, "nNFSe"), 0); cid("Competência da NFS-e", dt(tag(dps, "dCompet")), 1); cid("Data e Hora da emissão da NFS-e", dth(tag(inf, "dhProc")), 2);
  y += 7.5;
  cid("Número da DPS", tag(dps, "nDPS"), 0); cid("Série da DPS", tag(dps, "serie"), 1); cid("Data e Hora da emissão da DPS", dth(tag(dps, "dhEmi")), 2);
  y += 7.5;
  const qr = await QRCode.toDataURL(`https://www.nfse.gov.br/ConsultaPublica/?tpc=1&chave=${chave}`, { margin: 0, width: 200 });
  pdf.addImage(qr, "PNG", R - 44, topoId + 1.5, 18, 18);
  pdf.setFontSize(5.2); pdf.text(pdf.splitTextToSize("A autenticidade desta NFS-e pode ser verificada pela leitura deste código QR ou pela consulta da chave de acesso no portal nacional da NFS-e", 23), R - 24.5, topoId + 3);
  y = Math.max(y, topoId + 21);

  // ---- Emitente ----
  const endEmit = [tag(emit, "xLgr"), tag(emit, "nro"), tag(emit, "xCpl"), tag(emit, "xBairro")].filter(Boolean).join(", ");
  titulo("EMITENTE DA NFS-e");
  campos([["Prestador do Serviço", "Emitente"], ["CNPJ / CPF / NIF", docf(tag(emit, "CNPJ") || tag(emit, "CPF"))], ["Inscrição Municipal", tag(emit, "IM") || "-"], ["Telefone", fonef(tag(emit, "fone"))]]);
  campos([["Nome / Nome Empresarial", tag(emit, "xNome"), 2], ["E-mail", tag(emit, "email") || "-", 2]]);
  campos([["Endereço", endEmit || "-", 2], ["Município", munEmi ? `${munEmi} - ${tag(emit, "UF")}` : "-"], ["CEP", cepf(tag(emit, "CEP"))]]);
  campos([["Simples Nacional na Data de Competência", OP_SN[tag(dps, "opSimpNac")] ?? "-", 2], ["Regime de Apuração Tributária pelo SN", REG_SN[tag(dps, "regApTribSN")] ?? "-", 2]]);

  // ---- Tomador ----
  titulo("TOMADOR DO SERVIÇO");
  if (toma) {
    const endToma = [tag(toma, "xLgr"), tag(toma, "nro"), tag(toma, "xCpl"), tag(toma, "xBairro")].filter(Boolean).join(", ");
    campos([["CNPJ / CPF / NIF", docf(tag(toma, "CNPJ") || tag(toma, "CPF") || tag(toma, "NIF"))], ["Inscrição Municipal", tag(toma, "IM") || "-"], ["Telefone", fonef(tag(toma, "fone")), 2]]);
    campos([["Nome / Nome Empresarial", tag(toma, "xNome"), 2], ["E-mail", tag(toma, "email") || "-", 2]]);
    campos([["Endereço", endToma || "-", 2], ["Município", tag(toma, "cMun") || "-"], ["CEP", cepf(tag(toma, "CEP"))]]);
  } else {
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(7); pdf.text("TOMADOR DO SERVIÇO NÃO IDENTIFICADO NA NFS-e", L + W / 2, y + 3.5, { align: "center" }); y += 5.5;
  }

  // ---- Intermediário ----
  titulo("INTERMEDIÁRIO DO SERVIÇO");
  if (interm) campos([["CNPJ / CPF / NIF", docf(tag(interm, "CNPJ") || tag(interm, "CPF"))], ["Nome / Nome Empresarial", tag(interm, "xNome"), 3]]);
  else { pdf.setFont("helvetica", "normal"); pdf.setFontSize(7); pdf.text("INTERMEDIÁRIO DO SERVIÇO NÃO IDENTIFICADO NA NFS-e", L + W / 2, y + 3.5, { align: "center" }); y += 5.5; }

  // ---- Serviço ----
  titulo("SERVIÇO PRESTADO");
  const xTrib = tag(inf, "xTribNac");
  campos([
    ["Código de Tributação Nacional", `${ctn(tag(serv, "cTribNac"))}${xTrib ? " - " + xTrib : ""}`, 2],
    ["Código de Tributação Municipal", tag(serv, "cTribMun") || "-"],
    ["Local da Prestação", tag(inf, "xLocPrestacao") || "-"],
  ]);
  campos([["Código NBS", tag(serv, "cNBS") || "-"], ["País da Prestação", tag(serv, "cPaisPrestacao") || "-"]]);
  campos([["Descrição do Serviço", tag(serv, "xDescServ"), 4]]);

  // ---- Tributação municipal ----
  const vServ = tag(vDps, "vServ");
  const ret = tag(vDps, "tpRetISSQN");
  titulo("TRIBUTAÇÃO MUNICIPAL");
  campos([["Tributação do ISSQN", TRIB_ISSQN[tag(vDps, "tribISSQN")] ?? "-"], ["País Resultado da Prestação do Serviço", "-"], ["Município de Incidência do ISSQN", tag(inf, "xLocIncid") || "-"], ["Regime Especial de Tributação", REG_ESP[tag(dps, "regEspTrib")] ?? "Nenhum"]]);
  campos([["Tipo de Imunidade", tag(vDps, "tpImunidade") || "-"], ["Suspensão da Exigibilidade do ISSQN", tag(vDps, "tpSusp") ? "Sim" : "Não"], ["Número Processo Suspensão", tag(vDps, "nProcesso") || "-"], ["Benefício Municipal", tag(vDps, "nBM") || "-"]]);
  campos([["Valor do Serviço", brl(vServ)], ["Desconto Incondicionado", brl(tag(vDps, "vDescIncond"))], ["Total Deduções/Reduções", brl(tag(vDps, "vDR"))], ["Cálculo do BM", brl(tag(vNf, "vCalcBM"))]]);
  campos([["BC ISSQN", brl(tag(vNf, "vBC"))], ["Alíquota Aplicada", tag(vNf, "pAliqAplic") ? `${tag(vNf, "pAliqAplic")}%` : "-"], ["Retenção do ISSQN", RET_ISS[ret] ?? "-"], ["ISSQN Apurado", brl(tag(vNf, "vISSQN"))]]);

  // ---- Tributação federal ----
  titulo("TRIBUTAÇÃO FEDERAL");
  campos([["IRRF", brl(tag(vDps, "vRetIRRF"))], ["Contribuição Previdenciária - Retida", brl(tag(vDps, "vRetCP"))], ["Contribuições Sociais - Retidas", brl(tag(vDps, "vRetCSLL"))], ["Descrição Contrib. Sociais - Retidas", "-"]]);
  campos([["PIS - Débito Apuração Própria", brl(tag(vDps, "vPis"))], ["COFINS - Débito Apuração Própria", brl(tag(vDps, "vCofins"))]]);

  // ---- Valor total ----
  titulo("VALOR TOTAL DA NFS-E");
  campos([["Valor do Serviço", brl(vServ)], ["Desconto Condicionado", brl(tag(vDps, "vDescCond"))], ["Desconto Incondicionado", brl(tag(vDps, "vDescIncond"))], ["ISSQN Retido", ret === "2" || ret === "3" ? brl(tag(vNf, "vISSQN")) : "-"]]);
  campos([["Total das Retenções Federais", brl(tag(vNf, "vTotalRet"))], ["PIS/COFINS - Débito Apur. Própria", "-"], ["Valor Líquido da NFS-e", brl(tag(vNf, "vLiq") || vServ), 2]]);

  // ---- Totais aproximados ----
  titulo("TOTAIS APROXIMADOS DOS TRIBUTOS");
  const pSN = tag(vDps, "pTotTribSN");
  const aprox = (p: string) => (p && vServ ? `${brl(String(Math.round(Number(vServ) * Number(p)) / 100))} (${p}%)` : "-");
  if (pSN) campos([["Simples Nacional", aprox(pSN), 2], ["Federais", "-"], ["Estaduais / Municipais", "-"]]);
  else campos([["Federais", aprox(tag(vDps, "pTotTribFed"))], ["Estaduais", aprox(tag(vDps, "pTotTribEst"))], ["Municipais", aprox(tag(vDps, "pTotTribMun"))]]);

  // ---- Informações complementares ----
  titulo("INFORMAÇÕES COMPLEMENTARES");
  const comp = [tag(serv, "xInfComp"), tag(dps, "xInfComp")].filter(Boolean)[0] ?? "";
  const linhas = pdf.setFontSize(7).splitTextToSize(comp || "-", W - 2) as string[];
  pdf.setFont("helvetica", "normal"); pdf.text(linhas, L + 1, y + 2.8);
  y += 2 + linhas.length * 2.9;
  linhaH();
  pdf.rect(L, 8, W, y - 8);

  pdf.setFontSize(5.5); pdf.setTextColor(120);
  pdf.text("DANFSe gerado a partir do XML da NFS-e (serviço de DANFSe do ADN indisponível). Autenticidade: www.nfse.gov.br, pela chave de acesso.", L, 292);
  return Buffer.from(pdf.output("arraybuffer"));
}
