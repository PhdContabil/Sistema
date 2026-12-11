// Régua de cobrança: monta a fila do dia (gerarFila) e envia aos poucos (enviarFila). Tudo registrado em cobranca_envios.
import { db } from "@/lib/financeiro/solicitacoes";
import { getTitulosAbertos } from "@/lib/questor";
import { questor } from "@/lib/financeiro/questor-pagar";
import { decidir, diaUtil, montarTexto, TEXTOS_PADRAO, type ClienteRegua, type EnvioAnterior, type NivelRegua } from "./regua";
import { enviarPdf, enviarTexto, normalizarCelular, whatsappConfigurado } from "./whatsapp";

export interface ConfigRegua { ativo: boolean; intervalo: number; limite_dia: number; escritorios: number[]; textos: Record<NivelRegua, string> }
export const hojeSP = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const BASE = process.env.QUESTOR_API_URL ?? "https://phdfibra.dyndns.org";

export async function lerConfig(): Promise<ConfigRegua> {
  const { data } = await db().from("cobranca_config").select("*").eq("id", 1).maybeSingle();
  const c = (data ?? {}) as Partial<ConfigRegua>;
  return { ativo: !!c.ativo, intervalo: c.intervalo || 2, limite_dia: c.limite_dia || 60, escritorios: c.escritorios?.length ? c.escritorios : [1, 893], textos: { ...TEXTOS_PADRAO, ...(c.textos ?? {}) } };
}

async function telefoneDo(escritorio: number, codigocliente: number): Promise<{ bruto: string; numero: string | null }> {
  const { data: man } = await db().from("cobranca_contatos").select("celular").eq("escritorio", escritorio).eq("codigocliente", codigocliente).maybeSingle();
  if (man?.celular) return { bruto: "informado no Núcleo", numero: String(man.celular) };
  const r = await questor("GET", "/financeiro/clientes", { query: { codigo: codigocliente, escritorio } });
  const j = r.json as { dados?: Record<string, unknown>[] } | Record<string, unknown>[] | null;
  const c = (Array.isArray(j) ? j : j?.dados ?? [])[0] ?? {};
  // 1º os contatos do tipo Celular (celular e ddd vêm alinhados, separados por ";"); depois o que estiver no campo telefone.
  const cels = String(c.celular ?? "").split(";").filter(Boolean), ddds = String(c.ddd ?? "").split(";");
  for (const [i, t] of cels.entries()) { const n = normalizarCelular(t, ddds[i] ?? ddds[0]); if (n) return { bruto: cels.join(" / "), numero: n }; }
  const cands = [c.telefone, c.fone].map((x) => String(x ?? "")).filter(Boolean);
  for (const t of cands.flatMap((x) => x.split(/[;,/]| e /))) { const n = normalizarCelular(t, ddds[0]); if (n) return { bruto: cands.join(" / "), numero: n }; }
  return { bruto: cands.join(" / "), numero: null };
}

/** Monta a fila de hoje. Régua ligada → status "fila"; desligada → "previa" (nada é enviado). */
export async function gerarFila(por = "cron"): Promise<{ data: string; total: number; previa: boolean; semTelefone: number }> {
  const cfg = await lerConfig();
  const hoje = hojeSP();
  if (!diaUtil(hoje)) return { data: hoje, total: 0, previa: !cfg.ativo, semTelefone: 0 };
  const lotes = await Promise.all(cfg.escritorios.map((e) => getTitulosAbertos({ escritorio: e }).then((cs) => cs.map((c) => ({ ...c, escritorio: e })))));
  const clientes: ClienteRegua[] = lotes.flat().map((c) => ({
    escritorio: c.escritorio, codigocliente: c.codigocliente, razao: c.razao,
    vencidos: c.titulos.filter((t) => t.dias_atraso >= 1).map((t) => ({ id: t.id, documento: t.documento, vencimento: t.vencimento, valor_atualizado: t.valor_atualizado, dias_atraso: t.dias_atraso })),
  })).filter((c) => c.vencidos.length);
  const desde = new Date(Date.now() - 400 * 86_400_000).toISOString().slice(0, 10);
  const b = db();
  await b.from("cobranca_envios").delete().eq("data", hoje).eq("status", "previa");
  const { data: env } = await b.from("cobranca_envios").select("codigocliente,escritorio,nivel,data,status").gte("data", desde);
  const { data: pz } = await b.from("cobranca_pausas").select("escritorio,codigocliente,ate");
  const pausados = new Set(((pz ?? []) as { escritorio: number; codigocliente: number; ate: string | null }[]).filter((p) => !p.ate || p.ate >= hoje).map((p) => `${p.escritorio}-${p.codigocliente}`));
  const decisoes = decidir(clientes, (env ?? []) as EnvioAnterior[], pausados, hoje, cfg.intervalo).slice(0, cfg.limite_dia);
  let semTelefone = 0;
  const linhas = [];
  for (const d of decisoes) {
    const tel = await telefoneDo(d.cliente.escritorio, d.cliente.codigocliente).catch(() => ({ bruto: "", numero: null }));
    if (!tel.numero) semTelefone++;
    linhas.push({
      data: hoje, escritorio: d.cliente.escritorio, codigocliente: d.cliente.codigocliente, cliente: d.cliente.razao,
      telefone: tel.numero ?? (tel.bruto || null), nivel: d.nivel, qtd: d.cliente.vencidos.length,
      valor: Math.round(d.cliente.vencidos.reduce((s, v) => s + v.valor_atualizado, 0) * 100) / 100,
      documentos: d.cliente.vencidos.map((v) => v.documento).join(", "), titulos: d.cliente.vencidos,
      texto: montarTexto(cfg.textos[d.nivel], d.cliente),
      status: !tel.numero ? "sem_telefone" : cfg.ativo ? "fila" : "previa", erro: tel.numero ? null : `Sem celular válido no cadastro (${tel.bruto || "vazio"})`, por,
    });
  }
  if (linhas.length) await b.from("cobranca_envios").insert(linhas);
  return { data: hoje, total: linhas.length, previa: !cfg.ativo, semTelefone };
}

/** Envia até `limite` itens da fila de hoje, com intervalo entre eles (evita bloqueio do número). */
export async function enviarFila(limite = 6, intervaloMs = 20_000): Promise<{ enviados: number; erros: number; restantes: number }> {
  const cfg = await lerConfig();
  if (!cfg.ativo || !whatsappConfigurado()) return { enviados: 0, erros: 0, restantes: 0 };
  const b = db();
  const { data } = await b.from("cobranca_envios").select("*").eq("data", hojeSP()).eq("status", "fila").order("id").limit(limite);
  let enviados = 0, erros = 0;
  for (const [i, e] of ((data ?? []) as { id: number; telefone: string; texto: string; escritorio: number; titulos: { id: string; documento: string }[] }[]).entries()) {
    if (i > 0) await new Promise((r) => setTimeout(r, intervaloMs + Math.floor(Math.random() * 8000)));
    try {
      await enviarTexto(e.telefone, e.texto);
      for (const t of (e.titulos ?? []).slice(0, 3)) {
        const r = await fetch(`${BASE}/financeiro/contas-receber/${encodeURIComponent(t.id)}/boleto?escritorio=${e.escritorio}&formato=pdf`, { headers: { "X-API-Key": process.env.QUESTOR_API_KEY ?? "" }, cache: "no-store" });
        if (r.ok) await enviarPdf(e.telefone, Buffer.from(await r.arrayBuffer()).toString("base64"), `boleto-${t.documento}.pdf`);
      }
      await b.from("cobranca_envios").update({ status: "enviado", enviado_em: new Date().toISOString(), erro: null }).eq("id", e.id);
      enviados++;
    } catch (err) {
      await b.from("cobranca_envios").update({ status: "erro", erro: err instanceof Error ? err.message.slice(0, 300) : "falha" }).eq("id", e.id);
      erros++;
    }
  }
  const { count } = await b.from("cobranca_envios").select("id", { count: "exact", head: true }).eq("data", hojeSP()).eq("status", "fila");
  return { enviados, erros, restantes: count ?? 0 };
}
