import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getCurrentUser } from "@/lib/societario/supabase-server";
import { obterNivelAcesso, podeAcessarApp } from "@/lib/acesso";

// Grupos dos clientes (CRM do Questor Zen), importados de planilha: documento;grupo.
export const dynamic = "force-dynamic";
const APP = "Controle de Inadimplentes";

function db() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
}
async function quem(): Promise<string | null> {
  const u = await getCurrentUser().catch(() => null);
  if (!u?.email) return null;
  return podeAcessarApp(await obterNivelAcesso(u.email), "financeiro", APP) ? u.email.toLowerCase() : null;
}

/** GET — { grupos: { [documento]: string[] }, importado_em } */
export async function GET() {
  if (!(await quem())) return NextResponse.json({ error: "Sem acesso ao Financeiro." }, { status: 403 });
  const mapa: Record<string, string[]> = {};
  let ultimo: string | null = null;
  for (let de = 0; ; de += 1000) {
    const { data, error } = await db().from("fin_cliente_grupos").select("documento,grupo,importado_em").range(de, de + 999);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    for (const r of data ?? []) { (mapa[r.documento] ??= []).push(r.grupo); if (!ultimo || r.importado_em > ultimo) ultimo = r.importado_em; }
    if ((data ?? []).length < 1000) break;
  }
  return NextResponse.json({ grupos: mapa, importado_em: ultimo });
}

/** POST — texto CSV (documento;grupo por linha, cabeçalho opcional). Substitui tudo. */
export async function POST(req: Request) {
  const email = await quem();
  if (!email) return NextResponse.json({ error: "Sem acesso ao Financeiro." }, { status: 403 });
  const texto = await req.text();
  const linhas = new Map<string, { documento: string; grupo: string }>();
  for (const l of texto.replace(/^﻿/, "").split(/\r?\n/)) {
    const [d, ...g] = l.split(/[;\t]/);
    const documento = (d ?? "").replace(/\D/g, ""), grupo = g.join(" ").replace(/^"|"$/g, "").trim().slice(0, 120);
    if (![11, 14].includes(documento.length) || !grupo) continue;
    linhas.set(`${documento}|${grupo}`, { documento, grupo });
  }
  if (!linhas.size) return NextResponse.json({ error: "Nenhuma linha válida (esperado: CNPJ/CPF;Grupo)." }, { status: 400 });
  const sb = db();
  // Só substitui o que veio de planilha: grupos criados à mão no Núcleo ficam.
  const del = await sb.from("fin_cliente_grupos").delete().neq("origem", "manual");
  if (del.error) return NextResponse.json({ error: del.error.message }, { status: 500 });
  const manuais = new Set<string>();
  for (let de = 0; ; de += 1000) {
    const { data } = await sb.from("fin_cliente_grupos").select("documento,grupo").eq("origem", "manual").range(de, de + 999);
    for (const r of data ?? []) manuais.add(`${r.documento}|${r.grupo}`);
    if ((data ?? []).length < 1000) break;
  }
  const todas = [...linhas.entries()].filter(([k]) => !manuais.has(k)).map(([, x]) => ({ ...x, importado_por: email }));
  for (let i = 0; i < todas.length; i += 1000) {
    const { error } = await sb.from("fin_cliente_grupos").insert(todas.slice(i, i + 1000));
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, linhas: todas.length, grupos: new Set(todas.map((x) => x.grupo)).size });
}

/** PUT { documento, grupo } — adiciona a empresa ao grupo (cria o grupo se for novo). */
export async function PUT(req: Request) {
  const email = await quem();
  if (!email) return NextResponse.json({ error: "Sem acesso ao Financeiro." }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as { documento?: string; grupo?: string };
  const documento = String(b.documento ?? "").replace(/\D/g, ""), grupo = String(b.grupo ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  if (![11, 14].includes(documento.length)) return NextResponse.json({ error: "CNPJ/CPF inválido." }, { status: 400 });
  if (!grupo) return NextResponse.json({ error: "Informe o nome do grupo." }, { status: 400 });
  const { error } = await db().from("fin_cliente_grupos").upsert({ documento, grupo, origem: "manual", importado_por: email, importado_em: new Date().toISOString() }, { onConflict: "documento,grupo" });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

/** DELETE { documento, grupo } — tira a empresa do grupo. */
export async function DELETE(req: Request) {
  const email = await quem();
  if (!email) return NextResponse.json({ error: "Sem acesso ao Financeiro." }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as { documento?: string; grupo?: string };
  const documento = String(b.documento ?? "").replace(/\D/g, ""), grupo = String(b.grupo ?? "").trim();
  if (!documento || !grupo) return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  const { error } = await db().from("fin_cliente_grupos").delete().eq("documento", documento).eq("grupo", grupo);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
