import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/societario/supabase-server";
import { obterNivelAcesso, podeAcessarApp } from "@/lib/acesso";
import { supabaseAdmin } from "@/lib/societario/supabase";
import { calcularDivergencias, TIPOS } from "@/lib/mei/conferencia-financeiro";

// Conferência MEI x Financeiro. Setor MEI (app "Conferência Financeiro") trata e dá o OK;
// Financeiro (app "Conferência MEI") só lê.
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const APP_MEI = "Sistema MEI"; // a conferência fica dentro do Sistema MEI (tela "Divergências Financeiro")
const APP_FIN = "Conferência MEI";
const SITUACOES = ["pendente", "ajustado", "justificado"];
const competenciaAtual = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 7);

async function quem() {
  const user = await getCurrentUser().catch(() => null);
  const nivel = await obterNivelAcesso(user?.email);
  return {
    email: user?.email?.toLowerCase() ?? "",
    edita: podeAcessarApp(nivel, "mei", APP_MEI),
    le: podeAcessarApp(nivel, "mei", APP_MEI) || podeAcessarApp(nivel, "financeiro", APP_FIN),
  };
}

/** GET ?competencia=AAAA-MM — divergências ao vivo + tratamento + OK da competência. */
export async function GET(req: Request) {
  const u = await quem();
  if (!u.le) return NextResponse.json({ error: "Sem acesso à conferência MEI." }, { status: 403 });
  const comp = new URL(req.url).searchParams.get("competencia") || competenciaAtual();
  if (!/^\d{4}-\d{2}$/.test(comp)) return NextResponse.json({ error: "Competência inválida." }, { status: 400 });
  const db = supabaseAdmin();
  const [{ data: cab }, { data: itens }] = await Promise.all([
    db.from("mei_conf_fin").select("*").eq("competencia", comp).maybeSingle(),
    db.from("mei_conf_fin_itens").select("*").eq("competencia", comp),
  ]);
  // Competência com OK: mostra a foto do momento do OK (não muda mais).
  let divergencias, carteiraAtiva, cobrados;
  if (cab?.ok && cab.snapshot) ({ divergencias, carteiraAtiva, cobrados } = cab.snapshot);
  else {
    try { ({ divergencias, carteiraAtiva, cobrados } = await calcularDivergencias()); }
    catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 }); }
  }
  const trat = new Map((itens ?? []).map((i) => [i.chave, i]));
  return NextResponse.json({
    competencia: comp, edita: u.edita, tipos: TIPOS, carteiraAtiva, cobrados,
    ok: cab?.ok ?? false, ok_por: cab?.ok_por ?? null, ok_em: cab?.ok_em ?? null, obs: cab?.obs ?? null,
    divergencias: (divergencias ?? []).map((d: { chave: string }) => {
      const t = trat.get(d.chave);
      return { ...d, situacao: t?.situacao ?? "pendente", nota: t?.obs ?? null, tratado_por: t?.por ?? null, tratado_em: t?.em ?? null };
    }),
  });
}

/**
 * POST (só setor MEI/T.I./Diretoria):
 * { competencia, chave, situacao, obs }  — trata um item;
 * { competencia, ok: true|false, obs }    — dá (ou retira) o OK da competência.
 */
export async function POST(req: Request) {
  const u = await quem();
  if (!u.edita) return NextResponse.json({ error: "Só o setor MEI trata a conferência." }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as { competencia?: string; chave?: string; situacao?: string; obs?: string; ok?: boolean };
  const comp = String(b.competencia ?? "");
  if (!/^\d{4}-\d{2}$/.test(comp)) return NextResponse.json({ error: "Competência inválida." }, { status: 400 });
  const db = supabaseAdmin();
  const agora = new Date().toISOString();
  const obs = b.obs ? String(b.obs).trim().slice(0, 500) : null;

  if (typeof b.ok === "boolean") {
    if (b.ok) {
      const snap = await calcularDivergencias().catch((e) => e as Error);
      if (snap instanceof Error) return NextResponse.json({ error: snap.message }, { status: 502 });
      const { error } = await db.from("mei_conf_fin").upsert({ competencia: comp, ok: true, ok_por: u.email, ok_em: agora, obs, snapshot: snap, atualizado_em: agora });
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    } else {
      const { error } = await db.from("mei_conf_fin").upsert({ competencia: comp, ok: false, ok_por: null, ok_em: null, snapshot: null, atualizado_em: agora });
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  const chave = String(b.chave ?? "").slice(0, 120);
  const situacao = SITUACOES.includes(String(b.situacao)) ? String(b.situacao) : "pendente";
  if (!chave) return NextResponse.json({ error: "Item inválido." }, { status: 400 });
  const { data: cab } = await db.from("mei_conf_fin").select("ok").eq("competencia", comp).maybeSingle();
  if (cab?.ok) return NextResponse.json({ error: "Competência já tem OK. Retire o OK para alterar." }, { status: 409 });
  const { error } = await db.from("mei_conf_fin_itens").upsert({ competencia: comp, chave, situacao, obs, por: u.email, em: agora });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
