import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/societario/supabase-server";
import { obterNivelAcesso, podeAcessarApp } from "@/lib/acesso";
import { db } from "@/lib/financeiro/solicitacoes";
import { gerarFila, hojeSP, lerConfig } from "@/lib/cobranca/servico";
import { contatosWhatsapp, enviarTexto, estadoConexao, normalizarCelular, qrCode, temWhatsapp } from "@/lib/cobranca/whatsapp";
import { TEXTOS_PADRAO } from "@/lib/cobranca/regua";

export const dynamic = "force-dynamic";
export const maxDuration = 300;
const APP = "Régua de Cobrança";

async function autorizado() {
  const u = await getCurrentUser().catch(() => null);
  const email = u?.email?.toLowerCase();
  if (!email) return null;
  return podeAcessarApp(await obterNivelAcesso(email), "financeiro", APP) ? email : null;
}

/** GET ?dias=30 — configuração, conexão do WhatsApp, envios recentes e clientes pausados. */
export async function GET(req: Request) {
  if (!(await autorizado())) return NextResponse.json({ error: "Sem acesso." }, { status: 403 });
  const dias = Math.min(120, Number(new URL(req.url).searchParams.get("dias")) || 30);
  const desde = new Date(Date.now() - dias * 86_400_000).toISOString().slice(0, 10);
  const b = db();
  const [cfg, conexao, env, pz, ct] = await Promise.all([
    lerConfig(), estadoConexao(),
    b.from("cobranca_envios").select("id,data,escritorio,codigocliente,cliente,telefone,nivel,qtd,valor,documentos,texto,status,erro,enviado_em,por").gte("data", desde).order("data", { ascending: false }).order("id", { ascending: false }).limit(2000),
    b.from("cobranca_pausas").select("*").order("criado_em", { ascending: false }),
    b.from("cobranca_contatos").select("*").order("atualizado_em", { ascending: false }),
  ]);
  return NextResponse.json({ hoje: hojeSP(), config: cfg, padroes: TEXTOS_PADRAO, conexao, envios: env.data ?? [], pausas: pz.data ?? [], contatos: ct.data ?? [] });
}

/** POST { acao: salvar | previa | pausar | retomar | reenviar | cancelar | testar, ... } */
export async function POST(req: Request) {
  const email = await autorizado();
  if (!email) return NextResponse.json({ error: "Sem acesso." }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const banco = db();
  switch (b.acao) {
    case "salvar": {
      const c = b.config as Record<string, unknown>;
      const textos = Object.fromEntries(Object.entries((c.textos ?? {}) as Record<string, string>).map(([k, v]) => [k, String(v).slice(0, 1500)]));
      await banco.from("cobranca_config").upsert({ id: 1, ativo: !!c.ativo, intervalo: Math.min(15, Math.max(1, Number(c.intervalo) || 2)), limite_dia: Math.min(200, Math.max(1, Number(c.limite_dia) || 60)),
        escritorios: ((c.escritorios as number[]) ?? [1, 893]).filter((x) => [1, 2, 893].includes(Number(x))), textos, atualizado_por: email, atualizado_em: new Date().toISOString() });
      return NextResponse.json({ ok: true });
    }
    case "previa": return NextResponse.json(await gerarFila(email));
    case "pausar":
      await banco.from("cobranca_pausas").upsert({ escritorio: Number(b.escritorio), codigocliente: Number(b.codigocliente), cliente: String(b.cliente ?? ""), motivo: String(b.motivo ?? "").slice(0, 300), ate: /^\d{4}-\d{2}-\d{2}$/.test(String(b.ate ?? "")) ? b.ate : null, criado_por: email });
      await banco.from("cobranca_envios").update({ status: "cancelado", erro: "Cliente pausado" }).eq("data", hojeSP()).eq("escritorio", Number(b.escritorio)).eq("codigocliente", Number(b.codigocliente)).in("status", ["fila", "previa"]);
      return NextResponse.json({ ok: true });
    case "retomar":
      await banco.from("cobranca_pausas").delete().eq("escritorio", Number(b.escritorio)).eq("codigocliente", Number(b.codigocliente));
      return NextResponse.json({ ok: true });
    case "reenviar":
      await banco.from("cobranca_envios").update({ status: "fila", erro: null, data: hojeSP() }).eq("id", Number(b.id)).in("status", ["erro", "cancelado"]);
      return NextResponse.json({ ok: true });
    case "cancelar":
      await banco.from("cobranca_envios").update({ status: "cancelado", erro: `Cancelado por ${email}` }).eq("id", Number(b.id)).eq("status", "fila");
      return NextResponse.json({ ok: true });
    case "contato": {
      const esc = Number(b.escritorio), cli = Number(b.codigocliente);
      if (!b.celular) { await banco.from("cobranca_contatos").delete().eq("escritorio", esc).eq("codigocliente", cli); return NextResponse.json({ ok: true }); }
      const n = normalizarCelular(String(b.celular));
      if (!n) return NextResponse.json({ error: "Celular inválido (use DDD + número de celular)." }, { status: 400 });
      const tem = (await temWhatsapp([n]).catch(() => ({} as Record<string, boolean>)))[n];
      if (tem === false) return NextResponse.json({ error: `O número ${n} não tem WhatsApp.` }, { status: 400 });
      await banco.from("cobranca_contatos").upsert({ escritorio: esc, codigocliente: cli, cliente: String(b.cliente ?? ""), celular: n, atualizado_por: email, atualizado_em: new Date().toISOString() });
      // Atualiza a lista de hoje para esse cliente.
      await banco.from("cobranca_envios").update({ telefone: n, status: (await lerConfig()).ativo ? "fila" : "previa", erro: null }).eq("data", hojeSP()).eq("escritorio", esc).eq("codigocliente", cli).eq("status", "sem_telefone");
      return NextResponse.json({ ok: true, numero: n });
    }
    case "contatos_zap": return NextResponse.json({ contatos: await contatosWhatsapp() });
    case "qrcode": return NextResponse.json({ qr: await qrCode() });
    case "testar": {
      const n = normalizarCelular(String(b.numero ?? ""));
      if (!n) return NextResponse.json({ error: "Celular inválido (use DDD + número)." }, { status: 400 });
      try { await enviarTexto(n, String(b.texto ?? "Teste da régua de cobrança do Núcleo Contábil.").slice(0, 1500)); return NextResponse.json({ ok: true, numero: n }); }
      catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : "Falha no envio." }, { status: 502 }); }
    }
  }
  return NextResponse.json({ error: "Ação inválida." }, { status: 400 });
}
