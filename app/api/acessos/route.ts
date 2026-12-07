import { NextResponse } from "next/server";
import { db } from "@/lib/novidades";
import { getCurrentUser } from "@/lib/societario/supabase-server";
import { obterNivelAcesso } from "@/lib/acesso";
import { getModule } from "@/lib/modules";

export const dynamic = "force-dynamic";

// Uso do Núcleo: cada tela aberta grava uma linha em nucleo_acessos.
// Só T.I. e Diretoria (acessoTotal) leem o resumo.

/** POST { modulo, app?, path } — registra a abertura de uma tela (pessoa logada). */
export async function POST(req: Request) {
  const user = await getCurrentUser().catch(() => null);
  const email = user?.email?.toLowerCase();
  if (!email) return NextResponse.json({ ok: false }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as { modulo?: string; app?: string; path?: string };
  const modulo = String(b.modulo ?? "").slice(0, 40);
  if (!modulo || !getModule(modulo)) return NextResponse.json({ ok: false }, { status: 400 });
  const app = b.app ? String(b.app).slice(0, 80) : null;
  const path = String(b.path ?? "").slice(0, 200);
  const { error } = await db().from("nucleo_acessos").insert({ email, modulo, app, path });
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

type Linha = { email: string; modulo: string; app: string | null; criado_em: string };

/** GET ?dias=30 — ranking de módulos, submódulos e pessoas (só T.I./Diretoria). */
export async function GET(req: Request) {
  const user = await getCurrentUser().catch(() => null);
  const nivel = await obterNivelAcesso(user?.email);
  if (!nivel.acessoTotal) return NextResponse.json({ error: "Só T.I. e Diretoria." }, { status: 403 });
  const dias = Math.min(365, Math.max(1, Number(new URL(req.url).searchParams.get("dias")) || 30));
  const desde = new Date(Date.now() - dias * 86400000).toISOString();

  const linhas: Linha[] = [];
  for (let de = 0; de < 50000; de += 1000) {
    const { data, error } = await db().from("nucleo_acessos").select("email,modulo,app,criado_em")
      .gte("criado_em", desde).order("criado_em", { ascending: false }).range(de, de + 999);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    linhas.push(...((data ?? []) as Linha[]));
    if (!data || data.length < 1000) break;
  }

  const conta = <K extends string>(chave: (l: Linha) => K | null) => {
    const m = new Map<K, { acessos: number; pessoas: Set<string> }>();
    for (const l of linhas) {
      const k = chave(l); if (!k) continue;
      const v = m.get(k) ?? { acessos: 0, pessoas: new Set<string>() };
      v.acessos++; v.pessoas.add(l.email); m.set(k, v);
    }
    return [...m.entries()].map(([k, v]) => ({ chave: k, acessos: v.acessos, pessoas: v.pessoas.size }))
      .sort((a, b) => b.acessos - a.acessos);
  };

  const modulos = conta((l) => l.modulo).map((r) => ({ ...r, nome: getModule(r.chave)?.name ?? r.chave }));
  const apps = conta((l) => (l.app ? `${l.modulo}|${l.app}` : null)).map((r) => {
    const [mod, app] = r.chave.split("|");
    return { ...r, modulo: getModule(mod)?.name ?? mod, app };
  });
  const pessoas = conta((l) => l.email).map((r) => ({ email: r.chave, acessos: r.acessos }));
  const porDia = conta((l) => l.criado_em.slice(0, 10)).sort((a, b) => a.chave.localeCompare(b.chave))
    .map((r) => ({ dia: r.chave, acessos: r.acessos, pessoas: r.pessoas }));

  return NextResponse.json({ dias, total: linhas.length, pessoasUnicas: pessoas.length, modulos, apps: apps.slice(0, 40), pessoas: pessoas.slice(0, 40), porDia });
}
