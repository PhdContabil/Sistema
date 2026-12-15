import { NextResponse } from "next/server";
import { autorizadoCR, gravacaoCRLiberada } from "@/lib/financeiro/contas-receber";
import { questor, erroQuestor } from "@/lib/financeiro/questor-pagar";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * Ponte única das telas novas do Financeiro (prévia em dev, 15/12/2026) para as rotas da API do Questor:
 * Remessa/Retorno de cobrança, Faturamento em lote, Reajuste de honorários e Encerramento do financeiro no Distrato.
 * Só caminhos desta lista passam. Gravação real só com CR_GRAVACAO_LIBERADA=sim e simular=false.
 */
const ROTAS: Record<string, { metodo: "GET" | "POST"; caminho: string }> = {
  "remessa-pendentes": { metodo: "GET", caminho: "/financeiro/cobranca/remessa/pendentes" },
  "remessa-gerar": { metodo: "POST", caminho: "/financeiro/cobranca/remessa" },
  "remessa-historico": { metodo: "GET", caminho: "/financeiro/cobranca/remessa/historico" },
  "retorno-processar": { metodo: "POST", caminho: "/financeiro/cobranca/retorno" },
  "retorno-historico": { metodo: "GET", caminho: "/financeiro/cobranca/retorno/historico" },
  "lote-previa": { metodo: "GET", caminho: "/financeiro/faturamento/lote/previa" },
  "lote-faturar": { metodo: "POST", caminho: "/financeiro/faturamento/lote" },
  "reajuste-previa": { metodo: "GET", caminho: "/financeiro/reajuste/previa" },
  "reajuste-aplicar": { metodo: "POST", caminho: "/financeiro/reajuste" },
  "encerrar-cliente": { metodo: "POST", caminho: "/financeiro/clientes/{codigocliente}/encerrar" },
};

async function chamar(req: Request, rota: string, params: Record<string, string>, corpo?: Record<string, unknown>) {
  const email = await autorizadoCR();
  if (!email) return NextResponse.json({ error: "Sem acesso ao Financeiro." }, { status: 403 });
  const r0 = ROTAS[rota];
  if (!r0) return NextResponse.json({ error: "Rota desconhecida." }, { status: 400 });
  let caminho = r0.caminho;
  for (const m of caminho.match(/\{(\w+)\}/g) ?? []) {
    const k = m.slice(1, -1); const v = String(params[k] ?? corpo?.[k] ?? "");
    if (!/^\d+$/.test(v)) return NextResponse.json({ error: `Informe ${k}.` }, { status: 400 });
    caminho = caminho.replace(m, v);
  }
  const query: Record<string, string> = { ...params }; delete query.rota;
  if (r0.metodo === "POST") {
    // Fora de PRD (dev/preview) sempre simula, mesmo com a chave de escrita configurada.
    const simular = corpo?.simular !== false || !gravacaoCRLiberada() || process.env.VERCEL_ENV === "preview";
    query.dry_run = String(simular);
    const { simular: _s, ...resto } = corpo ?? {}; void _s;
    const r = await questor("POST", caminho, { query, corpo: resto, usuario: email, idempotencia: `nucleo-${rota}-${Date.now()}` });
    if (r.status === 404 && (r.json as { detail?: string } | null)?.detail === "Not Found")
      return NextResponse.json({ error: "Esta função ainda não está disponível na API do Questor (aguardando o agente da API).", aguardandoApi: true }, { status: 501 });
    if (r.status >= 300) return NextResponse.json({ error: erroQuestor(r.json) }, { status: r.status === 422 ? 422 : 400 });
    return NextResponse.json({ ...(r.json as object), simulado: simular });
  }
  const r = await questor("GET", caminho, { query });
  if (r.status === 404 && (r.json as { detail?: string } | null)?.detail === "Not Found")
    return NextResponse.json({ error: "Esta função ainda não está disponível na API do Questor (aguardando o agente da API).", aguardandoApi: true }, { status: 501 });
  if (r.status >= 300) return NextResponse.json({ error: erroQuestor(r.json) }, { status: 400 });
  return NextResponse.json(r.json);
}

export async function GET(req: Request) {
  const p = Object.fromEntries(new URL(req.url).searchParams);
  return chamar(req, p.rota ?? "", p);
}
export async function POST(req: Request) {
  const p = Object.fromEntries(new URL(req.url).searchParams);
  const corpo = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  return chamar(req, p.rota ?? String(corpo.rota ?? ""), p, corpo);
}
