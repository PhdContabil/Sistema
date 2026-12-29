// IRPF — leitura e gravação do sistema (SERVIDOR). Junta as listas do SharePoint,
// a carteira do Questor (quem é sócio = CLIENTE) e os recibos no Supabase.
import { getEmpresas, getSocios, hasApiKey } from "../questor";
import { db } from "../serpro/servidor";
import { atualizar, criar, garantirPastaCliente, listar, type ItemSp } from "./sharepoint";
import {
  CAMPOS_APLICACOES, CAMPOS_ORIGENS, fmtCpf, normStatus, soDig, situacaoProcuracao,
  type Aplicacoes, type Origens,
} from "./regras";

const txt = (v: unknown) => (v === null || v === undefined ? "" : String(v)).trim();
const num = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));
const data10 = (v: unknown) => (v ? String(v).slice(0, 10) : null);

export interface Responsavel { id: string; nome: string; ativo: boolean; oldId: number | null }
export interface Declaracao {
  id: string; cpf: string; nome: string; ano: string; status: string; resultado: string; situacao: string;
  tipo: "CLIENTE" | "AVULSO" | ""; responsavelId: number | null; responsavel: string; conferenteId: number | null; conferente: string;
  validacao: boolean; obs: string; qtparc: number | null; valordarf: number | null; risco: string; documentos: string; darf: string;
  procuracao: string | null; procuracaoOk: boolean; procuracaoTexto: string; clienteAtivo: boolean | null;
  alteradoPor: string; alteradoEm: string;
}
export interface Cliente { id: string; cpf: string; nome: string; nascimento: string | null; tel: string; email: string; ativo: boolean; obs: string }

async function responsaveis(): Promise<Responsavel[]> {
  return (await listar("responsavel")).map((i) => ({
    id: i.id, nome: txt(i.fields.nome) || txt(i.fields.Title), ativo: !i.fields.databaixa, oldId: num(i.fields._OldID),
  })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

function nomeResp(lista: Responsavel[], n: number | null): string {
  if (n === null || Number.isNaN(n)) return "";
  return (lista.find((r) => Number(r.id) === n) ?? lista.find((r) => r.oldId === n))?.nome ?? `#${n}`;
}

function mapaClientes(itens: ItemSp[]): Map<string, Cliente> {
  const m = new Map<string, Cliente>();
  for (const i of itens) {
    const cpf = soDig(i.fields.CPF);
    if (!cpf) continue;
    m.set(cpf.padStart(11, "0"), {
      id: i.id, cpf: fmtCpf(cpf), nome: txt(i.fields.Nome) || txt(i.fields.Title), nascimento: data10(i.fields.datanascimento),
      tel: txt(i.fields.tel), email: txt(i.fields.email), ativo: i.fields.ativo !== false, obs: txt(i.fields.obs_cliente),
    });
  }
  return m;
}

function mapaProcuracoes(itens: ItemSp[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const i of itens) {
    const cpf = soDig(i.fields.cpf).padStart(11, "0");
    const v = data10(i.fields.validade);
    if (!v) continue;
    if (!m.has(cpf) || (m.get(cpf) ?? "") < v) m.set(cpf, v);
  }
  return m;
}

/** CPFs que são sócios de empresa ativa no Questor (regra "ativas" do Access). */
let cacheSocios: { em: number; cpfs: Set<string>; lista: { cpf: string; nome: string; empresa: string; codigo: number }[] } | null = null;
async function sociosAtivos() {
  if (cacheSocios && Date.now() - cacheSocios.em < 10 * 60 * 1000) return cacheSocios;
  if (!hasApiKey()) return null;
  try {
    const [{ dados: socios }, { dados: empresas }] = await Promise.all([getSocios(false), getEmpresas(true)]);
    const nomes = new Map(empresas.map((e) => [Number(e.codigoempresa), e.nome ?? ""]));
    const lista = socios
      .filter((s) => soDig(s.inscrfederal).length === 11 && nomes.has(Number(s.codigoempresa)))
      .map((s) => ({ cpf: soDig(s.inscrfederal), nome: txt(s.nomesocio), empresa: nomes.get(Number(s.codigoempresa)) ?? "", codigo: Number(s.codigoempresa) }));
    cacheSocios = { em: Date.now(), cpfs: new Set(lista.map((s) => s.cpf)), lista };
    return cacheSocios;
  } catch { return null; }
}

function paraDeclaracao(i: ItemSp, resp: Responsavel[], clientes: Map<string, Cliente>, proc: Map<string, string>, socios: Set<string> | null): Declaracao {
  const f = i.fields;
  const cpf = soDig(f.cpf).padStart(11, "0");
  const cli = clientes.get(cpf);
  const validade = proc.get(cpf) ?? null;
  const sp = situacaoProcuracao(validade);
  const r = num(f.responsavel), c = num(f.conferente);
  return {
    id: i.id, cpf: fmtCpf(cpf), nome: cli?.nome ?? "(sem cadastro)", ano: txt(f.ano), status: normStatus(f.status),
    resultado: txt(f.resultado).toUpperCase(), situacao: txt(f.situacao).toUpperCase(),
    tipo: socios ? (socios.has(cpf) ? "CLIENTE" : "AVULSO") : "",
    responsavelId: r, responsavel: nomeResp(resp, r), conferenteId: c, conferente: nomeResp(resp, c),
    validacao: f.validacao === true, obs: txt(f.obs), qtparc: num(f.qtparc), valordarf: num(f.valordarf),
    risco: txt(f.risco).toUpperCase(), documentos: txt(f.documentos).toUpperCase(), darf: txt(f.darf),
    procuracao: validade, procuracaoOk: sp.ok, procuracaoTexto: sp.texto, clienteAtivo: cli ? cli.ativo : null,
    alteradoPor: txt(f.user), alteradoEm: txt(f.log),
  };
}

/** Tudo o que a tela principal precisa (todas as declarações, de todos os anos). */
export async function carregarSistema(forcar = false) {
  const [itens, resp, cli, proc, soc] = await Promise.all([
    listar("irpf", forcar), responsaveis(), listar("clientes", forcar), listar("procuracoes", forcar), sociosAtivos(),
  ]);
  const clientes = mapaClientes(cli);
  const procs = mapaProcuracoes(proc);
  const declaracoes = itens.map((i) => paraDeclaracao(i, resp, clientes, procs, soc?.cpfs ?? null));
  const anos = Array.from(new Set(declaracoes.map((d) => d.ano).filter((a) => /^\d{4}$/.test(a)))).sort().reverse();
  const comDeclaracao = new Set(declaracoes.map((d) => soDig(d.cpf)));
  const listaClientes = Array.from(clientes.values()).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  return {
    declaracoes, anos, responsaveis: resp, clientes: listaClientes,
    clientesSemDeclaracao: listaClientes.filter((c) => !comDeclaracao.has(soDig(c.cpf))).length,
    questor: !!soc,
  };
}

async function recibos(cpf: string) {
  const { data } = await db().from("irpf_recibos").select("ano, recibo").eq("cpf", fmtCpf(cpf)).order("ano", { ascending: false });
  return (data ?? []) as { ano: string; recibo: string }[];
}

/** Ficha completa de um CPF. */
export async function carregarFicha(cpfRaw: string) {
  const cpf = soDig(cpfRaw).padStart(11, "0");
  const [sis, apl, ori, logs, gov, b3, proc, rec] = await Promise.all([
    carregarSistema(), listar("aplicacoes"), listar("origens"), listar("logs"), listar("govbr"), listar("senhaB3"), listar("procuracoes"), recibos(cpf),
  ]);
  const mesmo = (v: unknown) => soDig(v).padStart(11, "0") === cpf;
  const cliente = sis.clientes.find((c) => soDig(c.cpf) === cpf) ?? null;
  const declaracoes = sis.declaracoes.filter((d) => soDig(d.cpf) === cpf).sort((a, b) => b.ano.localeCompare(a.ano));
  const aplicacoes = apl.filter((i) => mesmo(i.fields.cpf)).map((i) => ({
    id: i.id, ano: txt(i.fields.ano) || txt(i.fields.Title),
    valores: Object.fromEntries(CAMPOS_APLICACOES.map(([k]) => [k, Number(i.fields[k] ?? 0) || 0])) as unknown as Aplicacoes,
  }));
  const origens = ori.filter((i) => mesmo(i.fields.cpf)).map((i) => ({
    id: i.id, ano: /^\d{4}$/.test(txt(i.fields.Title)) ? txt(i.fields.Title) : "",
    valores: Object.fromEntries(CAMPOS_ORIGENS.map(([k]) => [k, Number(i.fields[k] ?? 0) || 0])) as unknown as Origens,
  }));
  const linha = logs.filter((i) => mesmo(i.fields.cpf)).map((i) => ({
    ano: txt(i.fields.ano), evento: txt(i.fields.evento), valor: txt(i.fields.valor), data: txt(i.fields.data),
    responsavel: nomeResp(sis.responsaveis, num(i.fields.responsavel)),
  }));
  const procuracoes = proc.filter((i) => mesmo(i.fields.cpf)).map((i) => ({ id: i.id, validade: data10(i.fields.validade) }));
  return {
    cpf: fmtCpf(cpf), cliente, declaracoes, aplicacoes, origens, linhaDoTempo: linha, recibos: rec, procuracoes,
    responsaveis: sis.responsaveis,
    senhas: {
      govbr: gov.some((i) => mesmo(i.fields.cpf) && txt(i.fields.senha)),
      b3: b3.some((i) => mesmo(i.fields.Title) && txt(i.fields.senha)),
    },
  };
}

// ---------------------------------------------------------------- gravações

const agora = () => new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
const quem = (email: string) => email.split("@")[0];

async function registrarLog(cpf: string, ano: string, responsavel: number | null, evento: string, valor: string) {
  // O log é apoio: se a lista recusar, a gravação principal continua valendo.
  await criar("logs", { Title: fmtCpf(cpf), cpf: fmtCpf(cpf), ano, responsavel, evento, valor, data: agora() }).catch(() => undefined);
}

const CAMPOS_DECLARACAO = ["status", "resultado", "situacao", "risco", "documentos", "obs", "qtparc", "valordarf", "darf", "validacao", "responsavel", "conferente"] as const;

export async function atualizarDeclaracao(id: string, campos: Record<string, unknown>, email: string) {
  const itens = await listar("irpf");
  const atual = itens.find((i) => i.id === id);
  if (!atual) throw new Error("Declaração não encontrada (pode ter sido apagada no SharePoint).");
  const f: Record<string, unknown> = {};
  for (const k of CAMPOS_DECLARACAO) if (k in campos) f[k] = campos[k] === "" ? null : campos[k];
  if (!Object.keys(f).length) throw new Error("Nada para gravar.");
  f.user = quem(email);
  f.log = agora();
  await atualizar("irpf", id, f);
  const cpf = soDig(atual.fields.cpf), ano = txt(atual.fields.ano);
  const resp = num(f.responsavel ?? atual.fields.responsavel);
  if ("status" in f && normStatus(f.status) !== normStatus(atual.fields.status)) await registrarLog(cpf, ano, resp, "STATUS", String(f.status));
  if ("responsavel" in f && num(f.responsavel) !== num(atual.fields.responsavel)) await registrarLog(cpf, ano, resp, "RESPONSÁVEL", String(f.responsavel ?? ""));
}

export async function novaDeclaracao(cpfRaw: string, ano: string, responsavel: number | null, email: string) {
  const cpf = soDig(cpfRaw);
  if (cpf.length !== 11) throw new Error("CPF inválido.");
  if (!/^\d{4}$/.test(ano)) throw new Error("Ano inválido.");
  const sis = await carregarSistema(true);
  const cli = sis.clientes.find((c) => soDig(c.cpf) === cpf);
  if (!cli) throw new Error("Cadastre o cliente antes de abrir a declaração.");
  if (sis.declaracoes.some((d) => soDig(d.cpf) === cpf && d.ano === ano)) throw new Error(`${cli.nome} já tem declaração de ${ano}.`);
  const item = await criar("irpf", {
    Title: fmtCpf(cpf), cpf: fmtCpf(cpf), ano, status: "NÃO INICIADO", documentos: "SOLICITADO",
    responsavel, user: quem(email), log: agora(),
  });
  await registrarLog(cpf, ano, responsavel, "CRIADA", "NÃO INICIADO");
  let pasta: { webUrl: string; criada: boolean } | null = null;
  let avisoPasta = "";
  try { pasta = await garantirPastaCliente(ano, cli.nome); }
  catch (e) { avisoPasta = e instanceof Error ? e.message : "Falha ao criar a pasta."; }
  return { id: item.id, pasta: pasta?.webUrl ?? null, avisoPasta };
}

export async function salvarCliente(c: { id?: string; cpf: string; nome: string; nascimento?: string | null; tel?: string; email?: string; ativo?: boolean; obs?: string }) {
  const cpf = soDig(c.cpf);
  if (cpf.length !== 11) throw new Error("CPF inválido.");
  if (!c.nome?.trim()) throw new Error("Informe o nome.");
  const campos = {
    Title: c.nome.trim().toUpperCase(), Nome: c.nome.trim().toUpperCase(), CPF: fmtCpf(cpf),
    datanascimento: c.nascimento ? `${c.nascimento}T12:00:00Z` : null, tel: c.tel ?? "", email: c.email ?? "",
    ativo: c.ativo !== false, obs_cliente: c.obs ?? "",
  };
  const existentes = await listar("clientes", true);
  const mesmoCpf = existentes.find((i) => soDig(i.fields.CPF) === cpf);
  if (c.id || mesmoCpf) { await atualizar("clientes", c.id ?? mesmoCpf!.id, campos); return { id: c.id ?? mesmoCpf!.id }; }
  const r = await criar("clientes", campos);
  return { id: r.id };
}

export async function salvarVariacao(cpfRaw: string, ano: string, origens: Partial<Origens>, aplicacoes: Partial<Aplicacoes>) {
  const cpf = soDig(cpfRaw);
  if (!/^\d{4}$/.test(ano)) throw new Error("Ano inválido.");
  const limpa = (o: Record<string, unknown>, chaves: string[]) => Object.fromEntries(chaves.map((k) => [k, Number(o[k] ?? 0) || 0]));
  const vO = limpa(origens, CAMPOS_ORIGENS.map(([k]) => k));
  const vA = limpa(aplicacoes, CAMPOS_APLICACOES.map(([k]) => k));
  const [apl, ori] = await Promise.all([listar("aplicacoes", true), listar("origens", true)]);
  const mesmo = (v: unknown) => soDig(v) === cpf;
  const a = apl.find((i) => mesmo(i.fields.cpf) && (txt(i.fields.ano) || txt(i.fields.Title)) === ano);
  if (a) await atualizar("aplicacoes", a.id, vA);
  else await criar("aplicacoes", { Title: ano, ano, cpf: fmtCpf(cpf), ...vA });
  const doCpf = ori.filter((i) => mesmo(i.fields.cpf));
  const o = doCpf.find((i) => txt(i.fields.Title) === ano) ?? (doCpf.length === 1 && !/^\d{4}$/.test(txt(doCpf[0].fields.Title)) ? doCpf[0] : undefined);
  if (o) await atualizar("origens", o.id, { Title: ano, ...vO });
  else await criar("origens", { Title: ano, cpf: fmtCpf(cpf), ...vO });
}

/** gov.br e B3: ATUALIZA quando o CPF já existe (o Access tentava inserir de novo → erro 3899 da Carolina). */
export async function salvarSenha(tipo: "govbr" | "b3", cpfRaw: string, senha: string, email: string) {
  const cpf = soDig(cpfRaw);
  if (cpf.length !== 11) throw new Error("CPF inválido.");
  if (!senha) throw new Error("Informe a senha.");
  if (tipo === "govbr") {
    const itens = await listar("govbr", true);
    const ex = itens.find((i) => soDig(i.fields.cpf) === cpf);
    if (ex) await atualizar("govbr", ex.id, { senha });
    else await criar("govbr", { Title: fmtCpf(cpf), cpf: fmtCpf(cpf), senha });
  } else {
    const itens = await listar("senhaB3", true);
    const ex = itens.find((i) => soDig(i.fields.Title) === cpf);
    if (ex) await atualizar("senhaB3", ex.id, { senha });
    else await criar("senhaB3", { Title: fmtCpf(cpf), senha });
  }
  await db().from("irpf_senhas_log").insert({ cpf: fmtCpf(cpf), tipo, acao: "alterou", por: email }).then(() => undefined, () => undefined);
}

/** Mostra a senha e registra quem viu. */
export async function revelarSenha(tipo: "govbr" | "b3", cpfRaw: string, email: string): Promise<string> {
  const cpf = soDig(cpfRaw);
  const itens = await listar(tipo === "govbr" ? "govbr" : "senhaB3", true);
  const ex = itens.find((i) => soDig(tipo === "govbr" ? i.fields.cpf : i.fields.Title) === cpf);
  const senha = txt(ex?.fields.senha);
  if (!senha) throw new Error("Sem senha cadastrada.");
  const { error } = await db().from("irpf_senhas_log").insert({ cpf: fmtCpf(cpf), tipo, acao: "visualizou", por: email });
  if (error) throw new Error("Não consegui registrar a visualização; a senha não foi mostrada.");
  return senha;
}

export async function salvarProcuracao(cpfRaw: string, validade: string) {
  const cpf = soDig(cpfRaw);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(validade)) throw new Error("Validade inválida.");
  const itens = await listar("procuracoes", true);
  const ex = itens.filter((i) => soDig(i.fields.cpf) === cpf);
  if (ex.length) await atualizar("procuracoes", ex[0].id, { validade: `${validade}T12:00:00Z` });
  else await criar("procuracoes", { Title: fmtCpf(cpf), cpf: fmtCpf(cpf), validade: `${validade}T12:00:00Z` });
}

export async function transferir(ids: string[], novo: number, email: string) {
  if (!ids.length) throw new Error("Selecione ao menos uma declaração.");
  let ok = 0;
  const falhas: string[] = [];
  for (const id of ids) {
    try { await atualizarDeclaracao(id, { responsavel: novo }, email); ok++; }
    catch (e) { falhas.push(`${id}: ${e instanceof Error ? e.message : "erro"}`); }
  }
  return { ok, falhas };
}

export async function salvarRecibo(cpfRaw: string, ano: string, recibo: string) {
  const cpf = fmtCpf(cpfRaw);
  if (!/^\d{4}$/.test(ano)) throw new Error("Ano inválido.");
  const { error } = await db().from("irpf_recibos").upsert({ cpf, ano, recibo: recibo.trim() }, { onConflict: "cpf,ano" });
  if (error) throw new Error(error.message);
}

export async function abrirPasta(cpfRaw: string, ano: string) {
  const cpf = soDig(cpfRaw);
  const sis = await carregarSistema();
  const cli = sis.clientes.find((c) => soDig(c.cpf) === cpf);
  if (!cli) throw new Error("Cliente sem cadastro.");
  return garantirPastaCliente(ano, cli.nome);
}

/** Sócios ativos no Questor que não estão cadastrados no IRPF (consulta ClientesFaltantes). */
export async function sociosSemIrpf() {
  const soc = await sociosAtivos();
  if (!soc) throw new Error("Questor indisponível: não dá para cruzar os sócios agora.");
  const clientes = mapaClientes(await listar("clientes"));
  const fora = new Set([725, 893, 128]);
  const vistos = new Set<string>();
  return soc.lista
    .filter((s) => s.codigo < 2000 && !fora.has(s.codigo) && !clientes.has(s.cpf.padStart(11, "0")))
    .filter((s) => (vistos.has(s.cpf + s.codigo) ? false : (vistos.add(s.cpf + s.codigo), true)))
    .map((s) => ({ ...s, cpf: fmtCpf(s.cpf) }))
    .sort((a, b) => a.empresa.localeCompare(b.empresa, "pt-BR") || a.nome.localeCompare(b.nome, "pt-BR"));
}

/** O.S. do IRPF na lista osfinanceiro (o mesmo registro que o Access gravava para o Financeiro). */
export async function gerarOS(o: { cpf: string; servicos: { descricao: string; qtd: number; valor: number }[]; obs?: string }, email: string) {
  const cpf = soDig(o.cpf);
  const sis = await carregarSistema();
  const cli = sis.clientes.find((c) => soDig(c.cpf) === cpf);
  if (!cli) throw new Error("Cliente sem cadastro.");
  const serv = o.servicos.filter((s) => s.descricao?.trim() && s.valor > 0).slice(0, 4);
  if (!serv.length) throw new Error("Informe ao menos um serviço com valor.");
  const itens = await listar("osfinanceiro", true);
  const codigo = itens.reduce((m, i) => Math.max(m, Number(i.fields.codigo ?? 0) || 0), 0) + 1;
  const campos: Record<string, unknown> = {
    Title: `IRPF ${cli.nome}`, data: new Date().toISOString(), datainicio: new Date().toISOString(), codigo, tipo: "IRPF",
    razao: cli.nome, cnpj: fmtCpf(cpf), email: cli.email, celular: cli.tel, usuario: quem(email), obsgerais: o.obs ?? "",
  };
  let total = 0;
  serv.forEach((s, i) => {
    const t = Math.round(s.qtd * s.valor * 100) / 100;
    total += t;
    campos[`Serviço${i + 1}`] = s.descricao.trim();
    campos[`qtd${i + 1}`] = s.qtd;
    campos[`vlr${i + 1}`] = s.valor;
    campos[`ValorServ${i + 1}`] = t;
  });
  campos.ValorTT = Math.round(total * 100) / 100;
  const r = await criar("osfinanceiro", campos);
  return { id: r.id, codigo, total: campos.ValorTT };
}

export async function listarOS() {
  return (await listar("osfinanceiro")).filter((i) => txt(i.fields.tipo).toUpperCase() === "IRPF" || soDig(i.fields.cnpj).length === 11)
    .map((i) => ({
      id: i.id, codigo: num(i.fields.codigo), data: data10(i.fields.data), nome: txt(i.fields.razao), cpf: txt(i.fields.cnpj),
      total: num(i.fields.ValorTT), usuario: txt(i.fields.usuario),
      servicos: [1, 2, 3, 4].map((k) => txt(i.fields[`Serviço${k}`])).filter(Boolean),
    })).sort((a, b) => (b.data ?? "").localeCompare(a.data ?? ""));
}
