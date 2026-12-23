// Datas e Marcos — lembretes por e-mail e sincronização da admissão com o Questor.
// SERVIDOR.
//
// Lembretes ligados/desligados em lembretes_config (nascem desligados):
//   • resumo_mes   — dia 01: aniversariantes e tempo de casa do mês;
//   • agenda_outlook — todo dia: aniversários e tempo de casa como eventos na agenda do Outlook (agenda-outlook.ts);
//   • resumo_semana — toda segunda: aniversariantes e tempo de casa da semana (seg a dom);
//   • tempo_casa   — no dia em que alguém completa tempo de casa (1 ano e múltiplos de 5 em destaque);
//   • experiencia  — resumo ao RH N dias antes (padrão: 7) e no dia dos 90 dias; formulário de avaliação
//                    ao encarregado do setor, com cobrança até ele responder (avaliacao-experiencia.ts);
//   • aviso_gestao — resumo diário das novidades de Datas e campanhas (datas-plano.ts), só quando há novidade.
// Na mesma rodada saem os convites automáticos de datas (ligados data a data) e os lembretes de tarefa.
//
// Todos saem às 8h30 (Brasília): o horário vem do cron em vercel.json.
//
// Só e-mail por ora (Teams fica para depois). Cada lembrete é registrado em
// lembretes_enviados (chave + referência): rodar o job de novo no mesmo dia não
// repete o envio.
import { admin } from "./ferias";
import { enviarEmail, layoutEmail } from "./notificar";
import { getFuncionariosAtivos } from "../questor";
import { carregarLembretes, carregarPessoasDatas, RESPONSAVEIS_CONTROLE, type LembreteConfig } from "./datas-marcos-dados";
import { sincronizarAgendaOutlook, type ResultadoAgenda } from "./agenda-outlook";
import { avaliacoesPendentes, emailCobranca, emailPedido, garantirAvaliacoes } from "./avaliacao-experiencia";
import { executarDatasCampanhas, previaResumoGestao } from "./datas-plano";
import {
  aniversariantesDoMes, fimExperienciaEm, hojeSP, MESES, partes, rotuloAnos, somaDias, tempoDeCasaDoMes,
  type PessoaDatas, type TempoDeCasaMes,
} from "./datas-marcos";

const BASE = process.env.NEXT_PUBLIC_APP_URL || "https://system-contabilidade.vercel.app";
const LINK_AREA = `${BASE}/m/pessoas/datas-marcos`;
const LINK_AGENDA = `${BASE}/m/pessoas/agenda`;

const p2 = (n: number) => String(n).padStart(2, "0");
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export function dataBR(iso: string) { const { a, m, d } = partes(iso); return `${p2(d)}/${p2(m)}/${a}`; }

const TH = "padding:8px 6px;border-bottom:1px solid #e5e9ef;text-align:left;font-size:11px;text-transform:uppercase;color:#68717e";
const TD = "padding:8px 6px;border-bottom:1px solid #e5e9ef;font-size:14px";
const TD_MARCO = `${TD};background:#fff6dc`;
const SELO = '<span style="background:#f59e0b;color:#fff;border-radius:999px;padding:2px 8px;font-size:11px;font-weight:600;margin-left:6px">⭐ marco</span>';

function tabelaAniversariantes(ano: number, mes: number, pessoas: PessoaDatas[]) {
  const lista = aniversariantesDoMes(ano, mes, pessoas);
  if (!lista.length) return `<p style="color:#68717e"><em>Nenhum aniversariante neste mês.</em></p>`;
  return `<table style="width:100%;border-collapse:collapse"><tr><th style="${TH}">Dia</th><th style="${TH}">Colaborador</th></tr>${
    lista.map((x) => `<tr><td style="${TD}">${p2(x.dia)}/${p2(mes)}</td><td style="${TD}">${esc(x.nome)}</td></tr>`).join("")}</table>`;
}

function tabelaTempoDeCasa(mes: number, lista: TempoDeCasaMes[]) {
  if (!lista.length) return `<p style="color:#68717e"><em>Ninguém faz aniversário de empresa neste mês.</em></p>`;
  return `<table style="width:100%;border-collapse:collapse"><tr><th style="${TH}">Dia</th><th style="${TH}">Colaborador</th><th style="${TH}">Tempo</th></tr>${
    lista.map((x) => {
      const td = x.marco ? TD_MARCO : TD;
      return `<tr><td style="${td}">${p2(x.dia)}/${p2(mes)}</td><td style="${td}">${esc(x.nome)}</td><td style="${td}">${rotuloAnos(x.anos)}${x.marco ? SELO : ""}</td></tr>`;
    }).join("")}</table>`;
}

export interface EmailMontado { assunto: string; html: string }

/** Resumo do mês: aniversariantes e tempo de casa. */
export function montarResumoMes(ano: number, mes: number, pessoas: PessoaDatas[]): EmailMontado {
  const nome = MESES[mes - 1];
  const html = layoutEmail(
    `${nome.charAt(0).toUpperCase()}${nome.slice(1)} na PHD`,
    `<p>Resumo do mês para você não deixar passar nenhuma data.</p>
     <h3 style="margin:18px 0 4px;font-size:15px">🎂 Aniversariantes</h3>${tabelaAniversariantes(ano, mes, pessoas)}
     <h3 style="margin:18px 0 4px;font-size:15px">🏢 Tempo de casa</h3>${tabelaTempoDeCasa(mes, tempoDeCasaDoMes(ano, mes, pessoas))}`,
    { texto: "Ver na agenda", url: LINK_AGENDA }
  );
  return { assunto: `Pessoas: aniversariantes e tempo de casa de ${nome}`, html };
}

export interface DataDaSemana { data: string; nome: string; tipo: "aniversario" | "casa"; anos?: number; marco?: boolean }

/** Aniversários e tempo de casa de 7 dias a partir de `inicio` (pode atravessar a virada do mês). */
export function datasDaSemana(inicio: string, pessoas: PessoaDatas[]): DataDaSemana[] {
  const r: DataDaSemana[] = [];
  for (let i = 0; i < 7; i++) {
    const data = somaDias(inicio, i);
    const { a, m, d } = partes(data);
    for (const x of aniversariantesDoMes(a, m, pessoas)) if (x.dia === d) r.push({ data, nome: x.nome, tipo: "aniversario" });
    for (const x of tempoDeCasaDoMes(a, m, pessoas)) if (x.dia === d) r.push({ data, nome: x.nome, tipo: "casa", anos: x.anos, marco: x.marco });
  }
  return r;
}

const DIAS_SEMANA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const diaSemana = (data: string) => { const { a, m, d } = partes(data); return DIAS_SEMANA[new Date(Date.UTC(a, m - 1, d)).getUTCDay()]; };

/** Resumo da semana: aniversariantes e tempo de casa de segunda a domingo. */
export function montarResumoSemana(segunda: string, pessoas: PessoaDatas[]): EmailMontado {
  const domingo = somaDias(segunda, 6);
  const lista = datasDaSemana(segunda, pessoas);
  const ddmm = (iso: string) => dataBR(iso).slice(0, 5);
  const tabela = (itens: DataDaSemana[], vazio: string, comTempo: boolean) => !itens.length
    ? `<p style="color:#68717e"><em>${vazio}</em></p>`
    : `<table style="width:100%;border-collapse:collapse"><tr><th style="${TH}">Dia</th><th style="${TH}">Colaborador</th>${comTempo ? `<th style="${TH}">Tempo</th>` : ""}</tr>${
      itens.map((x) => {
        const td = x.marco ? TD_MARCO : TD;
        return `<tr><td style="${td}">${ddmm(x.data)} (${diaSemana(x.data)})</td><td style="${td}">${esc(x.nome)}</td>${
          comTempo ? `<td style="${td}">${rotuloAnos(x.anos ?? 0)}${x.marco ? SELO : ""}</td>` : ""}</tr>`;
      }).join("")}</table>`;
  const html = layoutEmail(
    `Semana de ${ddmm(segunda)} a ${ddmm(domingo)}`,
    `<p>As datas desta semana para você não deixar passar nenhuma.</p>
     <h3 style="margin:18px 0 4px;font-size:15px">🎂 Aniversariantes</h3>${tabela(lista.filter((x) => x.tipo === "aniversario"), "Nenhum aniversariante nesta semana.", false)}
     <h3 style="margin:18px 0 4px;font-size:15px">🏢 Tempo de casa</h3>${tabela(lista.filter((x) => x.tipo === "casa"), "Ninguém faz aniversário de empresa nesta semana.", true)}`,
    { texto: "Ver na agenda", url: LINK_AGENDA }
  );
  return { assunto: `Pessoas: datas da semana (${ddmm(segunda)} a ${ddmm(domingo)})`, html };
}

/** Quem completa tempo de casa hoje. */
export function montarTempoDeCasa(hoje: string, lista: TempoDeCasaMes[]): EmailMontado {
  const marcos = lista.filter((x) => x.marco);
  const unico = lista.length === 1 ? lista[0] : null;
  const assunto = unico
    ? `Hoje: ${unico.nome} completa ${rotuloAnos(unico.anos)} de PHD${unico.marco ? " ⭐" : ""}`
    : `Hoje: ${lista.length} colaboradores completam tempo de casa${marcos.length ? " ⭐" : ""}`;
  const linhas = lista.map((x) =>
    `<p style="margin:0 0 8px"><strong>${esc(x.nome)}</strong> completa hoje <strong>${rotuloAnos(x.anos)} de PHD</strong>${x.marco ? SELO : ""}.</p>`).join("");
  const html = layoutEmail(
    marcos.length ? "⭐ Tempo de casa" : "Tempo de casa",
    `${linhas}<p>🎁 Lembrancinha: marque como <strong>feita</strong> e <strong>entregue</strong> em Datas e Marcos.</p>
     <p style="color:#68717e">${esc(dataBR(hoje))}.</p>`,
    { texto: "Abrir Datas e Marcos", url: LINK_AREA }
  );
  return { assunto, html };
}

/** Fim do período de experiência (90 dias). */
export function montarFimExperiencia(hoje: string, lista: PessoaDatas[]): EmailMontado {
  const dias = (p: PessoaDatas) => Math.round((Date.parse(`${p.fim_experiencia}T12:00:00Z`) - Date.parse(`${hoje}T12:00:00Z`)) / 86400000);
  const d0 = lista.length ? dias(lista[0]) : 0;
  const quando = d0 <= 0 ? "termina hoje" : d0 === 1 ? "termina amanhã" : `termina em ${d0} dias`;
  const assunto = lista.length === 1
    ? `Experiência ${quando}: ${lista[0].nome}`
    : `Experiência ${quando}: ${lista.length} colaboradores`;
  const linhas = lista.map((p) =>
    `<tr><td style="${TD}">${esc(p.nome)}</td><td style="${TD}">${p.data_admissao ? dataBR(p.data_admissao) : "—"}</td><td style="${TD_MARCO}"><strong>${p.fim_experiencia ? dataBR(p.fim_experiencia) : "—"}</strong></td></tr>`).join("");
  const html = layoutEmail(
    "Fim do período de experiência",
    `<table style="width:100%;border-collapse:collapse"><tr><th style="${TH}">Colaborador</th><th style="${TH}">Admissão</th><th style="${TH}">Fim (90 dias)</th></tr>${linhas}</table>
     <p>Hora de registrar a avaliação do período de experiência.</p>`,
    { texto: "Abrir Datas e Marcos", url: LINK_AREA }
  );
  return { assunto, html };
}

// ---------------------------------------------------------------- envio

async function enviarParaTodos(destinos: string[], email: EmailMontado, prefixo = "") {
  let ok = 0, falhas = 0;
  // Um destinatário por vez: o Graph limita envios simultâneos da mesma caixa.
  for (const para of destinos) {
    (await enviarEmail(para, `${prefixo}${email.assunto}`, email.html)) ? ok++ : falhas++;
  }
  return { ok, falhas };
}

export interface ResultadoLembrete { chave: string; referencia: string; enviados: number; falhas: number }

/**
 * Registra o envio ANTES de mandar: se outra execução já pegou, não repete.
 * Devolve false quando a referência já foi enviada.
 */
async function reservar(chave: string, referencia: string): Promise<boolean> {
  const sb = admin();
  if (!sb) return false;
  const { error } = await sb.from("lembretes_enviados").insert({ chave, referencia });
  return !error; // 23505 (duplicada) => já enviado
}

async function registrarResultado(chave: string, referencia: string, texto: string) {
  const sb = admin();
  if (sb) await sb.from("lembretes_enviados").update({ resultado: texto }).eq("chave", chave).eq("referencia", referencia);
}

/** Job diário: decide e envia os lembretes de hoje. */
export async function executarLembretes(hoje: string = hojeSP()): Promise<{
  sincronizacao: ResultadoSincronizacao | { erro: string };
  enviados: ResultadoLembrete[];
  agenda?: ResultadoAgenda[];
}> {
  let sincronizacao: ResultadoSincronizacao | { erro: string };
  try { sincronizacao = await sincronizarAdmissoesQuestor(); }
  catch (e) { sincronizacao = { erro: e instanceof Error ? e.message : "falha na sincronização" }; }

  const [config, pessoas] = await Promise.all([carregarLembretes(), carregarPessoasDatas()]);
  const enviados: ResultadoLembrete[] = [];
  const { a: ano, m: mes, d: dia } = partes(hoje);

  let agenda: ResultadoAgenda[] | undefined;
  for (const c of config.filter((x) => x.ativo && x.destinatarios.length)) {
    if (c.chave === "agenda_outlook") {
      agenda = await sincronizarAgendaOutlook(c.destinatarios, pessoas, hoje);
      continue;
    }
    let email: EmailMontado | null = null;
    let referencia = "";

    if (c.chave === "resumo_mes" && dia === 1) {
      referencia = `${ano}-${p2(mes)}`;
      if (aniversariantesDoMes(ano, mes, pessoas).length || tempoDeCasaDoMes(ano, mes, pessoas).length) {
        email = montarResumoMes(ano, mes, pessoas);
      }
    } else if (c.chave === "resumo_semana" && diaSemana(hoje) === "segunda") {
      referencia = hoje;
      if (datasDaSemana(hoje, pessoas).length) email = montarResumoSemana(hoje, pessoas);
    } else if (c.chave === "tempo_casa") {
      referencia = hoje;
      const hojeLista = tempoDeCasaDoMes(ano, mes, pessoas).filter((x) => x.dia === dia);
      if (hojeLista.length) email = montarTempoDeCasa(hoje, hojeLista);
    } else if (c.chave === "experiencia") {
      // 1) Resumo ao RH: N dias antes e no próprio dia do fim da experiência.
      const alvos = [
        { ref: somaDias(hoje, c.antecedencia_dias), data: somaDias(hoje, c.antecedencia_dias) },
        { ref: `${hoje}-dia`, data: hoje },
      ];
      for (const a of alvos) {
        const lista = fimExperienciaEm(a.data, pessoas);
        if (!lista.length) continue;
        if (!(await reservar(c.chave, a.ref))) continue; // já enviado
        const r = await enviarParaTodos(c.destinatarios, montarFimExperiencia(hoje, lista));
        await registrarResultado(c.chave, a.ref, `${r.ok}/${c.destinatarios.length} e-mails`);
        enviados.push({ chave: c.chave, referencia: a.ref, enviados: r.ok, falhas: r.falhas });
      }

      // 2) Pedido da avaliação ao encarregado de quem está no prazo (hoje até N dias depois).
      const limite = somaDias(hoje, c.antecedencia_dias);
      const noPrazo = pessoas.filter((p) => p.ativo && p.fim_experiencia && p.fim_experiencia >= hoje && p.fim_experiencia <= limite);
      const { avaliacoes } = await garantirAvaliacoes(noPrazo);
      const pedidosHoje = new Set<number>();
      for (const av of avaliacoes) {
        if (av.enviada_em) continue;
        const ref = `av${av.id}-pedido`;
        if (!(await reservar(c.chave, ref))) continue;
        const r = await enviarParaTodos([av.encarregado_email], emailPedido(av, hoje));
        await registrarResultado(c.chave, ref, `${r.ok}/1 e-mails`);
        pedidosHoje.add(av.id);
        enviados.push({ chave: c.chave, referencia: ref, enviados: r.ok, falhas: r.falhas });
      }

      // 3) Cobrança enquanto não responder: 3 dias antes, no dia e todo dia depois (até 30 dias).
      //    No dia e depois, Julia Rodrigues e Junior recebem cópia.
      for (const av of await avaliacoesPendentes()) {
        if (pedidosHoje.has(av.id)) continue;
        const dias = Math.round((Date.parse(`${av.fim_experiencia}T12:00:00Z`) - Date.parse(`${hoje}T12:00:00Z`)) / 86400000);
        const tipo = dias === 3 ? "d3" : dias === 0 ? "d0" : dias < 0 && dias >= -30 ? `atraso-${hoje}` : null;
        if (!tipo) continue;
        const ref = `av${av.id}-${tipo}`;
        if (!(await reservar(c.chave, ref))) continue;
        const email = emailCobranca(av, hoje);
        const r = await enviarParaTodos([av.encarregado_email], email);
        if (tipo !== "d3") await enviarParaTodos(RESPONSAVEIS_CONTROLE, email, "[Cópia] ");
        await registrarResultado(c.chave, ref, `${r.ok}/1 e-mails`);
        enviados.push({ chave: c.chave, referencia: ref, enviados: r.ok, falhas: r.falhas });
      }
      continue;
    }

    if (!email || !referencia) continue;
    if (!(await reservar(c.chave, referencia))) continue; // já enviado
    const r = await enviarParaTodos(c.destinatarios, email);
    await registrarResultado(c.chave, referencia, `${r.ok}/${c.destinatarios.length} e-mails`);
    enviados.push({ chave: c.chave, referencia, enviados: r.ok, falhas: r.falhas });
  }

  // Datas e campanhas: convites automáticos (só onde a gestão ligou), lembretes de tarefa e resumo à gestão.
  try {
    for (const r of await executarDatasCampanhas(hoje)) enviados.push(r);
  } catch (e) {
    enviados.push({ chave: "datas_campanhas", referencia: `erro: ${e instanceof Error ? e.message : "falha"}`, enviados: 0, falhas: 1 });
  }
  return { sincronizacao, enviados, agenda };
}

/**
 * Prévia: manda o lembrete só para quem pediu, com dados reais de hoje, sem
 * registrar envio. Serve para ver como chega antes de ligar o lembrete.
 */
export async function enviarPreviaLembrete(chave: string, para: string, hoje: string = hojeSP()): Promise<{ ok: boolean; assunto: string }> {
  const pessoas = await carregarPessoasDatas();
  const { a: ano, m: mes } = partes(hoje);
  let email: EmailMontado;
  if (chave === "resumo_mes") {
    email = montarResumoMes(ano, mes, pessoas);
  } else if (chave === "resumo_semana") {
    // Segunda-feira desta semana (ou hoje, se já for segunda).
    const { a: aa, m: mm, d: dd } = partes(hoje);
    const dow = new Date(Date.UTC(aa, mm - 1, dd)).getUTCDay();
    email = montarResumoSemana(somaDias(hoje, -((dow + 6) % 7)), pessoas);
  } else if (chave === "tempo_casa") {
    // Hoje pode não ter ninguém: usa o próximo aniversário de empresa do mês.
    const lista = tempoDeCasaDoMes(ano, mes, pessoas);
    const prox = lista.find((x) => x.dia >= partes(hoje).d) ?? lista[0];
    if (!prox) throw new Error("Ninguém faz aniversário de empresa neste mês para montar a prévia.");
    email = montarTempoDeCasa(`${ano}-${p2(mes)}-${p2(prox.dia)}`, lista.filter((x) => x.dia === prox.dia));
  } else if (chave === "experiencia") {
    const ativos = pessoas.filter((p) => p.ativo && p.fim_experiencia && p.fim_experiencia >= hoje)
      .sort((x, y) => (x.fim_experiencia ?? "").localeCompare(y.fim_experiencia ?? ""));
    if (!ativos.length) throw new Error("Ninguém está em período de experiência agora para montar a prévia.");
    email = montarFimExperiencia(hoje, [ativos[0]]);
  } else if (chave === "agenda_outlook") {
    throw new Error("Este não é um e-mail: quando ligado, as datas entram sozinhas na agenda do Outlook dos destinatários (no próximo envio das 8h30).");
  } else if (chave === "aviso_gestao") {
    email = await previaResumoGestao();
  } else {
    throw new Error("Lembrete desconhecido.");
  }
  const ok = await enviarEmail(para, `[Prévia] ${email.assunto}`, email.html);
  return { ok, assunto: email.assunto };
}

export type { LembreteConfig };

// ------------------------------------------------- sincronização Questor

export interface ResultadoSincronizacao {
  /** Pessoas ativas vinculadas ao Questor (pelo cadastro de Férias). */
  vinculados: number;
  /** Admissões gravadas ou corrigidas nesta rodada. */
  atualizados: number;
  /** Pessoas ativas sem vínculo com o Questor (não dá para puxar a admissão). */
  semVinculo: string[];
  /** Código do Questor que não achou funcionário ativo, ou achou mais de um. */
  semCorrespondencia: string[];
  /** Admissões que já existiam no cadastro e mudaram para a data do Questor. */
  alteradas: { nome: string; de: string; para: string }[];
}

/**
 * Puxa a data de admissão do Questor (GET /rh/funcionarios-ativos) e grava em
 * pessoas_datas, sobrescrevendo a da planilha quando diferir. A ligação é o
 * código do funcionário em pessoas_perfil.questor_codigofunc: sem ele a pessoa
 * não é atualizada e aparece em `semVinculo`.
 */
export async function sincronizarAdmissoesQuestor(): Promise<ResultadoSincronizacao> {
  const sb = admin();
  if (!sb) throw new Error("Banco indisponível.");
  const { data: perfis } = await sb.from("pessoas_perfil")
    .select("id,nome,questor_codigofunc").eq("ativo", true).neq("modelo", true);
  const lista = (perfis ?? []) as { id: number; nome: string; questor_codigofunc: number | null }[];

  // Vínculo com o Questor: o módulo de Férias já guarda empresa + código do funcionário de cada pessoa.
  const { data: vinc } = await sb.from("ferias_aquisitivos").select("pessoa_id,codigoempresa,codigofunc").not("codigofunc", "is", null);
  const vinculosDe = new Map<number, Set<string>>();
  for (const v of (vinc ?? []) as { pessoa_id: number; codigoempresa: number | null; codigofunc: number }[]) {
    if (v.codigoempresa == null) continue;
    const set = vinculosDe.get(v.pessoa_id) ?? new Set<string>();
    set.add(`${v.codigoempresa}-${v.codigofunc}`);
    vinculosDe.set(v.pessoa_id, set);
  }

  const res: ResultadoSincronizacao = { vinculados: 0, atualizados: 0, semVinculo: [], semCorrespondencia: [], alteradas: [] };
  const comVinculo = lista.filter((p) => vinculosDe.has(p.id));
  res.semVinculo = lista.filter((p) => !vinculosDe.has(p.id)).map((p) => p.nome);
  if (!comVinculo.length) return res;

  const questor = await getFuncionariosAtivos();
  const porChave = new Map<string, string[]>();
  for (const f of questor.dados ?? []) {
    const d = (f.dataadm ?? "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;
    const chave = `${f.codigoempresa}-${f.codigofunccontr}`;
    porChave.set(chave, [...(porChave.get(chave) ?? []), d]);
  }

  const { data: atuais } = await sb.from("pessoas_datas").select("pessoa_id,data_admissao,admissao_origem");
  const atual = new Map((atuais ?? []).map((r: { pessoa_id: number; data_admissao: string | null }) => [r.pessoa_id, r.data_admissao]));
  // Data informada manualmente (planilha) nunca é sobrescrita: o Questor só preenche quem ainda não tem admissão.
  const manual = new Set((atuais ?? [])
    .filter((r: { data_admissao: string | null; admissao_origem: string }) => r.data_admissao && r.admissao_origem !== "questor")
    .map((r: { pessoa_id: number }) => r.pessoa_id));

  for (const p of comVinculo) {
    const datas = Array.from(new Set(Array.from(vinculosDe.get(p.id) ?? []).flatMap((k) => porChave.get(k) ?? [])));
    if (datas.length !== 1) { res.semCorrespondencia.push(p.nome); continue; }
    res.vinculados++;
    if (manual.has(p.id)) continue;
    const anterior = atual.get(p.id) ?? null;
    if (anterior === datas[0]) continue;
    const { error } = await sb.from("pessoas_datas").upsert(
      { pessoa_id: p.id, data_admissao: datas[0], admissao_origem: "questor", atualizado_em: new Date().toISOString() },
      { onConflict: "pessoa_id" }
    );
    if (!error) {
      res.atualizados++;
      if (anterior) res.alteradas.push({ nome: p.nome, de: anterior, para: datas[0] });
    }
  }
  return res;
}
