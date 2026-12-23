// Datas e campanhas — ideias, comissão e vagas. SERVIDOR.
//
// As tabelas datas_ideias* e datas_comissao não têm acesso para anon/authenticated: só o service
// role lê. O que cada pessoa pode ver (o orçamento, por exemplo) é decidido AQUI, antes de os
// dados irem para o navegador.
import { admin } from "./ferias";
import { carregarDatasComemorativas, type QuemEstaAqui } from "./datas-marcos-dados";
import { anoDaOcorrencia, dataDaRegra, MESES, partes, type DataComemorativa } from "./datas-marcos";
import {
  candidaturasAbertas, ideiasEncerradas, ordenarIdeias, quantosDaEsperaEntram,
  type ModoCandidatura, type StatusIdeia,
} from "./datas-ideias-regras";
import { temaDaData, type Confirmacao, type StatusTarefa, type TemaData } from "./datas-plano-regras";

export interface IdeiaVM {
  id: number; nome: string; descricao: string; objetivo: string; positivos: string; atencao: string; custo: string; publico: string;
  status: StatusIdeia; autor_nome: string; minha: boolean; curti: number; chuva: number; minha_reacao: "curti" | "chuva" | null;
  comentarios: { id: number; autor: string; texto: string }[];
}
export interface MembroVM { id: number; nome: string; nota: string; sou_eu: boolean }
export interface TarefaVM { id: number; titulo: string; resp_nome: string; minha: boolean; prazo: string | null; status: StatusTarefa; confirmacao: Confirmacao | null }
/** Roteiro e tarefas: só chega para a gestão e para quem está na comissão da data. */
export interface PlanoVM { roteiro: string; aviso_enviado: boolean; tarefas: TarefaVM[] }
export interface ConviteVM { auto: boolean; dias: number; enviado_em: string | null; lembrete_em: string | null }
export interface HistoricoVM { ano: number; fez: string; custo: number | null; nota: string }
export interface FechamentoVM { custo: number; nota: string; em: string }
/**
 * Fechamento da edição que acabou de passar. Na manhã seguinte à data a linha já aponta para o ano que vem,
 * então o fechamento é da edição anterior (`ano`). `pode` = houve ideia aprovada, comissão ou orçamento naquele ano.
 */
export interface FecharVM { ano: number; pode: boolean; feito: FechamentoVM | null }
export interface LinhaDataVM {
  data_id: number; ano: number; titulo: string; quando: string; tipo: string; cor: string | null; ordem: string;
  meta_vagas: number | null; modo: ModoCandidatura; aberta: boolean;
  prazo_ideias: string | null; ideias_encerradas: boolean;
  /** Só chega preenchido para a gestão, ou para quem está na comissão se a gestão liberou. */
  orcamento: number | null; orcamento_liberado: boolean; mostra_orcamento: boolean;
  ideias: IdeiaVM[]; membros: MembroVM[]; espera: MembroVM[];
  eu_na_comissao: boolean; eu_na_espera: boolean;
  tema: TemaData;
  plano: PlanoVM | null;
  /** Só a gestão: convite à equipe, fechamento da edição anterior e histórico dos anos anteriores. */
  convite: ConviteVM | null; fechar: FecharVM | null; historico: HistoricoVM[];
}

const p2 = (n: number) => String(n).padStart(2, "0");

export function quando(d: DataComemorativa, ano: number): string {
  if (d.regra === "mes") return `Mês de ${MESES[(d.mes ?? 1) - 1]}`;
  const dt = dataDaRegra(d, ano);
  if (!dt) return "—";
  const { d: dia, m } = partes(dt);
  return `${p2(dia)}/${p2(m)}`;
}

/** Nome da pessoa a partir do e-mail de login (cadastro de pessoas; senão o começo do e-mail). */
export async function nomeDoUsuario(email: string): Promise<string> {
  const sb = admin();
  if (sb) {
    const { data } = await sb.from("pessoas_perfil").select("nome").ilike("email", email).maybeSingle();
    if (data?.nome) return String(data.nome);
  }
  return email.split("@")[0];
}

interface Cfg { data_id: number; ano: number; orcamento: number | null; mostra_orcamento: boolean; meta_vagas: number | null; candidaturas: ModoCandidatura; prazo_ideias: string | null }
interface LIdeia { id: number; data_id: number; ano: number; autor_email: string; autor_nome: string; nome: string; descricao: string; objetivo: string | null; positivos: string | null; atencao: string | null; custo: string | null; publico: string; status: StatusIdeia }
interface LTarefa { id: number; data_id: number; ano: number; titulo: string; resp_email: string; resp_nome: string; prazo: string | null; status: StatusTarefa; confirmacao: Confirmacao | null }
interface LMembro { id: number; data_id: number; ano: number; pessoa_email: string; pessoa_nome: string; nota: string | null; espera: boolean; entrou_em: string }

export async function carregarPainelDatas(quem: QuemEstaAqui, hoje: string): Promise<LinhaDataVM[]> {
  const sb = admin();
  if (!sb || !quem.email) return [];
  const eu = quem.email.toLowerCase();
  const datas = await carregarDatasComemorativas(false);
  if (!datas.length) return [];

  const [cfgR, idR, reR, coR, miR, plR, taR, cvR, fcR] = await Promise.all([
    sb.from("datas_ideias_config").select("data_id,ano,orcamento,mostra_orcamento,meta_vagas,candidaturas,prazo_ideias"),
    sb.from("datas_ideias").select("id,data_id,ano,autor_email,autor_nome,nome,descricao,objetivo,positivos,atencao,custo,publico,status"),
    sb.from("datas_ideias_reacoes").select("ideia_id,usuario_email,tipo"),
    sb.from("datas_ideias_comentarios").select("id,ideia_id,autor_nome,texto,criado_em").order("criado_em"),
    sb.from("datas_comissao").select("id,data_id,ano,pessoa_email,pessoa_nome,nota,espera,entrou_em").order("entrou_em"),
    sb.from("datas_plano").select("data_id,ano,roteiro,aviso_enviado_em"),
    sb.from("datas_tarefas").select("id,data_id,ano,titulo,resp_email,resp_nome,prazo,status,confirmacao").order("prazo", { nullsFirst: false }).order("id"),
    quem.controle ? sb.from("datas_convites").select("data_id,ano,auto,dias_antes,enviado_em,lembrete_em") : Promise.resolve({ data: [] }),
    sb.from("datas_fechamento").select("data_id,ano,custo_real,nota,encerrado_em"),
  ]);
  const cfgs = (cfgR.data ?? []) as unknown as Cfg[];
  const ideias = (idR.data ?? []) as unknown as LIdeia[];
  const reacoes = (reR.data ?? []) as { ideia_id: number; usuario_email: string; tipo: "curti" | "chuva" }[];
  const comentarios = (coR.data ?? []) as { id: number; ideia_id: number; autor_nome: string; texto: string }[];
  const membros = (miR.data ?? []) as unknown as LMembro[];
  const planos = (plR.data ?? []) as { data_id: number; ano: number; roteiro: string; aviso_enviado_em: string | null }[];
  const tarefas = (taR.data ?? []) as unknown as LTarefa[];
  const convites = (cvR.data ?? []) as { data_id: number; ano: number; auto: boolean; dias_antes: number; enviado_em: string | null; lembrete_em: string | null }[];
  const fechos = (fcR.data ?? []) as { data_id: number; ano: number; custo_real: number | string; nota: string | null; encerrado_em: string }[];

  return datas.map((d) => {
    const ano = anoDaOcorrencia(d, hoje);
    const cfg = cfgs.find((c) => c.data_id === d.id && c.ano === ano);
    const doAno = membros.filter((m) => m.data_id === d.id && m.ano === ano);
    const efetivos = doAno.filter((m) => !m.espera);
    const fila = doAno.filter((m) => m.espera);
    const modo = cfg?.candidaturas ?? "auto";
    const meta = cfg?.meta_vagas ?? null;
    const souMembro = efetivos.some((m) => m.pessoa_email.toLowerCase() === eu);
    const liberado = Boolean(cfg?.mostra_orcamento) && souMembro;
    const verOrcamento = quem.controle || liberado;
    const vm = (m: LMembro): MembroVM => ({ id: m.id, nome: m.pessoa_nome, nota: m.nota ?? "", sou_eu: m.pessoa_email.toLowerCase() === eu });
    const lista: IdeiaVM[] = ideias.filter((i) => i.data_id === d.id && i.ano === ano).map((i) => {
      const rs = reacoes.filter((r) => r.ideia_id === i.id);
      return {
        id: i.id, nome: i.nome, descricao: i.descricao, objetivo: i.objetivo ?? "", positivos: i.positivos ?? "", atencao: i.atencao ?? "",
        custo: i.custo ?? "", publico: i.publico, status: i.status, autor_nome: i.autor_nome, minha: i.autor_email.toLowerCase() === eu,
        curti: rs.filter((r) => r.tipo === "curti").length, chuva: rs.filter((r) => r.tipo === "chuva").length,
        minha_reacao: rs.find((r) => r.usuario_email.toLowerCase() === eu)?.tipo ?? null,
        comentarios: comentarios.filter((c) => c.ideia_id === i.id).map((c) => ({ id: c.id, autor: c.autor_nome, texto: c.texto })),
      };
    });
    const plano = planos.find((p) => p.data_id === d.id && p.ano === ano);
    const anoPassado = ano - 1;
    const fechoPassado = fechos.find((f) => f.data_id === d.id && f.ano === anoPassado);
    const passou = (dataDaRegra(d, anoPassado) ?? `${anoPassado}-${p2(d.mes ?? 12)}-28`) < hoje;
    const teveEdicao = passou && (
      ideias.some((i) => i.data_id === d.id && i.ano === anoPassado && i.status === "aprovada") ||
      membros.some((m) => m.data_id === d.id && m.ano === anoPassado && !m.espera) ||
      cfgs.some((c) => c.data_id === d.id && c.ano === anoPassado && c.orcamento != null));
    const cv = convites.find((c) => c.data_id === d.id && c.ano === ano);
    // Histórico (só gestão): anos anteriores, com o que foi aprovado e o fechamento, quando houver.
    const historico: HistoricoVM[] = !quem.controle ? [] : Array.from(new Set([
      ...fechos.filter((f) => f.data_id === d.id && f.ano < ano).map((f) => f.ano),
      ...ideias.filter((i) => i.data_id === d.id && i.ano < ano && i.status === "aprovada").map((i) => i.ano),
    ])).sort((a, b) => b - a).map((a) => {
      const f = fechos.find((x) => x.data_id === d.id && x.ano === a);
      const fez = ideias.filter((i) => i.data_id === d.id && i.ano === a && i.status === "aprovada").map((i) => i.nome).join("; ");
      return { ano: a, fez: fez || "—", custo: f ? Number(f.custo_real) : null, nota: f?.nota ?? "" };
    });
    return {
      data_id: d.id, ano, titulo: d.ano_base && ano > d.ano_base ? `${d.titulo} — ${ano - d.ano_base} anos` : d.titulo,
      quando: quando(d, ano), tipo: d.tipo, cor: d.cor, ordem: dataDaRegra(d, ano) ?? `${ano}-${p2(d.mes ?? 1)}-01`,
      meta_vagas: meta, modo, aberta: candidaturasAbertas(modo, meta, efetivos.length),
      prazo_ideias: cfg?.prazo_ideias ?? null, ideias_encerradas: ideiasEncerradas(cfg?.prazo_ideias ?? null, hoje),
      orcamento: verOrcamento ? (cfg?.orcamento ?? null) : null,
      orcamento_liberado: liberado, mostra_orcamento: quem.controle ? Boolean(cfg?.mostra_orcamento) : false,
      ideias: ordenarIdeias(lista), membros: efetivos.map(vm), espera: fila.map(vm),
      eu_na_comissao: souMembro, eu_na_espera: fila.some((m) => m.pessoa_email.toLowerCase() === eu),
      tema: temaDaData(d.titulo, d.cor),
      plano: quem.controle || souMembro ? {
        roteiro: plano?.roteiro ?? "", aviso_enviado: Boolean(plano?.aviso_enviado_em),
        tarefas: tarefas.filter((t) => t.data_id === d.id && t.ano === ano).map((t) => ({
          id: t.id, titulo: t.titulo, resp_nome: t.resp_nome, minha: t.resp_email.toLowerCase() === eu,
          prazo: t.prazo, status: t.status, confirmacao: t.confirmacao,
        })),
      } : null,
      convite: quem.controle ? { auto: cv?.auto ?? false, dias: cv?.dias_antes ?? 45, enviado_em: cv?.enviado_em ?? null, lembrete_em: cv?.lembrete_em ?? null } : null,
      fechar: quem.controle ? {
        ano: anoPassado, pode: teveEdicao || Boolean(fechoPassado),
        feito: fechoPassado ? { custo: Number(fechoPassado.custo_real), nota: fechoPassado.nota ?? "", em: fechoPassado.encerrado_em } : null,
      } : null,
      historico,
    };
  });
}

/** Chama para a comissão, na ordem de chegada, quem está na lista de espera enquanto houver vaga. */
export async function promoverDaEspera(dataId: number, ano: number): Promise<number> {
  const sb = admin();
  if (!sb) return 0;
  const [{ data: cfg }, { data: lista }] = await Promise.all([
    sb.from("datas_ideias_config").select("meta_vagas,candidaturas").eq("data_id", dataId).eq("ano", ano).maybeSingle(),
    sb.from("datas_comissao").select("id,espera").eq("data_id", dataId).eq("ano", ano).order("entrou_em"),
  ]);
  const todos = (lista ?? []) as { id: number; espera: boolean }[];
  const efetivos = todos.filter((m) => !m.espera).length;
  const fila = todos.filter((m) => m.espera);
  const n = quantosDaEsperaEntram((cfg?.candidaturas ?? "auto") as ModoCandidatura, cfg?.meta_vagas ?? null, efetivos, fila.length);
  if (n <= 0) return 0;
  await sb.from("datas_comissao").update({ espera: false }).in("id", fila.slice(0, n).map((m) => m.id));
  return n;
}

/** Pessoas ativas com e-mail, para a gestão incluir alguém na comissão. */
export async function carregarPessoasComEmail(): Promise<{ email: string; nome: string }[]> {
  const sb = admin();
  if (!sb) return [];
  const { data } = await sb.from("pessoas_perfil").select("nome,email").eq("ativo", true).not("email", "is", null).order("nome");
  return ((data ?? []) as { nome: string; email: string | null }[]).filter((p) => p.email).map((p) => ({ email: String(p.email).toLowerCase(), nome: p.nome }));
}
