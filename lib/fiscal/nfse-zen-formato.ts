// NFS-e Padrão Nacional (XML do ADN) -> XML "Notas/Nota" do Questor Zen, o
// formato que o Importar NFS-e do Q-Drive aceita e que ele mesmo gera para
// as notas do Ambiente Nacional (com CHAVE, SERIE e SERVICOS: aparecem com
// Origem "Nacional"). Com o XML nacional puro o Zen responde "Cliente não
// possui licença NFS-e ativado". Modelos: arquivos "NFS-e Padrão-…" baixados
// do Q-Drive (nota sem retenção e nota com PIS/COFINS/CSLL/IR/INSS/ISS retidos).
// Sem imports, para teste com node --experimental-strip-types.

const tag = (xml: string, t: string) => new RegExp(`<(?:\\w+:)?${t}>([^<]*)</(?:\\w+:)?${t}>`).exec(xml)?.[1]?.trim() ?? "";
const bloco = (xml: string, t: string) => new RegExp(`<(?:\\w+:)?${t}[\\s>][\\s\\S]*?</(?:\\w+:)?${t}>`).exec(xml)?.[0] ?? "";
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** O XML nacional já vem com entidades escapadas; desfaz antes de escapar de novo. */
const txt = (s: string) => esc(s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&"));
const dataBR = (iso: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso); return m ? `${m[3]}/${m[2]}/${m[1]}` : ""; };
const n2 = (v: number) => (Number.isFinite(v) ? v : 0).toFixed(2);
/** Valor opcional: vazio quando não veio (como o Zen faz), senão com 2 casas. */
const opc = (v: string) => (v ? n2(Number(v)) : "");
/** UF pelos 2 primeiros dígitos do código IBGE do município. */
const UF_IBGE: Record<string, string> = { "11": "RO", "12": "AC", "13": "AM", "14": "RR", "15": "PA", "16": "AP", "17": "TO", "21": "MA", "22": "PI", "23": "CE", "24": "RN", "25": "PB", "26": "PE", "27": "AL", "28": "SE", "29": "BA", "31": "MG", "32": "ES", "33": "RJ", "35": "SP", "41": "PR", "42": "SC", "43": "RS", "50": "MS", "51": "MT", "52": "GO", "53": "DF" };
const ufDe = (cMun: string) => UF_IBGE[cMun.slice(0, 2)] ?? "";
const cep = (v: string) => (v ? v.replace(/\D/g, "").padStart(8, "0") : "");

/** "060101" (código de tributação nacional) -> "06.01" (item da LC 116). */
export function codigoServico(cTribNac: string): string {
  const d = cTribNac.replace(/\D/g, "");
  return d.length >= 4 ? `${d.slice(0, 2)}.${d.slice(2, 4)}` : d;
}

/**
 * Retenções federais. Muitos emissores lançam PIS+COFINS+CSLL (4,65%) inteiros
 * em vRetCSLL; o Zen separa em 0,65% · 3% · 1% (ex.: 44,64 · 206,03 · 68,68 sobre
 * 6.867,76). Se vPis/vCofins vierem, a CSLL é o que sobra; senão, reparte o total.
 * tpRetPisCofins "0"/"2" = PIS/COFINS não retidos (aí só a CSLL, se houver).
 */
export function retencoesFederais(p: { tpRetPisCofins: string; vPis: string; vCofins: string; vRetCSLL: string }) {
  const retido = !!p.tpRetPisCofins && !["0", "2"].includes(p.tpRetPisCofins);
  let pis = retido ? Number(p.vPis || 0) : 0, cofins = retido ? Number(p.vCofins || 0) : 0;
  let csll = Number(p.vRetCSLL || 0);
  if (csll > 0 && retido) {
    if (pis + cofins > 0 && csll > pis + cofins + 0.009) csll -= pis + cofins;
    else if (pis + cofins === 0) {
      const t = csll;
      pis = Number((t * 0.65 / 4.65).toFixed(2));
      cofins = Number((t * 3 / 4.65).toFixed(2));
      csll = t - pis - cofins;
    }
  }
  return { pis: n2(pis), cofins: n2(cofins), csll: n2(csll) };
}

export function nacionalParaQuestor(xml: string, chave: string, cancelada = false): string {
  const inf = bloco(xml, "infNFSe") || xml;
  const dps = bloco(inf, "infDPS");
  const emit = bloco(inf, "emit"), endE = bloco(emit, "enderNac");
  const toma = bloco(dps, "toma"), endT = bloco(toma, "end");
  const valDps = bloco(dps, "valores");
  const valNfse = bloco(inf.replace(dps, ""), "valores");
  const tribMun = bloco(valDps, "tribMun"), tribFed = bloco(valDps, "tribFed"), pc = bloco(tribFed, "piscofins");
  const issRetido = ["2", "3"].includes(tag(tribMun, "tpRetISSQN"));
  const vServ = tag(bloco(valDps, "vServPrest"), "vServ");
  const vIss = tag(valNfse, "vISSQN");
  const aliq = tag(valNfse, "pAliqAplic") || tag(tribMun, "pAliq");
  const fed = retencoesFederais({ tpRetPisCofins: tag(pc, "tpRetPisCofins"), vPis: tag(pc, "vPis"), vCofins: tag(pc, "vCofins"), vRetCSLL: tag(tribFed, "vRetCSLL") });
  const cMunT = tag(endT, "cMun");
  const codServ = codigoServico(tag(dps, "cTribNac"));
  const desc = (t: string) => opc(tag(valDps, t));

  const nota: [string, string][] = [
    ["PREFEITURA", txt(tag(inf, "xLocEmi") || tag(inf, "xLocIncid"))],
    ["N_DA_NFSE", tag(inf, "nNFSe")],
    ["CODIGO_LEI116", "1"],
    ["SERIE", tag(dps, "serie")],
    ["CHAVE", chave],
    ["DATA_EMISSAO", dataBR(tag(dps, "dhEmi") || tag(inf, "dhProc"))],
    ["COMPETENCIA", dataBR(tag(dps, "dCompet"))],
    ["CODIGO_DE_VERIFICACAO", tag(inf, "nDFSe")],
    ["NUMERO_DO_RPS", tag(dps, "nDPS")],
    ["LOCAL_DA_PRESTACAO", tag(dps, "cLocPrestacao") || tag(inf, "cLocIncid")],
    ["CODIGO_SERVICO", codServ],
    ["NOME_PRESTADOR", txt(tag(emit, "xNome"))],
    ["ENDERECO_PRESTADOR", txt(tag(endE, "xLgr"))],
    ["CPFCNPJ_PRESTADOR", tag(emit, "CNPJ") || tag(emit, "CPF")],
    ["NO_ENDERECO_PRESTADOR", txt(tag(endE, "nro"))],
    ["BAIRRO_PRESTADOR", txt(tag(endE, "xBairro"))],
    ["ESTADO_PRESTADOR", tag(endE, "UF") || ufDe(tag(endE, "cMun"))],
    ["CIDADE_PRESTADOR", tag(endE, "cMun")],
    ["NOME_CIDADE_PRESTADOR", txt(tag(inf, "xLocEmi"))],
    ["INSC_MUNICIPAL", tag(emit, "IM")],
    ["CEP_PRESTADOR", cep(tag(endE, "CEP"))],
    ["EMAIL_PRESTADOR", txt(tag(emit, "email"))],
    ["NOME_TOMADOR", txt(tag(toma, "xNome"))],
    ["CPFCNPJ_TOMADOR", tag(toma, "CNPJ") || tag(toma, "CPF")],
    ["ESTADO_TOMADOR", tag(endT, "UF") || ufDe(cMunT)],
    ["CODIGO_MUNIC_FEDERAL_TOMADOR", cMunT],
    ["ENDERECO_E_CEP_TOMADOR", txt(tag(endT, "xLgr"))],
    ["NO_ENDERECO_TOMADOR", txt(tag(endT, "nro"))],
    ["CEP_TOMADOR", cep(tag(endT, "CEP"))],
    ["BAIRRO_TOMADOR", txt(tag(endT, "xBairro"))],
    ["COMPLEMENTO_TOMADOR", txt(tag(endT, "xCpl"))],
    ["NOME_MUNICIPIO_TOMADOR", cMunT && cMunT === tag(inf, "cLocIncid") ? txt(tag(inf, "xLocIncid")) : ""],
    ["MUNICIPIO_TOMADOR", cMunT],
    ["PAIS_TOMADOR", cMunT ? "1058" : ""],
    ["EMAIL_TOMADOR", txt(tag(toma, "email"))],
    ["INSC_MUNICIPAL_TOMADOR", tag(toma, "IM")],
    ["VL_PIS", fed.pis],
    ["VL_COFINS", fed.cofins],
    ["VL_CSLL", fed.csll],
    ["ISS_A_RETER", issRetido ? "1" : "2"],
    ["VL_ISS", issRetido ? "0.00" : opc(vIss)],
    ["ISS_RETIDO", issRetido ? opc(vIss) || "0.00" : "0.00"],
    ["VL_IR", opc(tag(tribFed, "vRetIRRF"))],
    ["VL_INSS", opc(tag(tribFed, "vRetCP"))],
    ["DESCONTO_INCONDICIONADO_VLS", desc("vDescIncond")],
    ["DESCONTO_CONDICIONADO", desc("vDescCond")],
  ];
  const servico: [string, string][] = [
    ["CODIGO_SERVICO", codServ],
    ["DISCRIMINACAO_DOS_SERVICOS", txt(tag(dps, "xDescServ"))],
    ["ALIQUOTA_ISS", opc(aliq)],
    ["VALOR_DOS_SERVICOS", opc(vServ)],
    ["CST_IBS_CBS", ""], ["CLASS_TRIB_IBS_CBS", ""], ["BC_IBS_CBS", ""], ["VALOR_IBS_MUN", ""], ["VALOR_IBS_UF", ""],
    ["ALIQUOTA_IBS_UF", ""], ["ALIQUOTA_IBS_MUN", ""], ["ALIQ_TOTAL_IBS", ""], ["VALOR_TOTAL_IBS", ""], ["ALIQUOTA_CBS", ""], ["VALOR_CBS", ""],
    ["NBS", tag(dps, "cNBS")],
    ["BASE_ISS", opc(tag(valNfse, "vBC") || vServ)],
    ["DEDUCOES_PERMITIDAS_EM_LEI", opc(tag(valDps, "vDR"))],
  ];
  const fim: [string, string][] = [
    ["NATUREZA_OPERACAO", "1"],
    ["VALOR_LIQUIDO", opc(tag(valNfse, "vLiq") || vServ)],
    ["MUNICIPIO_GERADOR_IBS_CBS", ""], ["FINALIDADE_EMISSAO", ""], ["TIPO_ENTE_GOV", ""], ["PERCENTUAL_REDUCAO_GOV", ""],
    ["CANCELADO", cancelada ? "TRUE" : "FALSE"],
  ];
  const linhas = (c: [string, string][], ind: string) => c.map(([k, v]) => `${ind}<${k}>${v}</${k}>`).join("\n");
  return '<?xml version="1.0" encoding="utf-8"?>\n<Notas>\n  <Nota>\n'
    + linhas(nota, "    ") + "\n    <SERVICOS>\n      <SERVICO>\n" + linhas(servico, "        ")
    + "\n      </SERVICO>\n    </SERVICOS>\n" + linhas(fim, "    ") + "\n  </Nota>\n</Notas>\n";
}
