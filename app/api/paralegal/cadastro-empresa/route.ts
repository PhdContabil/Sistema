import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/societario/supabase-server";
import { obterNivelAcesso, podeAcessarApp } from "@/lib/acesso";
import { criarCadastroEmpresa, QuestorError, type DadosCadastroEmpresa } from "@/lib/questor";
import { chamar, gravacaoLiberada } from "@/lib/mei/api";
import { invalidarListaMEI } from "@/lib/mei/questor-mei";

// Criação (com pré-visualização via dry_run) de empresa nova no Questor —
// migrado de /api/cadastro-empresa do Paralegal System (index.html antigo).
//
// IMPORTANTE: isto ESCREVE dados novos no Questor (diferente do resto do
// Paralegal, que só lê). Usa QUESTOR_WRITE_KEY (header X-Write-Key),
// separada da QUESTOR_API_KEY de leitura — ver lib/questor.ts.
export const dynamic = "force-dynamic";

interface CorpoRequisicao {
  dados: DadosCadastroEmpresa;
  dry_run: boolean;
  confirmar: boolean;
  idempotency_key?: string;
  mei?: boolean; // tela "Cliente Mensal" do Sistema MEI
  /** Só para "Regime Normal" (tipoenquad 1): LP (Lucro Presumido) ou LR (Lucro Real). */
  regime_normal?: "LP" | "LR";
}

export async function POST(req: Request) {
  const user = await getCurrentUser().catch(() => null);
  const nivel = await obterNivelAcesso(user?.email);
  let body: CorpoRequisicao;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }
  const liberado = body?.mei ? podeAcessarApp(nivel, "mei", "Sistema MEI") : podeAcessarApp(nivel, "paralegal", "Controle");
  if (!liberado) {
    return NextResponse.json({ error: body?.mei ? "Sistema MEI restrito à T.I." : "Sem acesso ao Paralegal." }, { status: 403 });
  }
  // Trava do Sistema MEI: enquanto MEI_GRAVACAO_LIBERADA != "sim", o "Confirmar" vira simulação.
  const simulacaoMei = !!body.mei && !gravacaoLiberada("cadastro") && !body.dry_run;
  if (simulacaoMei) { body.dry_run = true; body.confirmar = false; }

  if (!body?.dados) {
    return NextResponse.json({ error: "Campo obrigatório: dados." }, { status: 400 });
  }

  // Mesma validação essencial do formulário antigo, replicada no servidor
  // (o front já valida, mas a API não deve confiar só nisso).
  const faltando: string[] = [];
  const d = body.dados;
  if (!d.codigoempresa) faltando.push("codigoempresa");
  if (!d.nomeempresa) faltando.push("nomeempresa");
  if (!d.inscrfederal) faltando.push("inscrfederal");
  if (!d.codigonaturjurid) faltando.push("codigonaturjurid");
  if (!d.tipoenquad) faltando.push("tipoenquad");
  if (!d.codigotabferiado) faltando.push("codigotabferiado");
  if (!d.datainicioativ) faltando.push("datainicioativ");
  if (!d.codigoativfederal) faltando.push("codigoativfederal");
  if (!d.codigotipolograd) faltando.push("codigotipolograd");
  if (!d.enderecoestab) faltando.push("enderecoestab");
  if (!d.numenderestab) faltando.push("numenderestab");
  if (!d.siglaestado) faltando.push("siglaestado");
  if (!d.codigomunic) faltando.push("codigomunic");
  if (!Array.isArray(d.socios) || d.socios.length === 0) faltando.push("socios");

  if (faltando.length) {
    return NextResponse.json({ erro: `Campos obrigatórios faltando: ${faltando.join(",")}` }, { status: 400 });
  }

  try {
    const { ok, status, corpo } = await criarCadastroEmpresa(d, {
      dryRun: Boolean(body.dry_run),
      confirmar: Boolean(body.confirmar),
      idempotencyKey: typeof body.idempotency_key === "string" ? body.idempotency_key : undefined,
      usuario: user?.email ?? undefined,
    });
    if (ok && body.mei && !body.dry_run) await invalidarListaMEI(); // MEI novo aparece na hora na lista
    // Empresa nova (não MEI) gravada de verdade: já configura os módulos por trás (Contábil, Patrimonial, Fiscal,
    // plano de contas da empresa modelo e agenda do QUIU no dia 5). SN = Simples (enquadramento 2/3); LP pelo seletor.
    // Contador fiscal responsável: sempre o mesmo (CONTADOR_FISCAL_PADRAO, padrão 1 = ED CARLOS).
    let configuracao_modulos: unknown = undefined;
    if (ok && !body.mei && !body.dry_run && corpo?.codigoempresa) {
      const enq = String(d.tipoenquad);
      const regime = enq === "2" || enq === "3" ? "SN" : enq === "1" ? (body.regime_normal ?? "") : "";
      if (regime === "SN" || regime === "LP") {
        const inicio = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }); // início dos trabalhos = entrada na PHD
        const cfg = await chamar("POST", `/empresas/${corpo.codigoempresa}/configurar-modulos`, {
          query: { dry_run: "false" }, liberar: true, usuario: user?.email ?? null, idempotencia: `cfgmod-auto-${corpo.codigoempresa}`,
          corpo: { regime, data_inicio_trabalhos: inicio, codigo_contador_fiscal: Number(process.env.CONTADOR_FISCAL_PADRAO || 1), copiar_plano_contas: true, agendar_quiu: true, agendar_patrimonial: true, dias_quiu: [5] },
        }).catch((e) => ({ status: 502, json: { erro: e instanceof Error ? e.message : "falha" } }));
        configuracao_modulos = { ok: cfg.status < 300, regime, inicio, resposta: cfg.json };
      } else {
        configuracao_modulos = { ok: false, pendente: true, motivo: regime === "LR" ? "Lucro Real ainda não tem empresa modelo: configurar os módulos à mão." : "Regime não identificado: configurar os módulos à mão." };
      }
    }
  return NextResponse.json(simulacaoMei ? { ...corpo, simulacao_mei: true } : { ...corpo, ...(configuracao_modulos ? { configuracao_modulos } : {}) }, { status: ok ? 200 : status || 502 });
  } catch (e) {
    const status = e instanceof QuestorError ? e.status : 502;
    return NextResponse.json({ erro: e instanceof Error ? e.message : "Falha ao criar a empresa no Questor." }, { status });
  }
}
