import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getCurrentUser } from "@/lib/societario/supabase-server";
import { obterNivelAcesso, podeAcessarApp } from "@/lib/acesso";

// Histórico do Termo de Confissão de Dívida: cada PDF gerado fica gravado
// (empresas, boletos, acordo, devedor e o texto exato), por empresa.
//   GET ?codigoempresa=N -> termos que incluem a empresa (resumo)
//   GET ?id=N            -> um termo completo (para baixar de novo)
//   POST                 -> grava um termo
export const dynamic = "force-dynamic";
const APP = "Termo de Confissão de Dívida";

function db() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Banco indisponível.");
  return createClient(url, key, { auth: { persistSession: false } });
}

async function autorizado() {
  const user = await getCurrentUser().catch(() => null);
  if (!user?.email) return { erro: NextResponse.json({ error: "Não autenticado." }, { status: 401 }) };
  const nivel = await obterNivelAcesso(user.email);
  if (!podeAcessarApp(nivel, "financeiro", APP)) return { erro: NextResponse.json({ error: "Sem acesso ao Financeiro." }, { status: 403 }) };
  return { email: user.email };
}

export async function GET(req: Request) {
  const a = await autorizado(); if (a.erro) return a.erro;
  const sp = new URL(req.url).searchParams;
  const id = sp.get("id"), cod = sp.get("codigoempresa");
  try {
    if (id && /^\d+$/.test(id)) {
      const { data, error } = await db().from("fin_termo_confissao").select("*").eq("id", Number(id)).maybeSingle();
      if (error) throw error;
      return NextResponse.json({ termo: data });
    }
    if (!cod || !/^\d+$/.test(cod)) return NextResponse.json({ error: "Empresa inválida." }, { status: 400 });
    const { data, error } = await db().from("fin_termo_confissao")
      .select("id,criado_em,criado_por,devedor_nome,total,pct,parcelas,empresas_codigos")
      .contains("empresas_codigos", [Number(cod)]).order("criado_em", { ascending: false }).limit(50);
    if (error) throw error;
    return NextResponse.json({ termos: (data ?? []).map((t) => ({ ...t, empresas_qtd: (t.empresas_codigos ?? []).length })) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Falha no banco." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const a = await autorizado(); if (a.erro) return a.erro;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let b: any; try { b = await req.json(); } catch { return NextResponse.json({ error: "Corpo inválido." }, { status: 400 }); }
  const empresas = Array.isArray(b?.empresas) ? b.empresas : [];
  if (!empresas.length || !Array.isArray(b.blocos) || !(Number(b.total) > 0)) return NextResponse.json({ error: "Termo incompleto." }, { status: 400 });
  try {
    const { data, error } = await db().from("fin_termo_confissao").insert({
      criado_por: a.email,
      empresas_codigos: empresas.map((e: { codigoempresa: number }) => Number(e.codigoempresa)),
      empresas,
      devedor_nome: String(b.devedor?.nome ?? "").trim(),
      devedor: b.devedor ?? {},
      testemunhas: b.testemunhas ?? [],
      data_termo: b.data_termo,
      pct: Number(b.pct) || 0,
      parcelas: Number(b.parcelas) || 1,
      total: Number(b.total),
      custas: Number(b.custas) || 0,
      custa_boleto: Number(b.custa_boleto) || 0,
      com_juros: !!b.com_juros,
      blocos: b.blocos,
    }).select("id").single();
    if (error) throw error;
    return NextResponse.json({ ok: true, id: data.id });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Falha ao gravar." }, { status: 500 });
  }
}
