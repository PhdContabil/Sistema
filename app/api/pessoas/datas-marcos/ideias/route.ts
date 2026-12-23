// Datas e campanhas: ideias, reações, comentários, comissão e vagas.
// Qualquer pessoa logada participa; aprovar, moderar e configurar (vagas, prazo, orçamento) é da gestão
// ("controle": Júnior, Julia Rodrigues e T.I.).
import { NextResponse } from "next/server";
import { admin } from "@/lib/pessoas/ferias";
import { quemEstaAqui } from "@/lib/pessoas/datas-marcos-dados";
import { hojeSP, partes } from "@/lib/pessoas/datas-marcos";
import { nomeDoUsuario, promoverDaEspera } from "@/lib/pessoas/datas-ideias";
import { candidaturasAbertas, ideiasEncerradas, PUBLICOS, type ModoCandidatura } from "@/lib/pessoas/datas-ideias-regras";
import { enviarEmail, layoutEmail } from "@/lib/pessoas/notificar";
import { registrarAviso } from "@/lib/pessoas/datas-plano";

export const dynamic = "force-dynamic";

const BASE = process.env.NEXT_PUBLIC_APP_URL || "https://system-contabilidade.vercel.app";
const STATUS = ["analise", "aprovada", "guardada", "nao"];
const MODOS = ["auto", "fechada", "aberta"];
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);
const texto = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
const ok = (extra: Record<string, unknown> = {}) => NextResponse.json({ ok: true, ...extra });
const falha = (error: string, status = 400) => NextResponse.json({ error }, { status });

type Corpo = Record<string, unknown>;

export async function POST(req: Request) {
  const q = await quemEstaAqui();
  if (!q.email) return falha("Não autenticado.", 401);
  const sb = admin();
  if (!sb) return falha("Banco indisponível.", 500);
  let b: Corpo;
  try { b = await req.json(); } catch { return falha("Dados inválidos."); }
  const acao = String(b.acao ?? "");
  const gestao = q.controle;
  const hoje = hojeSP();
  const { a: anoHoje } = partes(hoje);
  const apenasGestao = () => (gestao ? null : falha("Só a gestão pode fazer isso.", 403));

  // Data e ano válidos (a data precisa existir, estar ativa e o ano ser plausível).
  const dataAno = async () => {
    const dataId = Number(b.data_id), ano = Number(b.ano);
    if (!Number.isInteger(dataId) || !Number.isInteger(ano) || ano < anoHoje - 1 || ano > anoHoje + 2) return null;
    const { data } = await sb.from("datas_comemorativas").select("id,titulo").eq("id", dataId).eq("ativo", true).maybeSingle();
    return data ? { dataId, ano, titulo: String(data.titulo) } : null;
  };
  const config = async (dataId: number, ano: number) => {
    const { data } = await sb.from("datas_ideias_config").select("meta_vagas,candidaturas,prazo_ideias").eq("data_id", dataId).eq("ano", ano).maybeSingle();
    return { meta: (data?.meta_vagas ?? null) as number | null, modo: (data?.candidaturas ?? "auto") as ModoCandidatura, prazo: (data?.prazo_ideias ?? null) as string | null };
  };
  const ideiaDaAcao = async () => {
    const id = Number(b.ideia_id);
    if (!Number.isInteger(id)) return null;
    const { data } = await sb.from("datas_ideias").select("id,data_id,ano,autor_email,autor_nome,nome,status").eq("id", id).maybeSingle();
    return data;
  };

  switch (acao) {
    // ---- ideias ---------------------------------------------------------------------------------
    case "enviar_ideia": {
      const da = await dataAno(); if (!da) return falha("Data inválida.");
      const c = await config(da.dataId, da.ano);
      if (ideiasEncerradas(c.prazo, hoje) && !gestao) return falha("O prazo para novas ideias desta data terminou.", 403);
      const nome = texto(b.nome, 120), descricao = texto(b.descricao, 2000);
      if (!nome || !descricao) return falha("Informe o nome da ideia e a descrição.");
      const publico = PUBLICOS.includes(String(b.publico)) ? String(b.publico) : PUBLICOS[0];
      const { error } = await sb.from("datas_ideias").insert({
        data_id: da.dataId, ano: da.ano, autor_email: q.email, autor_nome: await nomeDoUsuario(q.email), nome, descricao,
        objetivo: texto(b.objetivo, 2000) || null, positivos: texto(b.positivos, 2000) || null, atencao: texto(b.atencao, 2000) || null,
        custo: texto(b.custo, 500) || null, publico,
      });
      if (error) return falha("Não consegui salvar a ideia.", 500);
      await registrarAviso(da.dataId, da.ano, `Nova ideia "${nome}", de ${(await nomeDoUsuario(q.email)).split(" ")[0]}`);
      return ok();
    }
    case "reagir": {
      const i = await ideiaDaAcao(); if (!i) return falha("Ideia não encontrada.", 404);
      const tipo = String(b.tipo);
      if (tipo !== "curti" && tipo !== "chuva") return falha("Reação inválida.");
      const { data: atual } = await sb.from("datas_ideias_reacoes").select("tipo").eq("ideia_id", i.id).eq("usuario_email", q.email).maybeSingle();
      if (atual?.tipo === tipo) await sb.from("datas_ideias_reacoes").delete().eq("ideia_id", i.id).eq("usuario_email", q.email);
      else await sb.from("datas_ideias_reacoes").upsert({ ideia_id: i.id, usuario_email: q.email, tipo });
      return ok();
    }
    case "comentar": {
      const i = await ideiaDaAcao(); if (!i) return falha("Ideia não encontrada.", 404);
      const t = texto(b.texto, 1000);
      if (!t) return falha("Escreva o comentário.");
      const { error } = await sb.from("datas_ideias_comentarios").insert({ ideia_id: i.id, autor_email: q.email, autor_nome: await nomeDoUsuario(q.email), texto: t });
      if (error) return falha("Não consegui salvar o comentário.", 500);
      return ok();
    }
    case "apagar_ideia": {
      const nao = apenasGestao(); if (nao) return nao;
      const i = await ideiaDaAcao(); if (!i) return falha("Ideia não encontrada.", 404);
      await sb.from("datas_ideias").delete().eq("id", i.id);
      return ok();
    }
    case "apagar_comentario": {
      const nao = apenasGestao(); if (nao) return nao;
      const id = Number(b.comentario_id);
      if (!Number.isInteger(id)) return falha("Comentário inválido.");
      await sb.from("datas_ideias_comentarios").delete().eq("id", id);
      return ok();
    }
    case "status_ideia": {
      const nao = apenasGestao(); if (nao) return nao;
      const i = await ideiaDaAcao(); if (!i) return falha("Ideia não encontrada.", 404);
      const status = String(b.status);
      if (!STATUS.includes(status)) return falha("Situação inválida.");
      await sb.from("datas_ideias").update({ status, decidido_por: q.email, decidido_em: new Date().toISOString() }).eq("id", i.id);
      let avisado = false;
      if (status === "aprovada" && i.status !== "aprovada" && i.autor_email.toLowerCase() !== q.email) {
        const { data: d } = await sb.from("datas_comemorativas").select("titulo").eq("id", i.data_id).maybeSingle();
        avisado = await enviarEmail(
          i.autor_email, `Sua ideia foi aprovada: ${i.nome}`,
          layoutEmail(
            "Sua ideia foi aprovada! 🎉",
            `<p>Olá, ${esc(String(i.autor_nome).split(" ")[0])}!</p>
             <p>A sua ideia <strong>${esc(String(i.nome))}</strong> para <strong>${esc(String(d?.titulo ?? "a data"))}</strong> foi aprovada pela gestão e vai fazer parte da organização.</p>
             <p>Quer ajudar a colocá-la em prática? Entre na comissão da data.</p>`,
            { texto: "Abrir Datas e campanhas", url: `${BASE}/m/pessoas/datas-marcos?aba=datas` }
          )
        ).catch(() => false);
      }
      return ok({ avisado });
    }

    // ---- configuração (gestão) -------------------------------------------------------------------
    case "config": {
      const nao = apenasGestao(); if (nao) return nao;
      const da = await dataAno(); if (!da) return falha("Data inválida.");
      const upd: Record<string, unknown> = { data_id: da.dataId, ano: da.ano, atualizado_por: q.email, atualizado_em: new Date().toISOString() };
      if ("orcamento" in b) {
        if (b.orcamento === null || b.orcamento === "") upd.orcamento = null;
        else {
          const v = Number(String(b.orcamento).replace(/\./g, "").replace(",", "."));
          if (!Number.isFinite(v) || v < 0 || v > 100_000_000) return falha("Orçamento inválido.");
          upd.orcamento = v;
        }
      }
      if ("mostra_orcamento" in b) upd.mostra_orcamento = Boolean(b.mostra_orcamento);
      if ("meta_vagas" in b) {
        if (b.meta_vagas === null || b.meta_vagas === "") upd.meta_vagas = null;
        else {
          const v = Number(b.meta_vagas);
          if (!Number.isInteger(v) || v < 1 || v > 500) return falha("Meta de vagas inválida.");
          upd.meta_vagas = v;
        }
      }
      if ("candidaturas" in b) {
        if (!MODOS.includes(String(b.candidaturas))) return falha("Modo inválido.");
        upd.candidaturas = b.candidaturas;
      }
      if ("prazo_ideias" in b) {
        if (!b.prazo_ideias) upd.prazo_ideias = null;
        else if (/^\d{4}-\d{2}-\d{2}$/.test(String(b.prazo_ideias))) upd.prazo_ideias = String(b.prazo_ideias);
        else return falha("Prazo inválido.");
      }
      // Mudar a meta sem escolher o modo volta ao automático (fecha sozinha ao atingir).
      if ("meta_vagas" in b && !("candidaturas" in b)) upd.candidaturas = "auto";
      const { error } = await sb.from("datas_ideias_config").upsert(upd, { onConflict: "data_id,ano" });
      if (error) return falha("Não consegui salvar.", 500);
      const entraram = await promoverDaEspera(da.dataId, da.ano);
      return ok({ entraram });
    }

    // ---- comissão ---------------------------------------------------------------------------------
    case "candidatar":
    case "entrar_espera": {
      const da = await dataAno(); if (!da) return falha("Data inválida.");
      const c = await config(da.dataId, da.ano);
      const { data: todos } = await sb.from("datas_comissao").select("pessoa_email,espera").eq("data_id", da.dataId).eq("ano", da.ano);
      const lista = (todos ?? []) as { pessoa_email: string; espera: boolean }[];
      if (lista.some((m) => m.pessoa_email.toLowerCase() === q.email)) return falha("Você já está nesta lista.");
      const aberta = candidaturasAbertas(c.modo, c.meta, lista.filter((m) => !m.espera).length);
      if (acao === "candidatar" && !aberta) return falha("As candidaturas desta data estão fechadas. Entre na lista de espera.", 409);
      if (acao === "entrar_espera" && aberta) return falha("Há vaga aberta: candidate-se.", 409);
      const { error } = await sb.from("datas_comissao").insert({
        data_id: da.dataId, ano: da.ano, pessoa_email: q.email, pessoa_nome: await nomeDoUsuario(q.email),
        nota: texto(b.nota, 500) || null, espera: acao === "entrar_espera",
      });
      if (error) return falha("Não consegui registrar.", 500);
      await registrarAviso(da.dataId, da.ano, `${(await nomeDoUsuario(q.email)).split(" ")[0]} ${acao === "entrar_espera" ? "entrou na lista de espera" : "entrou na comissão"}`);
      return ok();
    }
    case "sair": {
      const da = await dataAno(); if (!da) return falha("Data inválida.");
      await sb.from("datas_comissao").delete().eq("data_id", da.dataId).eq("ano", da.ano).eq("pessoa_email", q.email);
      const entraram = await promoverDaEspera(da.dataId, da.ano);
      return ok({ entraram });
    }
    case "add_membro": {
      const nao = apenasGestao(); if (nao) return nao;
      const da = await dataAno(); if (!da) return falha("Data inválida.");
      const email = texto(b.email, 200).toLowerCase();
      const { data: p } = await sb.from("pessoas_perfil").select("nome,email").ilike("email", email).eq("ativo", true).maybeSingle();
      if (!p?.email) return falha("Escolha uma pessoa do cadastro.");
      const { error } = await sb.from("datas_comissao").upsert(
        { data_id: da.dataId, ano: da.ano, pessoa_email: String(p.email).toLowerCase(), pessoa_nome: String(p.nome), espera: false },
        { onConflict: "data_id,ano,pessoa_email" }
      );
      if (error) return falha("Não consegui adicionar.", 500);
      return ok();
    }
    case "rm_membro": {
      const nao = apenasGestao(); if (nao) return nao;
      const id = Number(b.membro_id);
      if (!Number.isInteger(id)) return falha("Pessoa inválida.");
      const { data: m } = await sb.from("datas_comissao").select("data_id,ano").eq("id", id).maybeSingle();
      if (!m) return falha("Pessoa não encontrada.", 404);
      await sb.from("datas_comissao").delete().eq("id", id);
      const entraram = await promoverDaEspera(Number(m.data_id), Number(m.ano));
      return ok({ entraram });
    }
    case "chamar": {
      const nao = apenasGestao(); if (nao) return nao;
      const id = Number(b.membro_id);
      if (!Number.isInteger(id)) return falha("Pessoa inválida.");
      await sb.from("datas_comissao").update({ espera: false }).eq("id", id);
      return ok();
    }
    case "convidar_autor": {
      const nao = apenasGestao(); if (nao) return nao;
      const i = await ideiaDaAcao(); if (!i) return falha("Ideia não encontrada.", 404);
      await sb.from("datas_comissao").upsert(
        { data_id: i.data_id, ano: i.ano, pessoa_email: String(i.autor_email).toLowerCase(), pessoa_nome: i.autor_nome, nota: "Autor(a) de uma ideia aprovada", espera: false },
        { onConflict: "data_id,ano,pessoa_email" }
      );
      return ok();
    }
    default:
      return falha("Ação desconhecida.");
  }
}
