// IRPF — acesso às listas do SharePoint do site "IRPF PhD Contábil" (SERVIDOR).
//
// Etapa 1 da migração do IRPF_Sistema.accdb: o Access é só a tela; os dados
// vivem em 10 listas do SharePoint. O Núcleo lê e grava nessas MESMAS listas,
// então o histórico aparece como está e o Access pode seguir em paralelo
// enquanto a T.I. testa. Nada aqui é importado em componente client.
import { obterCredenciaisParalegalMS, tokenParalegalGraph } from "../paralegal/msconfig";
import { obterCredenciaisMS, tokenGraph } from "../pessoas/msconfig";

const GRAPH = "https://graph.microsoft.com/v1.0";

export const IRPF_SITE_ID = process.env.IRPF_SP_SITE_ID
  ?? "phdcontabil.sharepoint.com,7f4bff89-dda8-46a4-bd61-29c2dc80002b,3a53f05e-9e4a-41e3-aecb-156a4c6a3f9d";

/** Ids das listas (lidos do cache do Access). O nome também funciona no Graph, o id é mais estável. */
export const LISTAS = {
  irpf: "DF6BD54E-242C-4E12-8016-6C918929AB6A",
  clientes: "7FDB40E9-7BD0-495B-B781-794AC63628A6",
  govbr: "EB3E4251-CD55-414F-9E9D-B04767A8F8EA",
  senhaB3: "E8187E80-87B9-435C-A1CA-A8590CAF96FC",
  procuracoes: "A2A799D6-46BA-49EB-9769-57FF6507E127",
  aplicacoes: "30612A73-E260-4791-A3EB-DAF535653725",
  origens: "3D57B1C3-A304-480A-BD64-1AC5A7364851",
  logs: "8DE1DC07-9DF0-453A-809B-CA23ABAF35F5",
  osfinanceiro: "A10E5F14-700E-4ED0-B75E-1F08414CF9E1",
  responsavel: "EDB02028-7A80-447F-9B41-C12E80518DF4",
} as const;
export type NomeLista = keyof typeof LISTAS;

export class IrpfSpErro extends Error {
  status: number;
  constructor(mensagem: string, status: number) { super(mensagem); this.status = status; }
}

function amigavel(status: number, corpo: string): string {
  if (status === 401) return "Credencial do Microsoft 365 inválida ou expirada.";
  if (status === 403) return "O aplicativo do Núcleo não tem permissão no site IRPF do SharePoint (falta Sites.ReadWrite.All).";
  if (status === 404) return "Lista, item ou pasta não encontrada no site IRPF do SharePoint.";
  if (status === 429) return "Muitas consultas ao SharePoint em pouco tempo. Tente de novo em instantes.";
  return `Erro ${status} no SharePoint: ${corpo.slice(0, 200)}`;
}

// Duas credenciais de aplicação existem no Núcleo (Paralegal e Pessoas). Usa a
// primeira que consegue abrir o site do IRPF e guarda a escolha.
let credOk: { fonte: "paralegal" | "pessoas"; em: number } | null = null;
let tokenCache: { token: string; ate: number; fonte: string } | null = null;

async function tokenDe(fonte: "paralegal" | "pessoas"): Promise<string | null> {
  if (tokenCache && tokenCache.fonte === fonte && tokenCache.ate > Date.now()) return tokenCache.token;
  const t = fonte === "paralegal"
    ? await obterCredenciaisParalegalMS().then((c) => (c.origem === "ausente" ? null : tokenParalegalGraph(c)))
    : await obterCredenciaisMS().then((c) => (c.origem === "ausente" ? null : tokenGraph(c)));
  if (t) tokenCache = { token: t, ate: Date.now() + 40 * 60 * 1000, fonte };
  return t;
}

async function obterToken(): Promise<string> {
  if (credOk && Date.now() - credOk.em < 60 * 60 * 1000) {
    const t = await tokenDe(credOk.fonte);
    if (t) return t;
  }
  for (const fonte of ["paralegal", "pessoas"] as const) {
    const t = await tokenDe(fonte);
    if (!t) continue;
    const r = await fetch(`${GRAPH}/sites/${IRPF_SITE_ID}/lists/${LISTAS.responsavel}?$select=id`, {
      headers: { Authorization: `Bearer ${t}` }, cache: "no-store",
    }).catch(() => null);
    if (r?.ok) { credOk = { fonte, em: Date.now() }; return t; }
  }
  throw new IrpfSpErro("Nenhuma credencial do Microsoft 365 do Núcleo consegue abrir o site IRPF do SharePoint. "
    + "É preciso conceder Sites.ReadWrite.All (Aplicação) ao app do Paralegal ou do Pessoas no Azure.", 403);
}

export async function graph<T>(caminho: string, init?: RequestInit): Promise<T> {
  const token = await obterToken();
  const url = caminho.startsWith("http") ? caminho : `${GRAPH}${caminho}`;
  const r = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init?.headers ?? {}) },
    cache: "no-store",
  });
  if (!r.ok) {
    const corpo = await r.text().catch(() => "");
    throw new IrpfSpErro(amigavel(r.status, corpo), r.status);
  }
  if (r.status === 204) return undefined as T;
  return (await r.json()) as T;
}

export interface ItemSp { id: string; fields: Record<string, unknown> }

// Leitura com cache curto: a tela inteira cabe numa leitura de cada lista.
const cacheLista = new Map<NomeLista, { em: number; itens: ItemSp[] }>();
const TTL = 60 * 1000;

export async function listar(nome: NomeLista, forcar = false): Promise<ItemSp[]> {
  const c = cacheLista.get(nome);
  if (!forcar && c && Date.now() - c.em < TTL) return c.itens;
  const itens: ItemSp[] = [];
  let url: string | null = `${GRAPH}/sites/${IRPF_SITE_ID}/lists/${LISTAS[nome]}/items?$expand=fields&$top=999`;
  while (url) {
    const p: { value?: ItemSp[]; "@odata.nextLink"?: string } = await graph(url);
    for (const i of p.value ?? []) itens.push({ id: i.id, fields: i.fields ?? {} });
    url = p["@odata.nextLink"] ?? null;
  }
  cacheLista.set(nome, { em: Date.now(), itens });
  return itens;
}

export function esquecer(nome: NomeLista) { cacheLista.delete(nome); }

export async function criar(nome: NomeLista, fields: Record<string, unknown>): Promise<ItemSp> {
  const r = await graph<ItemSp>(`/sites/${IRPF_SITE_ID}/lists/${LISTAS[nome]}/items`, {
    method: "POST", body: JSON.stringify({ fields }),
  });
  esquecer(nome);
  return r;
}

export async function atualizar(nome: NomeLista, id: string, fields: Record<string, unknown>): Promise<void> {
  await graph(`/sites/${IRPF_SITE_ID}/lists/${LISTAS[nome]}/items/${encodeURIComponent(id)}/fields`, {
    method: "PATCH", body: JSON.stringify(fields),
  });
  esquecer(nome);
}

// ---------------------------------------------------------------- pastas
// Documentos Compartilhados/Declarações/{ano}/1. Clientes/{NOME}/ com Declaracao e Realizado.

async function driveId(): Promise<string> {
  const d = await graph<{ id: string }>(`/sites/${IRPF_SITE_ID}/drive?$select=id`);
  return d.id;
}

async function garantirFilha(drive: string, paiCaminho: string, nome: string): Promise<{ id: string; webUrl: string }> {
  const caminho = `${paiCaminho}/${nome}`;
  try {
    return await graph<{ id: string; webUrl: string }>(`/drives/${drive}/root:/${encodeURI(caminho)}?$select=id,webUrl`);
  } catch (e) {
    if (!(e instanceof IrpfSpErro) || e.status !== 404) throw e;
  }
  const paiUrl = paiCaminho ? `/drives/${drive}/root:/${encodeURI(paiCaminho)}:/children` : `/drives/${drive}/root/children`;
  return graph<{ id: string; webUrl: string }>(paiUrl, {
    method: "POST",
    body: JSON.stringify({ name: nome, folder: {}, "@microsoft.graph.conflictBehavior": "fail" }),
  }).catch(async (e) => {
    // Corrida: alguém criou entre a consulta e o POST.
    if (e instanceof IrpfSpErro && e.status === 409) {
      return graph<{ id: string; webUrl: string }>(`/drives/${drive}/root:/${encodeURI(caminho)}?$select=id,webUrl`);
    }
    throw e;
  });
}

/** Garante a pasta do cliente no ano (com Declaracao e Realizado) e devolve o link. */
export async function garantirPastaCliente(ano: string, nomeCliente: string): Promise<{ webUrl: string; criada: boolean }> {
  const nome = nomePasta(nomeCliente);
  if (!nome) throw new IrpfSpErro("Cliente sem nome: não dá para criar a pasta.", 400);
  if (!/^\d{4}$/.test(ano)) throw new IrpfSpErro("Ano inválido para a pasta.", 400);
  const drive = await driveId();
  const base = `Declarações/${ano}/1. Clientes`;
  let criada = false;
  try {
    await graph(`/drives/${drive}/root:/${encodeURI(`${base}/${nome}`)}?$select=id`);
  } catch (e) {
    if (!(e instanceof IrpfSpErro) || e.status !== 404) throw e;
    criada = true;
  }
  await garantirFilha(drive, "", "Declarações");
  await garantirFilha(drive, "Declarações", ano);
  await garantirFilha(drive, `Declarações/${ano}`, "1. Clientes");
  const pasta = await garantirFilha(drive, base, nome);
  await garantirFilha(drive, `${base}/${nome}`, "Declaracao");
  await garantirFilha(drive, `${base}/${nome}`, "Realizado");
  return { webUrl: pasta.webUrl, criada };
}

/** Nome da pasta: maiúsculas, sem caracteres que o SharePoint recusa. */
export function nomePasta(nome: string): string {
  return String(nome ?? "").toUpperCase().replace(/["*:<>?/\\|#%]/g, " ").replace(/\s+/g, " ").trim().replace(/\.+$/, "");
}
