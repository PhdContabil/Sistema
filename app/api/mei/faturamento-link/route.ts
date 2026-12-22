import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/societario/supabase-server";
import { bloquearSemAcessoMei } from "@/lib/mei/guard";
import { criarLink, linkDoSalao, type ProfLink } from "@/lib/mei/faturamento-link";

// Setor MEI: cria o link do salão e lê a resposta. A página pública fica em /mei/faturamento/[token].
export const dynamic = "force-dynamic";

const compOk = (c: unknown): c is string => typeof c === "string" && /^\d{4}-\d{2}$/.test(c);

export async function GET(req: Request) {
  const bloq = await bloquearSemAcessoMei(); if (bloq) return bloq;
  const p = new URL(req.url).searchParams;
  const sal = Number(p.get("salao")); const comp = p.get("comp");
  if (!sal || !compOk(comp)) return NextResponse.json({ error: "Salão ou mês inválido." }, { status: 400 });
  const l = await linkDoSalao(sal, comp);
  return NextResponse.json({ link: l ? { token: l.token, expira: l.expira, criadoEm: l.criadoEm, resposta: l.resposta } : null });
}

export async function POST(req: Request) {
  const bloq = await bloquearSemAcessoMei(); if (bloq) return bloq;
  const u = await getCurrentUser().catch(() => null);
  const b = await req.json().catch(() => null) as { salaoCod?: number; salaoNome?: string; comp?: string; profissionais?: ProfLink[] } | null;
  if (!b?.salaoCod || !compOk(b.comp) || !Array.isArray(b.profissionais) || !b.profissionais.length || b.profissionais.length > 500) {
    return NextResponse.json({ error: "Dados do link inválidos." }, { status: 400 });
  }
  try {
    const l = await criarLink({ salaoCod: Number(b.salaoCod), salaoNome: String(b.salaoNome ?? ""), comp: b.comp, profissionais: b.profissionais }, u?.email ?? "");
    return NextResponse.json({ token: l.token, expira: l.expira, resposta: l.resposta });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Falha ao criar o link." }, { status: 500 });
  }
}
