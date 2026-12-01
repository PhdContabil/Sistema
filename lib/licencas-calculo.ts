// Paralegal · Painel de Licenças — regras puras (sem rede, sem banco), testáveis.
//
// Os textos da planilha "Controle VISA, C.L.I. e licença Municipal" são gravados
// EXATAMENTE como estão (colunas *_raw). Aqui só se INTERPRETA o texto para exibir
// situação, prazo e a ação necessária — nada é corrigido nem sobrescrito.

export type TipoLicenca = "visa" | "cli" | "municipal";

export type Estado =
  | "vigente"        // data de validade no futuro (além da janela de alerta)
  | "vencendo"       // vence dentro da janela de alerta
  | "vencida"        // data de validade já passou
  | "cassada"        // "Cassado/Vencido" sem data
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
}

export interface SituacaoEmpresa {
  visa: Situacao;
  cli: Situacao;
  /** Município já resolvido: se for "C.L.I.", herda a situação da C.L.I. (mantendo `viaCli`). */
  municipal: Situacao & { viaCli: boolean };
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
  vencida: "vencida", cassada: "vencida",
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

  const todos = [visa, cli, municipal];
  if (todos.every((s) => s.estado === "pessoa_fisica")) {
    return { visa, cli, municipal, geral: "pessoa_fisica", acao: null, proximaData: null };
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

  return { visa, cli, municipal, geral, acao: acaoDe(geral, todos), proximaData: datas[0] ?? null };
}

function acaoDe(geral: Geral, todos: Situacao[]): string | null {
  if (geral === "vencida") {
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
  vigente: "#16a34a", vencendo: "#d97706", vencida: "#dc2626", cassada: "#dc2626",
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
