import { NextResponse } from "next/server";
import { cicloAtual, configurado, gravarEnv, lerEnv, nivelDe, usoDoMes, type Nivel } from "@/lib/vercel-uso";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const PARA = (process.env.VERCEL_USO_ALERTA_PARA || "tecnologia@phdcontabil.com.br").split(/[;,]/).map((s) => s.trim()).filter(Boolean);
const REMETENTE = process.env.MS_REMETENTE || "tecnologia@phdcontabil.com.br";
const ORDEM: Nivel[] = ["ok", "aviso", "reforco", "pausa"];
const usd = (n: number) => `US$ ${n.toFixed(2)}`;

/**
 * Cron diário (vercel.json). Mede o crédito da Vercel do mês e:
 *  ≤15% restante → e-mail de aviso; ≤10% → reforço; ≤7% → liga DEPLOYS_PAUSADOS=sim (scripts/vercel-ignore.sh ignora os builds).
 *  Dia 1 (ciclo novo) → volta DEPLOYS_PAUSADOS=nao e avisa. Cada nível é avisado uma vez por mês (VERCEL_USO_ALERTA = "AAAA-MM:nivel").
 * GET ?simular=1 só calcula, sem gravar nem enviar.
 */
export async function GET(req: Request) {
  const auth = req.headers.get("authorization");
  const p = new URL(req.url).searchParams;
  if (process.env.CRON_SECRET && auth !== `Bearer ${process.env.CRON_SECRET}` && p.get("chave") !== process.env.CRON_SECRET)
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  if (!configurado()) return NextResponse.json({ error: "Faltam VERCEL_API_TOKEN e VERCEL_PROJECT_ID_NUCLEO." }, { status: 500 });

  const agora = new Date();
  const ciclo = cicloAtual(agora);
  const mes = ciclo.rotulo; // ciclo de cobrança (vira no dia 22)
  const uso = await usoDoMes(agora);
  const nivel = nivelDe(uso.restantePct);
  // Antes de VERCEL_GUARDA_INICIO (AAAA-MM-DD, início de um ciclo) só mede: sem avisos nem pausa.
  const inicio = process.env.VERCEL_GUARDA_INICIO ?? "";
  if (p.get("simular") === "1" || (inicio && mes < inicio)) return NextResponse.json({ mes, nivel, ativo: !(inicio && mes < inicio), ...uso });

  const estado = (await lerEnv("VERCEL_USO_ALERTA"))?.value ?? "";
  const [mesEstado, nivelEstado] = estado.split(":") as [string, Nivel | undefined];
  const jaAvisado: Nivel = mesEstado === mes ? (nivelEstado ?? "ok") : "ok";
  const pausado = (await lerEnv("DEPLOYS_PAUSADOS"))?.value === "sim";
  const acoes: string[] = [];

  // Mês novo: libera os deploys.
  if (pausado && nivel !== "pausa" && mesEstado !== mes) {
    await gravarEnv("DEPLOYS_PAUSADOS", "nao");
    acoes.push("deploys liberados (ciclo novo)");
    await avisar(`Vercel: deploys liberados de novo (${mes})`, `<p>O ciclo de cobrança virou e o crédito da Vercel foi renovado. Os deploys do Núcleo voltaram ao normal.</p>${tabela(uso)}`);
  }

  if (ORDEM.indexOf(nivel) > ORDEM.indexOf(jaAvisado)) {
    if (nivel === "pausa") {
      await gravarEnv("DEPLOYS_PAUSADOS", "sim");
      acoes.push("deploys pausados");
      await avisar(`🛑 Vercel: deploys PAUSADOS – crédito em ${uso.restantePct.toFixed(1)}%`,
        `<p><b>Restam ${uso.restantePct.toFixed(1)}% do crédito do mês.</b> Para o Núcleo não parar, os deploys foram pausados até o ciclo virar (dia 22).</p>
         <p>O site continua no ar normalmente; só não sobem versões novas. Em emergência, um commit com <code>[forcar-deploy]</code> na mensagem passa mesmo assim.</p>${tabela(uso)}`);
    } else if (nivel === "reforco") {
      await avisar(`⚠️ Vercel: crédito em ${uso.restantePct.toFixed(1)}% – segurar os deploys`,
        `<p><b>Restam ${uso.restantePct.toFixed(1)}% do crédito do mês.</b> Suba para PRD só o essencial. Em 7% os deploys serão pausados até o ciclo virar (dia 22).</p>${tabela(uso)}`);
    } else {
      await avisar(`Vercel: crédito em ${uso.restantePct.toFixed(1)}% – atenção aos deploys`,
        `<p>Restam ${uso.restantePct.toFixed(1)}% do crédito do mês. Vale juntar ajustes e subir menos vezes (cada deploy gasta Build CPU).</p>${tabela(uso)}`);
    }
    await gravarEnv("VERCEL_USO_ALERTA", `${mes}:${nivel}`);
  } else if (mesEstado !== mes) {
    await gravarEnv("VERCEL_USO_ALERTA", `${mes}:ok`);
  }
  return NextResponse.json({ mes, nivel, acoes, ...uso });
}

function tabela(u: { usado: number; credito: number; restantePct: number; porServico: Record<string, number> }) {
  const linhas = Object.entries(u.porServico).sort((a, b) => b[1] - a[1]).slice(0, 6)
    .map(([s, c]) => `<tr><td style="padding:4px 8px;border:1px solid #ddd">${s}</td><td style="padding:4px 8px;border:1px solid #ddd;text-align:right">${usd(c)}</td></tr>`).join("");
  return `<p>Usado: <b>${usd(u.usado)}</b> de ${usd(u.credito)} (${(100 - u.restantePct).toFixed(1)}%).</p>
    <table style="border-collapse:collapse;font-size:13px"><tr><th style="padding:4px 8px;border:1px solid #ddd;text-align:left">Maiores gastos</th><th style="padding:4px 8px;border:1px solid #ddd">USD</th></tr>${linhas}</table>`;
}

async function avisar(assunto: string, html: string) {
  const { enviarEmail } = await import("@/lib/paralegal/graph");
  await enviarEmail({ remetente: REMETENTE, para: PARA, assunto, corpoHtml: `<div style="font-family:Arial,sans-serif;font-size:14px">${html}<p style="color:#888;font-size:12px">Aviso automático do Núcleo Contábil (cron vercel-uso).</p></div>` }).catch(() => null);
}
