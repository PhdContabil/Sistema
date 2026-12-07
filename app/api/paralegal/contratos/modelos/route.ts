import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/societario/supabase-server";
import { obterNivelAcesso, podeAcessarApp } from "@/lib/acesso";
import { MODELOS_CONTRATO } from "@/lib/paralegal/modelos-contrato";

// Lista enxuta dos modelos (sem o texto, que é grande) — só para popular o seletor.
export const dynamic = "force-dynamic";

// Modelos retirados do seletor a pedido do Pedro (07/12/2026): Trabalhista, Trabalhista e Tributario,
// Tributario e "Tribbutario". O texto continua em MODELOS_CONTRATO para contratos antigos.
const MODELOS_OCULTOS = [1, 2, 7, 8];

export async function GET() {
  const user = await getCurrentUser().catch(() => null);
  const nivel = await obterNivelAcesso(user?.email);
  if (!podeAcessarApp(nivel, "paralegal", "Controle")) {
    return NextResponse.json({ error: "Sem acesso ao Paralegal." }, { status: 403 });
  }
  const itens = MODELOS_CONTRATO.filter((m) => !MODELOS_OCULTOS.includes(m.codigo)).map((m) => ({ codigo: m.codigo, modelo: m.modelo.trim(), temTexto: m.conteudo.length > 0 }));
  return NextResponse.json({ itens });
}
