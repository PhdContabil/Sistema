// Datas e campanhas (Etapa 2): plano da comissão, convite à equipe e fechamento da data.
//   • Gestão ("controle": Júnior, Julia Rodrigues e T.I.): roteiro, tarefas, aviso à comissão, convite, fechamento.
//   • Quem está na comissão: responde às próprias tarefas (Aceito / Preciso de ajuda) e atualiza o andamento delas.
import { NextResponse } from "next/server";
import { admin } from "@/lib/pessoas/ferias";
import { quemEstaAqui } from "@/lib/pessoas/datas-marcos-dados";
import { hojeSP, partes } from "@/lib/pessoas/datas-marcos";
import { nomeDoUsuario } from "@/lib/pessoas/datas-ideias";
import { conviteDaData, enviarConvite, enviarPlanoComissao, enviarPreviaConvite, registrarAviso } from "@/lib/pessoas/datas-plano";
import { lerValor, type Confirmacao, type StatusTarefa } from "@/lib/pessoas/datas-plano-regras";

export const dynamic = "force-dynamic";
export const maxDuration = 60; // enviar o convite a toda a equipe leva alguns segundos

const STATUS: StatusTarefa[] = ["a_fazer", "em_andamento", "feita"];
const CONFIRMACOES: Confirmacao[] = ["aceito", "ajuda"];
const texto = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
const ok = (extra: Record<string, unknown> = {}) => NextResponse.json({ ok: true, ...extra });
const falha = (error: string, status = 400) => NextResponse.json({ error }, { status });
const ehData = (v: unknown) => /^\d{4}-\d{2}-\d{2}$/.test(String(v));

export async function POST(req: Request) {
  const q = await quemEstaAqui();
  if (!q.email) return falha("Não autenticado.", 401);
  const sb = admin();
  if (!sb) return falha("Banco indisponível.", 500);
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return falha("Dados inválidos."); }
  const acao = String(b.acao ?? "");
  const gestao = q.controle;
  const hoje = hojeSP();
  const { a: anoHoje } = partes(hoje);
  const apenasGestao = () => (gestao ? null : falha("Só a gestão pode fazer isso.", 403));

  const dataAno = async () => {
    const dataId = Number(b.data_id), ano = Number(b.ano);
    if (!Number.isInteger(dataId) || !Number.isInteger(ano) || ano < anoHoje - 1 || ano > anoHoje + 2) return null;
    const { data } = await sb.from("datas_comemorativas").select("id,titulo").eq("id", dataId).eq("ativo", true).maybeSingle();
    return data ? { dataId, ano, titulo: String(data.titulo) } : null;
  };
  const tarefaDaAcao = async () => {
    const id = Number(b.tarefa_id);
    if (!Number.isInteger(id)) return null;
    const { data } = await sb.from("datas_tarefas").select("id,data_id,ano,titulo,resp_email,resp_nome,status").eq("id", id).maybeSingle();
    return data;
  };

  switch (acao) {
    // ---- roteiro e tarefas (gestão) -------------------------------------------------------------
    case "salvar_roteiro": {
      const nao = apenasGestao(); if (nao) return nao;
      const da = await dataAno(); if (!da) return falha("Data inválida.");
      const { error } = await sb.from("datas_plano").upsert(
        { data_id: da.dataId, ano: da.ano, roteiro: texto(b.roteiro, 6000), atualizado_por: q.email, atualizado_em: new Date().toISOString() },
        { onConflict: "data_id,ano" }
      );
      if (error) return falha("Não consegui salvar o roteiro.", 500);
      return ok();
    }
    case "add_tarefa": {
      const nao = apenasGestao(); if (nao) return nao;
      const da = await dataAno(); if (!da) return falha("Data inválida.");
      const titulo = texto(b.titulo, 160);
      if (!titulo) return falha("Informe a tarefa.");
      if (b.prazo && !ehData(b.prazo)) return falha("Prazo inválido.");
      const { data: m } = await sb.from("datas_comissao").select("pessoa_email,pessoa_nome").eq("id", Number(b.membro_id))
        .eq("data_id", da.dataId).eq("ano", da.ano).eq("espera", false).maybeSingle();
      if (!m) return falha("Escolha uma pessoa da comissão.");
      const { error } = await sb.from("datas_tarefas").insert({
        data_id: da.dataId, ano: da.ano, titulo, resp_email: String(m.pessoa_email).toLowerCase(), resp_nome: String(m.pessoa_nome), prazo: b.prazo ? String(b.prazo) : null,
      });
      if (error) return falha("Não consegui adicionar a tarefa.", 500);
      return ok();
    }
    case "rm_tarefa": {
      const nao = apenasGestao(); if (nao) return nao;
      const t = await tarefaDaAcao(); if (!t) return falha("Tarefa não encontrada.", 404);
      await sb.from("datas_tarefas").delete().eq("id", t.id);
      return ok();
    }
    case "enviar_plano": {
      const nao = apenasGestao(); if (nao) return nao;
      const da = await dataAno(); if (!da) return falha("Data inválida.");
      const r = await enviarPlanoComissao(da.dataId, da.ano);
      if (r.enviados === 0) return falha(r.falhas ? "Não consegui enviar os e-mails." : "A comissão ainda não tem ninguém.");
      return ok({ enviados: r.enviados, falhas: r.falhas });
    }

    // ---- tarefas: gestão ou o próprio responsável ----------------------------------------------
    case "status_tarefa": {
      const t = await tarefaDaAcao(); if (!t) return falha("Tarefa não encontrada.", 404);
      const meu = String(t.resp_email).toLowerCase() === q.email;
      if (!gestao && !meu) return falha("Esta tarefa é de outra pessoa.", 403);
      const status = String(b.status) as StatusTarefa;
      if (!STATUS.includes(status)) return falha("Situação inválida.");
      await sb.from("datas_tarefas").update({ status }).eq("id", t.id);
      if (status === "feita" && t.status !== "feita") await registrarAviso(Number(t.data_id), Number(t.ano), `${t.resp_nome} concluiu a tarefa "${t.titulo}"`);
      return ok();
    }
    case "confirmar_tarefa": {
      const t = await tarefaDaAcao(); if (!t) return falha("Tarefa não encontrada.", 404);
      if (String(t.resp_email).toLowerCase() !== q.email) return falha("Esta tarefa é de outra pessoa.", 403);
      const resposta = String(b.resposta) as Confirmacao;
      if (!CONFIRMACOES.includes(resposta)) return falha("Resposta inválida.");
      await sb.from("datas_tarefas").update({ confirmacao: resposta, confirmou_em: new Date().toISOString() }).eq("id", t.id);
      await registrarAviso(Number(t.data_id), Number(t.ano),
        resposta === "aceito" ? `${t.resp_nome} aceitou a tarefa "${t.titulo}"` : `${t.resp_nome} precisa de ajuda na tarefa "${t.titulo}"`);
      return ok();
    }

    // ---- convite à equipe (gestão) --------------------------------------------------------------
    case "convite_config": {
      const nao = apenasGestao(); if (nao) return nao;
      const da = await dataAno(); if (!da) return falha("Data inválida.");
      const upd: Record<string, unknown> = { data_id: da.dataId, ano: da.ano };
      if ("auto" in b) upd.auto = Boolean(b.auto);
      if ("dias" in b) {
        const dias = Number(b.dias);
        if (!Number.isInteger(dias) || dias < 1 || dias > 365) return falha("Informe de 1 a 365 dias.");
        upd.dias_antes = dias;
      }
      const { error } = await sb.from("datas_convites").upsert(upd, { onConflict: "data_id,ano" });
      if (error) return falha("Não consegui salvar.", 500);
      return ok();
    }
    case "convite_ver": {
      const nao = apenasGestao(); if (nao) return nao;
      const da = await dataAno(); if (!da) return falha("Data inválida.");
      const e = await conviteDaData(da.dataId, da.ano);
      if (!e) return falha("Data inválida.");
      return ok({ assunto: e.assunto, html: e.html });
    }
    case "convite_para_mim": {
      const nao = apenasGestao(); if (nao) return nao;
      const da = await dataAno(); if (!da) return falha("Data inválida.");
      const r = await enviarPreviaConvite(da.dataId, da.ano, q.email);
      if (!r?.ok) return falha("Não consegui enviar a prévia.", 500);
      return ok({ para: q.email });
    }
    case "convite_enviar": {
      const nao = apenasGestao(); if (nao) return nao;
      const da = await dataAno(); if (!da) return falha("Data inválida.");
      const r = await enviarConvite(da.dataId, da.ano, q.email, { reenviar: Boolean(b.reenviar) });
      if (r === "ja_enviado") return falha("O convite desta data já foi enviado.", 409);
      if (!r) return falha("Data inválida.");
      if (r.enviados === 0) return falha("Não consegui enviar os e-mails. Nada foi registrado.", 500);
      return ok({ enviados: r.enviados, falhas: r.falhas });
    }

    // ---- fechamento da data (gestão) ------------------------------------------------------------
    case "fechar": {
      const nao = apenasGestao(); if (nao) return nao;
      const da = await dataAno(); if (!da) return falha("Data inválida.");
      const custo = lerValor(b.custo_real);
      if (custo == null) return falha("Informe o custo real (pode ser 0).");
      const { error } = await sb.from("datas_fechamento").upsert(
        { data_id: da.dataId, ano: da.ano, custo_real: custo, nota: texto(b.nota, 1000) || null, encerrado_por: q.email, encerrado_em: new Date().toISOString() },
        { onConflict: "data_id,ano" }
      );
      if (error) return falha("Não consegui registrar o fechamento.", 500);
      return ok({ por: await nomeDoUsuario(q.email) });
    }
    case "reabrir": {
      const nao = apenasGestao(); if (nao) return nao;
      const da = await dataAno(); if (!da) return falha("Data inválida.");
      await sb.from("datas_fechamento").delete().eq("data_id", da.dataId).eq("ano", da.ano);
      return ok();
    }
    default:
      return falha("Ação desconhecida.");
  }
}
