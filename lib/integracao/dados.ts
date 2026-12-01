// Integração (onboarding de clientes) — acesso a dados (SERVIDOR, service role).
//
// Tabelas: integ_integracao, integ_checklist, integ_crm, integ_modelo_item
// (migration supabase/migrations/20261201_integracao_clientes.sql).
// O checklist tem origem/id_externo por item, preparado para sincronizar com
// o Tareffa no futuro (ainda não implementado).

import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getCurrentUser } from "@/lib/societario/supabase-server";
import { obterNivelAcesso, podeAcessarApp } from "@/lib/acesso";
import { proximoValor } from "./pontuacao";
import { buscarParalegal, dadosParalegal } from "./paralegal";
import { soDigitos } from "./paralegal-mapa";

export const MODULO_ID = "integracao";
export const APP_NOME = "Painel de Integração";

export const TIPOS = ["abertura", "troca", "reenquadramento", "reintegracao", "saida", "prospeccao"] as const;
export const STATUS = ["concluida", "emergencia", "acomodacao", "manutencao"] as const;
export const CATEGORIAS_CRM = ["expectativas", "tratativas", "reunioes", "comunicacao"] as const;

export function db(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase não configurado no servidor.");
  return createClient(url, key, {
    auth: { persistSession: false },
    global: { fetch: (e, init) => fetch(e, { ...init, cache: "no-store" }) },
  });
}

export async function exigirAcessoIntegracao(): Promise<{ email: string } | NextResponse> {
  const user = await getCurrentUser().catch(() => null);
  const email = user?.email ?? null;
  const nivel = await obterNivelAcesso(email);
  if (!email || !podeAcessarApp(nivel, MODULO_ID, APP_NOME)) {
    return NextResponse.json({ error: "Acesso restrito ao módulo Integração." }, { status: 403 });
  }
  return { email };
}

export async function carregarTudo() {
  const c = db();
  const [integ, check, crm, modelo] = await Promise.all([
    c.from("integ_integracao").select("*").order("data_ref", { ascending: false }).order("id", { ascending: false }),
    c.from("integ_checklist").select("id,integracao_id,item_chave,departamento,rotulo,tipo,ordem,valor,origem,id_externo").order("ordem"),
    c.from("integ_crm").select("*").order("data", { ascending: false }),
    c.from("integ_modelo_item").select("*").eq("ativo", true).order("ordem"),
  ]);
  for (const r of [integ, check, crm, modelo]) if (r.error) throw new Error(r.error.message);
  return { integracoes: integ.data, checklist: check.data, crm: crm.data, modelo: modelo.data };
}

const texto = (v: unknown, max = 4000) => (typeof v === "string" ? v.slice(0, max) : null);
const dataOk = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

/** Campos de vínculo com o Paralegal vindos do corpo (ver migration 20261203). */
function vinculo(body: Record<string, unknown>) {
  const os = texto(body.paralegal_os_id, 40)?.trim() || null;
  const cod = texto(body.paralegal_codigo_empresa, 40)?.trim() || null;
  const cnpj = soDigitos(body.paralegal_cnpj) || null;
  return { paralegal_os_id: os, paralegal_codigo_empresa: cod, paralegal_cnpj: cnpj };
}

/** Reflete o status do contrato do Paralegal no item com_contrato (origem = 'paralegal'). */
async function sincronizarContrato(c: SupabaseClient, id: number, status: string | null) {
  const atual = await c.from("integ_checklist").select("id,valor,origem").eq("integracao_id", id).eq("item_chave", "com_contrato").maybeSingle();
  if (atual.error || !atual.data) return;
  if (status) {
    if (atual.data.valor !== status || atual.data.origem !== "paralegal")
      await c.from("integ_checklist").update({ valor: status, origem: "paralegal", atualizado_em: new Date().toISOString(), atualizado_por: "paralegal" }).eq("id", atual.data.id);
  } else if (atual.data.origem === "paralegal") {
    await c.from("integ_checklist").update({ origem: "manual" }).eq("id", atual.data.id);
  }
}

export async function executarAcao(body: Record<string, unknown>, email: string) {
  const c = db();
  const acao = body.acao;
  const id = Number(body.id);

  if (acao === "paralegal_buscar") return buscarParalegal(texto(body.q, 100) ?? "");

  if (acao === "criar") {
    const empresa = texto(body.empresa, 200)?.trim();
    if (!empresa) throw new Error("Informe a empresa.");
    const tipo = TIPOS.includes(body.tipo as never) ? body.tipo : "abertura";
    const { data, error } = await c.from("integ_integracao").insert({
      empresa, tipo, ...vinculo(body), data_ref: dataOk(body.data_ref) ?? new Date().toISOString().slice(0, 10),
      criado_por: email, atualizado_por: email,
    }).select("id").single();
    if (error) throw new Error(error.message);
    const modelo = await c.from("integ_modelo_item").select("*").eq("ativo", true);
    if (modelo.error) throw new Error(modelo.error.message);
    if (modelo.data.length) {
      const r = await c.from("integ_checklist").insert(modelo.data.map((m) => ({
        integracao_id: data.id, item_chave: m.chave, departamento: m.departamento, rotulo: m.rotulo,
        tipo: m.tipo, ordem: m.ordem, valor: m.tipo === "contrato" ? "em_andamento" : "pend", atualizado_por: email,
      })));
      if (r.error) throw new Error(r.error.message);
    }
    return { id: data.id };
  }

  if (!Number.isFinite(id) || id <= 0) throw new Error("Integração inválida.");

  if (acao === "salvar") {
    const p: Record<string, unknown> = { atualizado_em: new Date().toISOString(), atualizado_por: email };
    if (typeof body.empresa === "string" && body.empresa.trim()) p.empresa = body.empresa.trim().slice(0, 200);
    if (TIPOS.includes(body.tipo as never)) p.tipo = body.tipo;
    if (STATUS.includes(body.status as never)) p.status = body.status;
    if (dataOk(body.data_ref)) p.data_ref = body.data_ref;
    if ("vencimento" in body) p.vencimento = dataOk(body.vencimento);
    for (const k of ["empresa_dados", "externa"]) if (body[k] && typeof body[k] === "object" && !Array.isArray(body[k])) p[k] = body[k];
    if (Array.isArray(body.servicos)) p.servicos = body.servicos;
    const { error } = await c.from("integ_integracao").update(p).eq("id", id);
    if (error) throw new Error(error.message);
    return { ok: true };
  }

  if (acao === "vincular") {
    const v = vinculo(body);
    if (!v.paralegal_os_id && !v.paralegal_codigo_empresa && !v.paralegal_cnpj) throw new Error("Escolha a OS/empresa do Paralegal.");
    const { error } = await c.from("integ_integracao").update({ ...v, atualizado_em: new Date().toISOString(), atualizado_por: email }).eq("id", id);
    if (error) throw new Error(error.message);
    return { ok: true };
  }

  if (acao === "desvincular") {
    const { error } = await c.from("integ_integracao").update({ paralegal_os_id: null, paralegal_codigo_empresa: null, paralegal_cnpj: null, atualizado_em: new Date().toISOString(), atualizado_por: email }).eq("id", id);
    if (error) throw new Error(error.message);
    await sincronizarContrato(c, id, null);
    return { ok: true };
  }

  if (acao === "paralegal") {
    const r = await c.from("integ_integracao").select("paralegal_os_id,paralegal_codigo_empresa,paralegal_cnpj").eq("id", id).single();
    if (r.error) throw new Error(r.error.message);
    if (!r.data.paralegal_os_id && !r.data.paralegal_codigo_empresa && !r.data.paralegal_cnpj) return { vinculado: false };
    const d = await dadosParalegal(r.data);
    await sincronizarContrato(c, id, d.contrato?.status ?? null);
    return { vinculado: true, ...d };
  }

  if (acao === "excluir") {
    const { error } = await c.from("integ_integracao").delete().eq("id", id);
    if (error) throw new Error(error.message);
    return { ok: true };
  }

  if (acao === "checklist") {
    const itemId = Number(body.item_id);
    const atual = await c.from("integ_checklist").select("tipo,valor,origem").eq("id", itemId).eq("integracao_id", id).single();
    if (atual.error) throw new Error(atual.error.message);
    if (atual.data.origem === "paralegal") throw new Error("Este item vem do Paralegal. Para corrigir, altere no Paralegal.");
    const valor = typeof body.valor === "string" ? body.valor : proximoValor(atual.data.tipo, atual.data.valor);
    const { error } = await c.from("integ_checklist").update({ valor, atualizado_em: new Date().toISOString(), atualizado_por: email })
      .eq("id", itemId).eq("integracao_id", id);
    if (error) throw new Error(error.message);
    return { ok: true, valor };
  }

  if (acao === "crm_add") {
    const descricao = texto(body.descricao)?.trim();
    if (!descricao) throw new Error("Escreva a descrição.");
    const categoria = CATEGORIAS_CRM.includes(body.categoria as never) ? body.categoria : "tratativas";
    const { error } = await c.from("integ_crm").insert({
      integracao_id: id, categoria, descricao, data: dataOk(body.data) ?? new Date().toISOString().slice(0, 10), criado_por: email,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  }

  if (acao === "crm_del") {
    const { error } = await c.from("integ_crm").delete().eq("id", Number(body.crm_id)).eq("integracao_id", id);
    if (error) throw new Error(error.message);
    return { ok: true };
  }

  throw new Error("Ação desconhecida.");
}
