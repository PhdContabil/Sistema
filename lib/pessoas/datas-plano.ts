// Datas e campanhas (Etapa 2) — plano da comissão, convite à equipe, avisos à gestão e rotinas automáticas.
// SERVIDOR. Todas as tabelas são só do service role; quem vê o quê é decidido nas rotas e em carregarPainelDatas.
//
// Tudo que sai sozinho nasce DESLIGADO:
//   • convite automático: por data (datas_convites.auto = false até a gestão ligar);
//   • resumo diário à gestão: lembretes_config 'aviso_gestao' (ativo = false até o RH ligar);
//   • lembrete de tarefa: só depois que a gestão mandou o aviso à comissão.
// A rotina roda dentro do cron diário das 8h30 (executarLembretes).
import { admin } from "./ferias";
import { enviarEmail, layoutEmail } from "./notificar";
import { carregarDatasComemorativas, carregarLembretes, RESPONSAVEIS_CONTROLE } from "./datas-marcos-dados";
import { dataDaRegra, hojeSP, type DataComemorativa } from "./datas-marcos";
import { quando } from "./datas-ideias";
import { candidaturasAbertas, type ModoCandidatura } from "./datas-ideias-regras";
import { conviteDevido, lembreteConviteDevido, tarefaPrecisaLembrete, temaDaData, type Confirmacao, type StatusTarefa } from "./datas-plano-regras";

const BASE = process.env.NEXT_PUBLIC_APP_URL || "https://system-contabilidade.vercel.app";
const p2 = (n: number) => String(n).padStart(2, "0");
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);
const dataBR = (iso: string) => iso.split("-").reverse().join("/");

export interface EmailMontado { assunto: string; html: string }
export interface ResultadoAuto { chave: string; referencia: string; enviados: number; falhas: number }

/** Abre a data/painel certo em Datas e campanhas (o login já protege a página). */
export function linkDatas(dataId: number, ano: number, painel: "ideia" | "comissao" | "plano"): string {
  return `${BASE}/m/pessoas/datas-marcos?aba=datas&abrir=${dataId}-${ano}&painel=${painel}`;
}

// ---------------------------------------------------------------- avisos à gestão

/** Guarda uma novidade para o resumo diário da gestão. Nunca derruba a ação que a gerou. */
export async function registrarAviso(dataId: number | null, ano: number | null, texto: string): Promise<void> {
  try {
    const sb = admin();
    if (sb) await sb.from("datas_avisos").insert({ data_id: dataId, ano, texto: texto.slice(0, 400) });
  } catch { /* o aviso é um complemento */ }
}

export interface AvisoVM { id: number; evento: string; texto: string; quando: string }

/** Novidades que ainda não foram para nenhum resumo (as mais recentes primeiro). */
export async function carregarAvisosGestao(limite = 30): Promise<AvisoVM[]> {
  const sb = admin();
  if (!sb) return [];
  const [{ data }, datas] = await Promise.all([
    sb.from("datas_avisos").select("id,data_id,texto,criado_em").is("enviado_em", null).order("criado_em", { ascending: false }).limit(limite),
    carregarDatasComemorativas(true),
  ]);
  const titulo = new Map(datas.map((d) => [d.id, d.titulo]));
  return ((data ?? []) as { id: number; data_id: number | null; texto: string; criado_em: string }[]).map((a) => ({
    id: a.id, evento: a.data_id ? titulo.get(a.data_id) ?? "Data" : "Datas e campanhas", texto: a.texto,
    quando: new Date(a.criado_em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }),
  }));
}

export function montarResumoGestao(avisos: { evento: string; texto: string }[]): EmailMontado {
  const n = avisos.length;
  const html = layoutEmail(
    "Novidades em Datas e campanhas",
    `<p>Novidades desde o último resumo:</p>${avisos.map((a) => `<p style="margin:0 0 6px">• <strong>${esc(a.evento)}</strong>: ${esc(a.texto)}</p>`).join("")}`,
    { texto: "Abrir Datas e campanhas", url: `${BASE}/m/pessoas/datas-marcos?aba=datas` }
  );
  return { assunto: `Datas e campanhas: ${n} ${n === 1 ? "novidade" : "novidades"}`, html };
}

/** Envia o resumo: marca as novidades como enviadas ANTES, para duas rodadas não repetirem. */
async function enviarResumoGestao(destinatarios: string[]): Promise<ResultadoAuto | null> {
  const sb = admin();
  if (!sb || !destinatarios.length) return null;
  const { data: pend } = await sb.from("datas_avisos").select("id,data_id,texto").is("enviado_em", null).order("id");
  const lista = (pend ?? []) as { id: number; data_id: number | null; texto: string }[];
  if (!lista.length) return null;
  const { data: marcadas } = await sb.from("datas_avisos").update({ enviado_em: new Date().toISOString() })
    .in("id", lista.map((a) => a.id)).is("enviado_em", null).select("id");
  const ids = new Set(((marcadas ?? []) as { id: number }[]).map((m) => m.id));
  const meus = lista.filter((a) => ids.has(a.id));
  if (!meus.length) return null;
  const datas = await carregarDatasComemorativas(true);
  const titulo = new Map(datas.map((d) => [d.id, d.titulo]));
  const email = montarResumoGestao(meus.map((a) => ({ evento: a.data_id ? titulo.get(a.data_id) ?? "Data" : "Datas e campanhas", texto: a.texto })));
  let ok = 0, falhas = 0;
  for (const para of destinatarios) (await enviarEmail(para, email.assunto, email.html)) ? ok++ : falhas++;
  if (ok === 0) await sb.from("datas_avisos").update({ enviado_em: null }).in("id", Array.from(ids)); // ninguém recebeu: tenta amanhã
  return { chave: "aviso_gestao", referencia: hojeSP(), enviados: ok, falhas };
}

// ---------------------------------------------------------------- plano da comissão

export interface TarefaEmail { titulo: string; prazo: string | null }

/** E-mail de cada voluntário: o roteiro, a(s) tarefa(s) dele e os botões Aceito / Preciso de ajuda. */
export function montarPlanoComissao(p: { evento: string; nome: string; roteiro: string; tarefas: TarefaEmail[]; link: string }): EmailMontado {
  const minhas = p.tarefas.length
    ? p.tarefas.map((t) => `<p style="margin:0">• ${esc(t.titulo)}${t.prazo ? ` — até <strong>${dataBR(t.prazo)}</strong>` : ""}</p>`).join("")
    : `<p style="margin:0;color:#68717e">Nenhuma tarefa atribuída a você por enquanto.</p>`;
  const html = layoutEmail(
    `Comissão de ${esc(p.evento)}: seu plano`,
    `<p>Olá, ${esc(p.nome.split(" ")[0])}!</p>
     <p>Você faz parte da comissão de <strong>${esc(p.evento)}</strong>. Este é o roteiro:</p>
     <p style="white-space:pre-wrap;background:#f7f9fc;border-radius:8px;padding:10px 12px">${esc(p.roteiro || "(a gestão ainda vai completar o roteiro)")}</p>
     <p><strong>${p.tarefas.length > 1 ? "Suas tarefas" : "Sua tarefa"}:</strong></p>${minhas}
     <p style="margin-top:14px">Abra o plano e responda: <strong>✔ Aceito</strong> ou <strong>🆘 Preciso de ajuda</strong>.</p>`,
    { texto: "Abrir o plano e responder", url: p.link }
  );
  return { assunto: `Comissão ${p.evento}: seu plano`, html };
}

/** Manda o plano a cada pessoa da comissão (efetiva, não a lista de espera) e marca o aviso como enviado. */
export async function enviarPlanoComissao(dataId: number, ano: number): Promise<{ enviados: number; falhas: number; evento: string }> {
  const sb = admin();
  if (!sb) throw new Error("Banco indisponível.");
  const [{ data: d }, { data: pl }, { data: ms }, { data: ts }] = await Promise.all([
    sb.from("datas_comemorativas").select("titulo").eq("id", dataId).maybeSingle(),
    sb.from("datas_plano").select("roteiro").eq("data_id", dataId).eq("ano", ano).maybeSingle(),
    sb.from("datas_comissao").select("pessoa_email,pessoa_nome").eq("data_id", dataId).eq("ano", ano).eq("espera", false).order("entrou_em"),
    sb.from("datas_tarefas").select("titulo,prazo,resp_email").eq("data_id", dataId).eq("ano", ano),
  ]);
  const evento = String(d?.titulo ?? "a data");
  const membros = (ms ?? []) as { pessoa_email: string; pessoa_nome: string }[];
  const tarefas = (ts ?? []) as { titulo: string; prazo: string | null; resp_email: string }[];
  let enviados = 0, falhas = 0;
  for (const m of membros) {
    const email = montarPlanoComissao({
      evento, nome: m.pessoa_nome, roteiro: String(pl?.roteiro ?? ""), link: linkDatas(dataId, ano, "plano"),
      tarefas: tarefas.filter((t) => t.resp_email.toLowerCase() === m.pessoa_email.toLowerCase()).map((t) => ({ titulo: t.titulo, prazo: t.prazo })),
    });
    (await enviarEmail(m.pessoa_email, email.assunto, email.html)) ? enviados++ : falhas++;
  }
  if (enviados > 0) {
    await sb.from("datas_plano").upsert(
      { data_id: dataId, ano, roteiro: String(pl?.roteiro ?? ""), aviso_enviado_em: new Date().toISOString(), atualizado_em: new Date().toISOString() },
      { onConflict: "data_id,ano" }
    );
  }
  return { enviados, falhas, evento };
}

function emailLembreteTarefa(nome: string, evento: string, tarefas: { titulo: string; prazo: string | null }[], link: string): EmailMontado {
  const html = layoutEmail(
    "Sua tarefa na comissão está esperando resposta",
    `<p>Olá, ${esc(nome.split(" ")[0])}!</p>
     <p>Na comissão de <strong>${esc(evento)}</strong>, ainda falta você responder se aceita ou se precisa de ajuda:</p>
     ${tarefas.map((t) => `<p style="margin:0">• ${esc(t.titulo)}${t.prazo ? ` — prazo <strong>${dataBR(t.prazo)}</strong>` : ""}</p>`).join("")}
     <p style="margin-top:12px">Se precisar de ajuda, é só dizer: a gestão vai ver.</p>`,
    { texto: "Responder agora", url: link }
  );
  return { assunto: `Comissão ${evento}: falta sua resposta`, html };
}

// ---------------------------------------------------------------- convite à equipe (folder)

export interface DadosConvite {
  dataId: number; ano: number; titulo: string; cor: string | null;
  quando: string; prazoIdeias: string | null; vagas: string; hoje: string;
}

/** Folder em e-mail: faixa colorida da data, convite para dar ideia e para ajudar. Tabelas, sem CSS moderno (Outlook). */
export function montarConvite(c: DadosConvite): EmailMontado {
  const t = temaDaData(c.titulo, c.cor);
  const prazo = c.prazoIdeias && c.prazoIdeias >= c.hoje ? ` Envie até <strong>${dataBR(c.prazoIdeias)}</strong>.` : "";
  const botao = (cor: string, texto: string, url: string) =>
    `<a href="${url}" style="display:inline-block;background:${cor};color:${t.texto};text-decoration:none;padding:11px 18px;border-radius:8px;font-size:14px;font-weight:700;margin:4px 6px 4px 0">${texto}</a>`;
  const html = `
  <div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;background:#f4f6f8;padding:24px">
    <div style="max-width:560px;margin:0 auto;background:#fff;border:1px solid #e5e9ef;border-radius:14px;overflow:hidden">
      <div style="background:${t.c1};background-image:linear-gradient(135deg,${t.c1},${t.c2});color:${t.texto};padding:28px 20px;text-align:center">
        <div style="font-size:38px;line-height:1">${t.emoji}</div>
        <div style="font-size:12px;letter-spacing:.14em;opacity:.85;margin-top:8px">VEM AÍ</div>
        <div style="font-size:26px;font-weight:800;margin:4px 0">${esc(c.titulo)}</div>
        <div style="font-size:15px">${esc(c.quando)}</div>
      </div>
      <div style="padding:22px 24px;font-size:14px;line-height:1.6;color:#3a4150">
        <p style="margin:0 0 12px">Esta data é de todos nós, e queremos a sua participação!</p>
        <p style="margin:0 0 10px">💡 <strong>Tem uma ideia?</strong> Conte como podemos celebrar.${prazo}</p>
        <p style="margin:0 0 16px">🙋 <strong>Quer ajudar a organizar?</strong> ${esc(c.vagas)}.</p>
        <p style="margin:0">${botao(t.c1, "💡 Quero dar uma ideia", linkDatas(c.dataId, c.ano, "ideia"))}${botao(t.c2, "🙋 Quero ajudar", linkDatas(c.dataId, c.ano, "comissao"))}</p>
        <p style="margin:18px 0 0;font-size:12px;color:#68717e">Os botões abrem Datas e campanhas, no Núcleo Contábil. Mensagem automática.</p>
      </div>
    </div>
  </div>`;
  return { assunto: `Vem aí: ${c.titulo}. Dê sua ideia ou participe!`, html };
}

interface ContextoData { d: DataComemorativa & { ativo: boolean }; evento: string | null; ano: number }

async function dadosDoConvite(dataId: number, ano: number, hoje: string): Promise<{ ctx: ContextoData; dados: DadosConvite; aberto: boolean } | null> {
  const sb = admin();
  if (!sb) return null;
  const datas = await carregarDatasComemorativas(false);
  const d = datas.find((x) => x.id === dataId);
  if (!d) return null;
  const [{ data: cfg }, { data: ms }] = await Promise.all([
    sb.from("datas_ideias_config").select("meta_vagas,candidaturas,prazo_ideias").eq("data_id", dataId).eq("ano", ano).maybeSingle(),
    sb.from("datas_comissao").select("espera").eq("data_id", dataId).eq("ano", ano),
  ]);
  const efetivos = ((ms ?? []) as { espera: boolean }[]).filter((m) => !m.espera).length;
  const meta = (cfg?.meta_vagas ?? null) as number | null;
  const modo = (cfg?.candidaturas ?? "auto") as ModoCandidatura;
  const abertaVaga = candidaturasAbertas(modo, meta, efetivos);
  const vagas = meta
    ? (abertaVaga ? `Ainda há ${Math.max(meta - efetivos, 0)} ${meta - efetivos === 1 ? "vaga" : "vagas"} na comissão` : "A comissão está completa, mas você pode entrar na lista de espera")
    : "A comissão está aberta a quem quiser ajudar";
  const prazo = (cfg?.prazo_ideias ?? null) as string | null;
  return {
    ctx: { d, evento: dataDaRegra(d, ano), ano },
    dados: { dataId, ano, titulo: d.titulo, cor: d.cor, quando: quando(d, ano), prazoIdeias: prazo, vagas, hoje },
    aberto: (prazo != null && prazo >= hoje) || abertaVaga,
  };
}

/** O convite de uma data, pronto para ver (sem enviar nada). */
export async function conviteDaData(dataId: number, ano: number, hoje: string = hojeSP()): Promise<EmailMontado | null> {
  const r = await dadosDoConvite(dataId, ano, hoje);
  return r ? montarConvite(r.dados) : null;
}

/** Colaboradores ativos com e-mail (não conta perfil-modelo). `excluir` tira quem já está na comissão. */
async function destinatariosDoConvite(excluir: Set<string> = new Set()): Promise<{ nome: string; email: string }[]> {
  const sb = admin();
  if (!sb) return [];
  const { data } = await sb.from("pessoas_perfil").select("nome,email,modelo").eq("ativo", true).not("email", "is", null).order("nome");
  return ((data ?? []) as { nome: string; email: string | null; modelo: boolean | null }[])
    .filter((p) => p.email && !p.modelo && !excluir.has(String(p.email).toLowerCase()))
    .map((p) => ({ nome: p.nome, email: String(p.email).toLowerCase() }));
}

/** Prévia: manda o folder só para quem pediu, sem registrar envio. */
export async function enviarPreviaConvite(dataId: number, ano: number, para: string): Promise<{ ok: boolean; assunto: string } | null> {
  const e = await conviteDaData(dataId, ano);
  if (!e) return null;
  return { ok: await enviarEmail(para, `[Prévia] ${e.assunto}`, e.html), assunto: e.assunto };
}

/**
 * Envia o convite a todos os colaboradores ativos. Registra o envio ANTES (só uma rodada pega), e
 * se ninguém recebeu desfaz o registro para dar para tentar de novo.
 */
export async function enviarConvite(dataId: number, ano: number, por: string, opts: { reenviar?: boolean } = {}): Promise<{ enviados: number; falhas: number; assunto: string } | "ja_enviado" | null> {
  const sb = admin();
  if (!sb) return null;
  const hoje = hojeSP();
  const r = await dadosDoConvite(dataId, ano, hoje);
  if (!r) return null;
  const { data: atual } = await sb.from("datas_convites").select("enviado_em").eq("data_id", dataId).eq("ano", ano).maybeSingle();
  if (atual?.enviado_em && !opts.reenviar) return "ja_enviado";
  const anterior = (atual?.enviado_em ?? null) as string | null;
  const agora = new Date().toISOString();
  if (!atual) {
    const { error } = await sb.from("datas_convites").insert({ data_id: dataId, ano, enviado_em: agora, enviado_por: por });
    if (error) return "ja_enviado"; // outra rodada acabou de criar
  } else {
    let q = sb.from("datas_convites").update({ enviado_em: agora, enviado_por: por }).eq("data_id", dataId).eq("ano", ano);
    q = anterior ? q.eq("enviado_em", anterior) : q.is("enviado_em", null);
    const { data: ok } = await q.select("data_id");
    if (!ok?.length) return "ja_enviado";
  }
  const email = montarConvite(r.dados);
  let enviados = 0, falhas = 0;
  for (const p of await destinatariosDoConvite()) (await enviarEmail(p.email, email.assunto, email.html)) ? enviados++ : falhas++;
  if (enviados === 0) await sb.from("datas_convites").update({ enviado_em: anterior, enviado_por: null }).eq("data_id", dataId).eq("ano", ano);
  else await registrarAviso(dataId, ano, `Convite enviado a ${enviados} ${enviados === 1 ? "colaborador" : "colaboradores"}`);
  return { enviados, falhas, assunto: email.assunto };
}

function emailLembreteConvite(c: DadosConvite): EmailMontado {
  const e = montarConvite(c);
  return { assunto: `Última chamada: ${c.titulo}. Dê sua ideia ou participe!`, html: e.html.replace("VEM AÍ", "ÚLTIMA CHAMADA") };
}

// ---------------------------------------------------------------- rotina diária

/** Chamada pelo cron das 8h30: convites automáticos, lembretes de convite e de tarefa, resumo à gestão. */
export async function executarDatasCampanhas(hoje: string = hojeSP()): Promise<ResultadoAuto[]> {
  const sb = admin();
  if (!sb) return [];
  const saida: ResultadoAuto[] = [];
  const datas = await carregarDatasComemorativas(false);
  const porId = new Map(datas.map((d) => [d.id, d]));

  // 1) Convite automático (só onde a gestão ligou) e 2) lembrete 7 dias antes do fim do prazo.
  const { data: cvs } = await sb.from("datas_convites").select("data_id,ano,auto,dias_antes,enviado_em,lembrete_em");
  for (const c of (cvs ?? []) as { data_id: number; ano: number; auto: boolean; dias_antes: number; enviado_em: string | null; lembrete_em: string | null }[]) {
    const d = porId.get(c.data_id);
    if (!d) continue;
    const evento = dataDaRegra(d, c.ano) ?? (d.mes ? `${c.ano}-${p2(d.mes)}-01` : null);

    if (conviteDevido({ auto: c.auto, dias: c.dias_antes, dataEvento: evento, enviadoEm: c.enviado_em, hoje })) {
      const r = await enviarConvite(c.data_id, c.ano, "automático");
      if (r && r !== "ja_enviado") saida.push({ chave: "convite_data", referencia: `${c.data_id}-${c.ano}`, enviados: r.enviados, falhas: r.falhas });
      continue;
    }

    if (c.enviado_em && !c.lembrete_em) {
      const info = await dadosDoConvite(c.data_id, c.ano, hoje);
      if (!info || !info.aberto) continue;
      if (!lembreteConviteDevido({ prazoIdeias: info.dados.prazoIdeias, dataEvento: evento, conviteEnviado: true, lembreteEm: c.lembrete_em, hoje })) continue;
      const { data: marcada } = await sb.from("datas_convites").update({ lembrete_em: new Date().toISOString() })
        .eq("data_id", c.data_id).eq("ano", c.ano).is("lembrete_em", null).select("data_id");
      if (!marcada?.length) continue;
      const { data: ms } = await sb.from("datas_comissao").select("pessoa_email").eq("data_id", c.data_id).eq("ano", c.ano);
      const jaNaComissao = new Set(((ms ?? []) as { pessoa_email: string }[]).map((m) => m.pessoa_email.toLowerCase()));
      const email = emailLembreteConvite(info.dados);
      let ok = 0, falhas = 0;
      for (const p of await destinatariosDoConvite(jaNaComissao)) (await enviarEmail(p.email, email.assunto, email.html)) ? ok++ : falhas++;
      saida.push({ chave: "convite_data_lembrete", referencia: `${c.data_id}-${c.ano}`, enviados: ok, falhas });
    }
  }

  // 3) Tarefa com confirmação pendente: lembra o responsável 3 dias antes do prazo.
  const { data: ts } = await sb.from("datas_tarefas").select("id,data_id,ano,titulo,resp_email,resp_nome,prazo,status,confirmacao,lembrete_em")
    .is("confirmacao", null).is("lembrete_em", null).neq("status", "feita").not("prazo", "is", null);
  const pendentes = ((ts ?? []) as { id: number; data_id: number; ano: number; titulo: string; resp_email: string; resp_nome: string; prazo: string; status: StatusTarefa; confirmacao: Confirmacao | null; lembrete_em: string | null }[]);
  if (pendentes.length) {
    const { data: pls } = await sb.from("datas_plano").select("data_id,ano,aviso_enviado_em").not("aviso_enviado_em", "is", null);
    const avisados = new Set(((pls ?? []) as { data_id: number; ano: number }[]).map((p) => `${p.data_id}-${p.ano}`));
    const devidas = pendentes.filter((t) => tarefaPrecisaLembrete({
      prazo: t.prazo, confirmacao: t.confirmacao, status: t.status, lembreteEm: t.lembrete_em, avisoEnviado: avisados.has(`${t.data_id}-${t.ano}`), hoje,
    }));
    const grupos = new Map<string, typeof devidas>();
    for (const t of devidas) grupos.set(`${t.resp_email}|${t.data_id}|${t.ano}`, [...(grupos.get(`${t.resp_email}|${t.data_id}|${t.ano}`) ?? []), t]);
    for (const lista of Array.from(grupos.values())) {
      const { data: marcadas } = await sb.from("datas_tarefas").update({ lembrete_em: new Date().toISOString() }).in("id", lista.map((t) => t.id)).is("lembrete_em", null).select("id");
      if (!marcadas?.length) continue;
      const d = porId.get(lista[0].data_id);
      const email = emailLembreteTarefa(lista[0].resp_nome, d?.titulo ?? "a data", lista.map((t) => ({ titulo: t.titulo, prazo: t.prazo })), linkDatas(lista[0].data_id, lista[0].ano, "plano"));
      const ok = await enviarEmail(lista[0].resp_email, email.assunto, email.html);
      saida.push({ chave: "tarefa_lembrete", referencia: `${lista[0].data_id}-${lista[0].ano}-${lista[0].resp_email}`, enviados: ok ? 1 : 0, falhas: ok ? 0 : 1 });
    }
  }

  // 4) Resumo diário das novidades à gestão (só se o RH ligou; só quando há novidade).
  const cfg = (await carregarLembretes()).find((c) => c.chave === "aviso_gestao");
  if (cfg?.ativo) {
    const r = await enviarResumoGestao(cfg.destinatarios.length ? cfg.destinatarios : RESPONSAVEIS_CONTROLE);
    if (r) saida.push(r);
  }
  return saida;
}

/** Prévia do resumo à gestão: com as novidades de hoje, ou um exemplo se não houver nenhuma. */
export async function previaResumoGestao(): Promise<EmailMontado> {
  const reais = await carregarAvisosGestao(10);
  return montarResumoGestao(reais.length ? reais : [
    { evento: "Páscoa", texto: "Nova ideia \"Amigo chocolate\", de Aline (exemplo)" },
    { evento: "Confraternização do 1º semestre", texto: "Luana entrou na lista de espera (exemplo)" },
  ]);
}

