// Paralegal · Painel de Licenças — regras puras (sem rede, sem banco), testáveis.
//
// Os textos da planilha "Controle VISA, C.L.I. e licença Municipal" são gravados
// EXATAMENTE como estão (colunas *_raw). Aqui só se INTERPRETA o texto para exibir
// situação, prazo e a ação necessária — nada é corrigido nem sobrescrito.

export type TipoLicenca = "visa" | "cli" | "municipal" | "conselho";

export type Estado =
  | "vigente"        // data de validade no futuro (além da janela de alerta)
  | "vencendo"       // vence dentro da janela de alerta
  | "vencida"        // data de validade já passou
  | "cassada"        // "Cassado/Vencido" sem data
  | "pendente_avcb"  // C.L.I. "Pendente de AVCB/CLCB": tratada como vencida (vermelho)
  | "sem_licenca"    // "Sem C.L.I."
  | "deferida"       // "Deferido sem data": tem, mas não dá pra saber o prazo
  | "em_analise"     // "Em análise"
  | "junto_cli"      // Municipal = "C.L.I.": vale o que a C.L.I. diz
  | "sem_info"       // "Sem informação" / vazio: ainda não levantado
  | "nao_se_aplica"
  | "pessoa_fisica"  // linha de CPF
  | "outro";         // texto livre (ex.: "AVCB") ou data inválida

export interface Situacao {
  estado: Estado;
  /** AAAA-MM-DD quando o texto é uma data válida. */
  data: string | null;
  /** Dias até a data (negativo = já venceu). */
  dias: number | null;
  /** Texto original da planilha. */
  raw: string;
}

export const DIAS_ALERTA_PADRAO = 60;
export const JANELAS_ALERTA = [30, 60, 90] as const;

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** "31/12/2012" -> "2012-12-31"; inválida (ex.: "17/01/208", 31/02) -> null. */
export function parseDataBR(texto: string | null | undefined): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec((texto ?? "").trim());
  if (!m) return null;
  const [d, mes, a] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(a, mes - 1, d));
  if (dt.getUTCFullYear() !== a || dt.getUTCMonth() !== mes - 1 || dt.getUTCDate() !== d) return null;
  return `${a}-${String(mes).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function diasAte(data: string | null, hoje: string): number | null {
  if (!data) return null;
  return Math.round((Date.parse(data) - Date.parse(hoje)) / 86_400_000);
}

/** Interpreta UMA célula (VISA, C.L.I. ou Municipal). `diasAlerta` = janela do "vencendo". */
export function interpretar(
  raw: string | null | undefined,
  hoje: string,
  diasAlerta = DIAS_ALERTA_PADRAO,
): Situacao {
  const texto = (raw ?? "").trim();
  const base = { data: null, dias: null, raw: texto };
  const t = semAcento(texto);

  if (!t) return { ...base, estado: "sem_info" };
  if (t === "cpf") return { ...base, estado: "pessoa_fisica" };

  const data = parseDataBR(texto);
  if (data) {
    const dias = diasAte(data, hoje)!;
    const estado: Estado = dias < 0 ? "vencida" : dias <= diasAlerta ? "vencendo" : "vigente";
    return { estado, data, dias, raw: texto };
  }

  if (/^sem informa/.test(t) || t === "sem data" || t === "-") return { ...base, estado: "sem_info" };
  if (/^sem c\.?l\.?i/.test(t) || /^n[aã]o possui/.test(t) || t === "nao possui") return { ...base, estado: "sem_licenca" };
  if (/^cassad/.test(t) || t === "vencido") return { ...base, estado: "cassada" };
  if (/^pendente de avcb/.test(t)) return { ...base, estado: "pendente_avcb" };
  if (/^deferido/.test(t)) return { ...base, estado: "deferida" };
  if (/^em an[aá]lise/.test(t) || t === "em analise") return { ...base, estado: "em_analise" };
  if (t === "c.l.i." || t === "cli") return { ...base, estado: "junto_cli" };
  if (/^n[aã]o se aplica$/.test(t)) return { ...base, estado: "nao_se_aplica" };
  return { ...base, estado: "outro" };
}

export interface LinhaLicenca {
  visa: string | null;
  cli: string | null;
  municipal: string | null;
  /** Conselho de classe da empresa (ex.: "CRM-SP") e o vencimento do registro. Opcionais. */
  conselho?: string | null;
  conselho_venc?: string | null;
}

/** A empresa tem registro no CREMESP (CRM-SP)? Só para elas o vencimento do conselho é controlado. */
export function temCremesp(conselho: string | null | undefined): boolean {
  return /^\s*(cremesp|crm([\s/-]*sp)?)\s*$/i.test(conselho ?? "");
}

export interface SituacaoEmpresa {
  visa: Situacao;
  cli: Situacao;
  /** Município já resolvido: se for "C.L.I.", herda a situação da C.L.I. (mantendo `viaCli`). */
  municipal: Situacao & { viaCli: boolean };
  /** Vencimento do registro no CREMESP; "Não se aplica" para quem não tem CREMESP. */
  conselho: Situacao;
  geral: Geral;
  /** Texto curto da providência ("Renovar em 23 dias", "Regularizar"…) ou null. */
  acao: string | null;
  /** Primeira data de vencimento relevante (a mais próxima), para ordenar. */
  proximaData: string | null;
}

/** Resumo por empresa, do pior para o melhor. */
export type Geral = "vencida" | "vencendo" | "sem_licenca" | "pendente" | "em_dia" | "sem_exigencia" | "pessoa_fisica";

export const ORDEM_GERAL: Record<Geral, number> = {
  vencida: 0, vencendo: 1, sem_licenca: 2, pendente: 3, em_dia: 4, sem_exigencia: 5, pessoa_fisica: 6,
};

const PESO: Partial<Record<Estado, Geral>> = {
  vencida: "vencida", cassada: "vencida", pendente_avcb: "vencida",
  vencendo: "vencendo",
  sem_licenca: "sem_licenca",
  em_analise: "pendente", deferida: "pendente", outro: "pendente",
  vigente: "em_dia",
};

export function situacaoEmpresa(l: LinhaLicenca, hoje: string, diasAlerta = DIAS_ALERTA_PADRAO): SituacaoEmpresa {
  const visa = interpretar(l.visa, hoje, diasAlerta);
  const cli = interpretar(l.cli, hoje, diasAlerta);
  const mun0 = interpretar(l.municipal, hoje, diasAlerta);
  const municipal = mun0.estado === "junto_cli"
    ? { ...cli, viaCli: true }
    : { ...mun0, viaCli: false };

  const conselho: Situacao = temCremesp(l.conselho)
    ? interpretar(l.conselho_venc, hoje, diasAlerta)
    : { estado: "nao_se_aplica", data: null, dias: null, raw: (l.conselho_venc ?? "").trim() };

  const todos = [visa, cli, municipal, conselho];
  if ([visa, cli, municipal].every((s) => s.estado === "pessoa_fisica")) {
    return { visa, cli, municipal, conselho, geral: "pessoa_fisica", acao: null, proximaData: null };
  }

  // Pior situação entre as três licenças (só conta o que existe/foi levantado).
  let geral: Geral | null = null;
  for (const s of todos) {
    const g = PESO[s.estado];
    if (g && (geral === null || ORDEM_GERAL[g] < ORDEM_GERAL[geral])) geral = g;
  }
  if (geral === null) {
    const tudoNA = todos.every((s) => s.estado === "nao_se_aplica");
    geral = tudoNA ? "sem_exigencia" : "pendente";
  }

  const datas = todos.filter((s) => s.data && (s.estado === "vencida" || s.estado === "vencendo" || s.estado === "vigente"))
    .map((s) => s.data as string).sort();

  return { visa, cli, municipal, conselho, geral, acao: acaoDe(geral, todos), proximaData: datas[0] ?? null };
}

function acaoDe(geral: Geral, todos: Situacao[]): string | null {
  if (geral === "vencida") {
    if (todos.some((s) => s.estado === "pendente_avcb")) return "Pendente de AVCB/CLCB: regularizar";
    const cassada = todos.some((s) => s.estado === "cassada");
    return cassada ? "Cassada/vencida: regularizar" : "Vencida: renovar agora";
  }
  if (geral === "vencendo") {
    const d = Math.min(...todos.filter((s) => s.estado === "vencendo").map((s) => s.dias as number));
    return d === 0 ? "Vence hoje: renovar" : `Renovar em ${d} dia${d === 1 ? "" : "s"}`;
  }
  if (geral === "sem_licenca") return "Sem licença: verificar exigência";
  if (geral === "pendente") return "Conferir situação";
  return null;
}

export function prazoTexto(dias: number | null): string {
  if (dias == null) return "";
  const unidade = (n: number) => {
    if (n < 60) return `${n} dias`;
    const meses = Math.round(n / 30);
    if (meses < 24) return `${meses} meses`;
    const anos = Math.round(n / 365);
    return `${anos} anos`;
  };
  if (dias < 0) return dias === -1 ? "venceu ontem" : `venceu há ${unidade(-dias)}`;
  if (dias === 0) return "vence hoje";
  return `faltam ${unidade(dias)}`;
}

/** Rótulo/tom de cada estado (usado pelos pills e pelos gráficos). */
export const ESTADO_ROTULO: Record<Estado, string> = {
  vigente: "Em dia",
  vencendo: "Vencendo",
  vencida: "Vencida",
  cassada: "Cassada/vencida",
  pendente_avcb: "Pendente de AVCB/CLCB",
  sem_licenca: "Sem licença",
  deferida: "Deferida (sem data)",
  em_analise: "Em análise",
  junto_cli: "Junto com a C.L.I.",
  sem_info: "Sem informação",
  nao_se_aplica: "Não se aplica",
  pessoa_fisica: "Pessoa física",
  outro: "Conferir",
};

export const ESTADO_TOM: Record<Estado, string> = {
  vigente: "#16a34a", vencendo: "#d97706", vencida: "#dc2626", cassada: "#dc2626", pendente_avcb: "#dc2626",
  sem_licenca: "#9333ea", deferida: "#0891b2", em_analise: "#0891b2", junto_cli: "#64748b",
  sem_info: "#64748b", nao_se_aplica: "#94a3b8", pessoa_fisica: "#94a3b8", outro: "#b45309",
};

export const GERAL_ROTULO: Record<Geral, string> = {
  vencida: "Vencida / cassada",
  vencendo: "Vencendo",
  sem_licenca: "Sem licença",
  pendente: "A conferir",
  em_dia: "Em dia",
  sem_exigencia: "Não se aplica",
  pessoa_fisica: "Pessoa física",
};
export const GERAL_TOM: Record<Geral, string> = {
  vencida: "#dc2626", vencendo: "#d97706", sem_licenca: "#9333ea", pendente: "#0891b2",
  em_dia: "#16a34a", sem_exigencia: "#94a3b8", pessoa_fisica: "#94a3b8",
};

/** CNPJ só com dígitos e com 14 posições? (a planilha tem alguns com ponto/aspas) */
export function cnpjValido(cnpj: string | null | undefined): boolean {
  return /^\d{14}$/.test(cnpj ?? "");
}

// ---------------------------------------------------------------------------
// Edição (o controle passa a ser feito pelo Núcleo, não mais pela planilha)
// ---------------------------------------------------------------------------

/** Situações que não são data. O texto gravado é o que a regra `interpretar` já reconhece. */
export const OPCOES_SITUACAO: { valor: string; rotulo: string; so?: TipoLicenca[] }[] = [
  { valor: "Sem informação", rotulo: "Sem informação" },
  { valor: "Não possui", rotulo: "Sem licença" },
  { valor: "Em análise", rotulo: "Em análise" },
  { valor: "Deferido sem data", rotulo: "Deferida (sem data)" },
  { valor: "Cassado/Vencido", rotulo: "Cassada / vencida" },
  { valor: "Pendente de AVCB/CLCB", rotulo: "Pendente de AVCB/CLCB", so: ["cli"] },
  { valor: "Não se aplica", rotulo: "Não se aplica" },
  { valor: "C.L.I.", rotulo: "Junto com a C.L.I.", so: ["municipal"] },
];

/** "2028-08-25" -> "25/08/2028" (campo de data do navegador -> texto do banco). */
export function isoParaBR(iso: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : null;
}

/**
 * Valida o que a pessoa digitou para VISA / C.L.I. / Municipal / vencimento do conselho.
 * Aceita uma data DD/MM/AAAA válida ou uma das situações acima; qualquer outra coisa é recusada,
 * para não entrar "13/20/2031" ou "17/01/208" de novo. Devolve o texto limpo ou a mensagem de erro.
 */
export function validarValorLicenca(campo: TipoLicenca, entrada: string): { ok: true; valor: string } | { ok: false; erro: string } {
  const texto = (entrada ?? "").trim();
  if (!texto) return { ok: true, valor: "" };
  const data = parseDataBR(texto);
  if (data) {
    const ano = Number(data.slice(0, 4));
    if (ano < 2000 || ano > 2100) return { ok: false, erro: "Data fora do intervalo esperado (2000 a 2100)." };
    return { ok: true, valor: `${data.slice(8, 10)}/${data.slice(5, 7)}/${data.slice(0, 4)}` };
  }
  const op = OPCOES_SITUACAO.find((o) => semAcento(o.valor) === semAcento(texto) || semAcento(o.rotulo) === semAcento(texto));
  if (op && (!op.so || op.so.includes(campo))) return { ok: true, valor: op.valor };
  return { ok: false, erro: "Informe uma data válida (DD/MM/AAAA) ou escolha uma das situações da lista." };
}

// ---------------------------------------------------------------------------
// Regra de edição: só se mexe em licença que está no radar (vencendo), vencida ou sem informação.
// Licença em dia fica travada para ninguém sobrescrever uma data válida por engano.
// ---------------------------------------------------------------------------

export const JANELA_MAXIMA_EDICAO = 90; // o servidor usa a maior janela de alerta como trava de segurança

export function licencaEditavel(estado: Estado): boolean {
  return estado !== "vigente";
}

// ---------------------------------------------------------------------------
// Relatório mensal: licenças que vencem nos próximos N dias
// ---------------------------------------------------------------------------

export interface LinhaRelatorio extends LinhaLicenca {
  aba: string;
  empresa: string;
  cod_empresa: number;
  municipio: string | null;
}
export interface VencimentoProximo {
  empresa: string; cod: number; municipio: string | null; licenca: string; data: string; dias: number;
}
const NOME_LICENCA: Record<TipoLicenca, string> = { visa: "VISA", cli: "C.L.I.", municipal: "Municipal", conselho: "Conselho de classe" };

export function vencimentosProximos(linhas: LinhaRelatorio[], hoje: string, dias = 30): VencimentoProximo[] {
  const out: VencimentoProximo[] = [];
  for (const l of linhas) {
    const sit = situacaoEmpresa({
      visa: l.visa, cli: l.cli, municipal: l.aba === "medicos" ? "Não se aplica" : l.municipal,
      conselho: l.conselho, conselho_venc: l.conselho_venc,
    }, hoje, dias);
    for (const tipo of ["visa", "cli", "municipal", "conselho"] as TipoLicenca[]) {
      const x = sit[tipo];
      if (x.estado !== "vencendo" || !x.data || x.dias == null) continue;
      if (tipo === "municipal" && sit.municipal.viaCli) continue; // já aparece como C.L.I.
      out.push({ empresa: l.empresa, cod: l.cod_empresa, municipio: l.municipio, licenca: NOME_LICENCA[tipo], data: x.data, dias: x.dias });
    }
  }
  return out.sort((a, b) => a.data.localeCompare(b.data) || a.empresa.localeCompare(b.empresa, "pt-BR") || a.licenca.localeCompare(b.licenca));
}

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const dataBRTxt = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

export function htmlRelatorioVencimentos(itens: VencimentoProximo[], hoje: string, dias: number, link: string, jaVencidas: number): string {
  const empresas = new Set(itens.map((i) => i.cod)).size;
  const linhas = itens.map((i) => `<tr>
<td style="padding:6px 10px;border-bottom:1px solid #e5e7eb">${esc(i.empresa)}<br><span style="color:#6b7280;font-size:12px">cód. ${i.cod}${i.municipio ? ` · ${esc(i.municipio)}` : ""}</span></td>
<td style="padding:6px 10px;border-bottom:1px solid #e5e7eb">${i.licenca}</td>
<td style="padding:6px 10px;border-bottom:1px solid #e5e7eb;white-space:nowrap">${dataBRTxt(i.data)}</td>
<td style="padding:6px 10px;border-bottom:1px solid #e5e7eb;white-space:nowrap;color:${i.dias <= 7 ? "#dc2626" : "#b45309"}">${i.dias === 0 ? "vence hoje" : `em ${i.dias} dia${i.dias === 1 ? "" : "s"}`}</td></tr>`).join("");
  const corpo = itens.length === 0
    ? `<p>Nenhuma licença vence nos próximos ${dias} dias.</p>`
    : `<p><b>${itens.length}</b> licença(s) de <b>${empresas}</b> empresa(s) vencem nos próximos ${dias} dias:</p>
<table style="border-collapse:collapse;font-size:14px;min-width:560px"><thead><tr style="background:#f3f4f6;text-align:left">
<th style="padding:6px 10px">Empresa</th><th style="padding:6px 10px">Licença</th><th style="padding:6px 10px">Vencimento</th><th style="padding:6px 10px">Prazo</th></tr></thead><tbody>${linhas}</tbody></table>`;
  return `<div style="font-family:Segoe UI,Arial,sans-serif;color:#111827;font-size:14px">
<h2 style="margin:0 0 4px">Licenças a vencer — ${dataBRTxt(hoje)}</h2>
<p style="color:#6b7280;margin:0 0 14px">Relatório mensal do Painel de Licenças (Núcleo Contábil)</p>
${corpo}
${jaVencidas > 0 ? `<p style="margin-top:14px"><b>${jaVencidas}</b> empresa(s) já estão com licença vencida ou cassada.</p>` : ""}
<p style="margin-top:14px"><a href="${esc(link)}">Abrir o Painel de Licenças</a></p>
<p style="color:#9ca3af;font-size:12px">Mensagem automática, enviada todo dia 15.</p></div>`;
}

/**
 * A razão social de MEI segue um padrão legal: "NOME COMPLETO + CPF" ou "8 primeiros dígitos do CNPJ + NOME".
 * Serve de complemento à lista de MEI do Questor, que só traz os MEI já cadastrados no setor MEI.
 */
export function pareceMei(nome: string | null | undefined): boolean {
  const n = (nome ?? "").trim();
  return /^\d{2}\.\d{3}\.\d{3}\s+\S/.test(n) || /\s\d{11}$/.test(n);
}
