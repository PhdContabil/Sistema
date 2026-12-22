// Dá baixa, no Tareffa, na tarefa "Lançar Rendimento e IR Aplicação Financeira" da empresa/competência
// quando um informe de rendimentos é lançado no Núcleo (inclusive informe zerado) — chamado #1494.
//
// Chamadas (as mesmas da tela do Tareffa):
//   GET  {SPRING_RO}/api/servico/programado/f?servicoId=…&empresaId=…&dataProgramadaInicio=…&dataProgramadaTermino=…&page_index=0&page_size=50…
//   POST {SPRING}/api/servico/programado/baixa_em_lotes  { status: 3, servicosProgramadosIds: [..], comentario, dispensarServEmpresa:false, justificativa }
//
// Nunca lança: o lançamento já deu certo quando isto roda; falhar aqui só vira aviso.
import { tokenTareffa, invalidarTokenTareffa } from "./tareffa-documentos";
import { obterRegimeEmpresa } from "./tareffa-regime";
import { SERVICO_INFORME_ID_PADRAO, idsParaBaixar, janelaBusca, registrosDe, resumoSituacao } from "./tarefa-informe-baixa-formato";

const BASE_ESCRITA = process.env.TAREFFA_SPRING_BASE || "https://prd-api-tareffa-spring-full.ottimizza.dev";
const BASE_LEITURA = process.env.TAREFFA_SPRING_BASE_RO || "https://prd-api-tareffa-spring-full-ro.ottimizza.dev";
const TIMEOUT_MS = 20_000;

export type ResultadoBaixaInforme =
  | { estado: "baixada"; mensagem: string; quantidade: number }
  | { estado: "nao_encontrada"; mensagem: string }
  | { estado: "falhou"; mensagem: string };

async function chamar(base: string, path: string, init: RequestInit = {}, tentou401 = false): Promise<{ status: number; json: unknown }> {
  const r = await fetch(`${base}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${await tokenTareffa()}`, "Content-Type": "application/json", Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (r.status === 401 && !tentou401) { invalidarTokenTareffa(); return chamar(base, path, init, true); }
  const txt = await r.text().catch(() => "");
  let json: unknown = {};
  try { json = txt.trim() ? JSON.parse(txt) : {}; } catch { json = { message: txt.slice(0, 200) }; }
  return { status: r.status, json };
}

export async function baixarTarefaInforme(d: { codigoempresa: number; competencia: string; lancadoPor: string; zerado?: boolean }): Promise<ResultadoBaixaInforme> {
  try {
    const emp = await obterRegimeEmpresa(d.codigoempresa);
    if (!emp?.tareffaId) return { estado: "falhou", mensagem: `Empresa ${d.codigoempresa} não encontrada no Tareffa.` };
    const servicoId = Number(process.env.TAREFFA_SERVICO_INFORME_ID) || SERVICO_INFORME_ID_PADRAO;
    const { inicio, fim } = janelaBusca(d.competencia);
    // A tarefa pode ser da programação normal ou avulsa (o Tareffa separa pelo filtro "avulso"): busca as duas.
    const recs: unknown[] = [];
    const chaves: string[] = [];
    // O filtro da lista usa o id da empresa na contabilidade (o da URL /empresas/{id}), não o id "cliente" da criação de tarefas.
    const empresaIds = [...new Set([emp.empresaContabilidadeId, emp.tareffaId].filter((x): x is number => !!x))];
    for (const empresaId of empresaIds) for (const avulso of ["false", "true"]) {
      const qs = new URLSearchParams({
        servicoId: String(servicoId), empresaId: String(empresaId), usuarioNome: "%", responsavelPorChecklistNome: "%",
        retificacao: "false", avulso, dataProgramadaInicio: String(inicio), dataProgramadaTermino: String(fim),
        page_index: "0", page_size: "50", isDataTermino: "false", somenteAtendimentos: "false",
      });
      let lista = await chamar(BASE_LEITURA, `/api/servico/programado/f?${qs.toString()}`);
      // Réplica de leitura vazia: tenta o servidor principal antes de desistir.
      if (lista.status >= 200 && lista.status < 300 && !registrosDe(lista.json).length) lista = await chamar(BASE_ESCRITA, `/api/servico/programado/f?${qs.toString()}`);
      if (lista.status < 200 || lista.status >= 300) return { estado: "falhou", mensagem: `Não consegui listar as tarefas no Tareffa (HTTP ${lista.status}).` };
      const regs = registrosDe(lista.json);
      if (!regs.length) chaves.push(`${empresaId}/avulso=${avulso}:${Object.keys((lista.json && typeof lista.json === "object" ? lista.json : {}) as object).slice(0, 6).join(",") || "vazio"}`);
      recs.push(...regs);
    }
    const ids = [...new Set(idsParaBaixar(recs, d.competencia))];
    const situacao = resumoSituacao(recs, d.competencia);
    if (!ids.length) {
      // Diagnóstico (sem dados sensíveis): quantas tarefas vieram e como a competência aparece nelas.
      const amostra = recs.slice(0, 3).map((r) => { const o = r as Record<string, unknown>; return `competencia=${JSON.stringify(o.competencia ?? null)}`; }).join("; ");
      return { estado: "nao_encontrada", mensagem: `Nenhuma tarefa aberta de ${d.competencia.split("-").reverse().join("/")} para dar baixa (Tareffa devolveu ${recs.length}; empresaIds=${empresaIds.join("/")} servicoId=${servicoId}${recs.length ? `; ${amostra}` : `; resposta: ${chaves.join(" | ")}`}).` };
    }

    const comentario = `Baixa automática pelo Núcleo: informe de rendimentos ${d.zerado ? "zerado " : ""}lançado por ${d.lancadoPor}.`;
    const baixa = await chamar(BASE_ESCRITA, "/api/servico/programado/baixa_em_lotes", {
      method: "POST",
      body: JSON.stringify({ status: 3, servicosProgramadosIds: ids, comentario, dispensarServEmpresa: false, justificativa: "" }),
    });
    if (baixa.status < 200 || baixa.status >= 300) return { estado: "falhou", mensagem: `O Tareffa recusou a baixa (HTTP ${baixa.status}).` };
    return { estado: "baixada", mensagem: `Tarefa baixada no Tareffa (${ids.length}). [teste: ${situacao || "sem campos de situação"}]`, quantidade: ids.length };
  } catch (e) {
    console.error("[tarefa-informe-baixa]", e instanceof Error ? e.name : "erro");
    return { estado: "falhou", mensagem: "Falha ao falar com o Tareffa." };
  }
}
