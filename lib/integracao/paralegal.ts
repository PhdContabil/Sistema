// Integração × Paralegal — leitura (SERVIDOR). Só lê; nunca grava no Paralegal.
// Usa as mesmas funções das rotas do Paralegal: listarOS/obterOS (SharePoint
// "osfinanceiro"), listarContratos ("ControleContrato") e o cadastro detalhado
// do Questor (getEmpresas / getEmpresaCadastroDetalhado).

import { listarOS, obterOS, type OS } from "@/lib/paralegal/os";
import { listarContratos, type Contrato } from "@/lib/paralegal/contratos";
import { getEmpresas, getEmpresaCadastroDetalhado, hasApiKey } from "@/lib/questor";
import { campo, contratoDaEmpresa, juntar, soDigitos, statusContrato, tipoDaOS } from "./paralegal-mapa";

export const LINK_PARALEGAL = "/m/paralegal/controle";

// Cache curto em memória (a lista de OS/empresas é grande e a busca dispara a cada termo).
const cache = new Map<string, { t: number; v: unknown }>();
async function memo<T>(k: string, fn: () => Promise<T>, ms = 60_000): Promise<T> {
  const c = cache.get(k);
  if (c && Date.now() - c.t < ms) return c.v as T;
  const v = await fn();
  cache.set(k, { t: Date.now(), v });
  return v;
}

export interface ResultadoBusca {
  origem: "os" | "empresa";
  os_id: string | null; codigo_empresa: string | null; cnpj: string; nome: string;
  titulo: string; data: string | null; tipo_sugerido: string | null;
}

export async function buscarParalegal(q: string): Promise<{ itens: ResultadoBusca[]; avisos: string[] }> {
  const termo = q.trim().toLowerCase();
  const dig = soDigitos(q);
  if (termo.length < 2) return { itens: [], avisos: [] };
  const avisos: string[] = [];
  const [os, emps] = await Promise.all([
    memo("os", listarOS).catch((e) => { avisos.push(`OS: ${e instanceof Error ? e.message : "falha"}`); return [] as OS[]; }),
    hasApiKey() ? memo("emp", () => getEmpresas(true).then((r) => r.dados)).catch((e) => { avisos.push(`Questor: ${e instanceof Error ? e.message : "falha"}`); return []; }) : Promise.resolve([]),
  ]);
  const casa = (nome: string, cnpj: string, cod: string, extra = "") =>
    nome.toLowerCase().includes(termo) || extra.toLowerCase().includes(termo) ||
    (dig.length >= 3 && soDigitos(cnpj).includes(dig)) || (cod !== "" && cod === q.trim());
  const itens: ResultadoBusca[] = [];
  for (const o of os) {
    if (!casa(o.razao, o.cnpj, o.questor, o.id)) continue;
    itens.push({ origem: "os", os_id: o.id, codigo_empresa: o.questor || null, cnpj: soDigitos(o.cnpj), nome: o.razao || o.titulo,
      titulo: `OS ${o.id} · ${o.titulo}`, data: o.data, tipo_sugerido: tipoDaOS(o.titulo) });
    if (itens.length >= 30) break;
  }
  for (const e of emps) {
    if (itens.length >= 50) break;
    if (!casa(e.nome ?? "", e.cnpj ?? "", String(e.codigoempresa))) continue;
    itens.push({ origem: "empresa", os_id: null, codigo_empresa: String(e.codigoempresa), cnpj: soDigitos(e.cnpj ?? ""), nome: e.nome ?? "",
      titulo: `Empresa ${e.codigoempresa} (Questor)`, data: null, tipo_sugerido: null });
  }
  return { itens, avisos };
}

export interface DadosParalegal {
  link: string;
  avisos: string[];
  os: { id: string; titulo: string; data: string | null; usuario: string } | null;
  empresa: Record<string, string>; // razao_social, cnpj, endereco, telefone, atividades, grupo, indicado_por
  origem: Record<string, string>;   // campo -> "tabela.coluna" de onde veio
  servicos: { nome: string; valor: number | null }[] | null;
  total: number | null;
  contrato: { id: string; status: string; dataEmissao: string | null; dataAssinado: string | null } | null;
}

export async function dadosParalegal(v: { paralegal_os_id: string | null; paralegal_codigo_empresa: string | null; paralegal_cnpj: string | null }): Promise<DadosParalegal> {
  const avisos: string[] = [];
  const empresa: Record<string, string> = {};
  const origem: Record<string, string> = {};
  const por = (k: string, val: string, de: string) => { if (val && !empresa[k]) { empresa[k] = val; origem[k] = de; } };

  let os: OS | null = null;
  if (v.paralegal_os_id) os = await obterOS(v.paralegal_os_id).catch((e) => { avisos.push(`OS ${v.paralegal_os_id}: ${e instanceof Error ? e.message : "falha"}`); return null; });
  const codigo = v.paralegal_codigo_empresa || os?.questor || null;
  const cnpj = v.paralegal_cnpj || soDigitos(os?.cnpj) || null;

  let q: Record<string, unknown> | null = null;
  if (codigo && hasApiKey()) q = await memo(`det:${codigo}`, () => getEmpresaCadastroDetalhado(codigo), 300_000).catch((e) => { avisos.push(`Questor: ${e instanceof Error ? e.message : "falha"}`); return null; }) as Record<string, unknown> | null;

  // Questor primeiro (cadastro oficial), OS do Paralegal como complemento.
  por("razao_social", campo(q, "nomeempresa", "nome"), "Questor empresas/cadastro.nomeempresa");
  por("razao_social", os?.razao ?? "", "osfinanceiro.razao");
  por("cnpj", campo(q, "inscrfederal", "cnpj"), "Questor empresas/cadastro.inscrfederal");
  por("cnpj", os?.cnpj ?? "", "osfinanceiro.cnpj");
  if (q) por("endereco", juntar([juntar([campo(q, "tipologradouro"), campo(q, "enderecoestab", "endereco")], " "), campo(q, "numenderestab", "numero"),
    campo(q, "complenderestab", "complemento"), campo(q, "bairroenderestab", "bairro"), juntar([campo(q, "nomemunic", "cidade"), campo(q, "siglaestado", "uf")], "/"),
    campo(q, "cependerestab", "cep")]), "Questor empresas/cadastro (endereço do estabelecimento)");
  if (os) por("endereco", juntar([os.logradouro, os.numero, os.complemento, os.bairro, os.cidade, os.cep]), "osfinanceiro.logradouro/numero/complemento/bairro/cidade/cep");
  if (os) por("telefone", juntar([os.telefone, os.celular], " / "), "osfinanceiro.telefone/celular");
  por("telefone", campo(q, "telefone", "numerofone"), "Questor empresas/cadastro.telefone");
  por("atividades", campo(q, "ativfederal", "atividadefederal", "cnae", "descatividade"), "Questor empresas/cadastro.ativfederal");
  por("grupo", campo(q, "grupoempresa", "nomegrupo", "grupo", "descgrupo"), "Questor empresas/cadastro.grupo");
  por("indicado_por", os?.indicacao ?? "", "osfinanceiro.indicacao");
  if (os) { por("email", os.email, "osfinanceiro.email"); por("contato", os.contato, "osfinanceiro.contato"); }

  let servicos: DadosParalegal["servicos"] = null;
  let total: number | null = null;
  if (os) {
    servicos = os.servicos.map((nome, i) => ({ nome, valor: os!.valoresServ[i] })).filter((s) => s.nome.trim() || s.valor != null);
    total = os.valorTT ?? servicos.reduce((a, s) => a + (Number(s.valor) || 0), 0);
  }

  let contrato: DadosParalegal["contrato"] = null;
  if (codigo || cnpj) {
    const lista = await memo("contratos", listarContratos).catch((e) => { avisos.push(`Contratos: ${e instanceof Error ? e.message : "falha"}`); return [] as Contrato[]; });
    const c = contratoDaEmpresa(lista, codigo, cnpj);
    if (c) contrato = { id: c.id, status: statusContrato(c), dataEmissao: c.dataEmissao, dataAssinado: c.dataAssinado };
  }

  return {
    link: LINK_PARALEGAL, avisos,
    os: os ? { id: os.id, titulo: os.titulo, data: os.data, usuario: os.usuario } : null,
    empresa, origem, servicos, total, contrato,
  };
}
