// Funções puras da baixa da tarefa "Lançar Rendimento e IR Aplicação Financeira" no Tareffa.
// (separadas para teste, sem rede)

/** Id do serviço no Tareffa (visto na tela de Serviços Programados). Pode ser trocado por TAREFFA_SERVICO_INFORME_ID. */
export const SERVICO_INFORME_ID_PADRAO = 7087579;

/** Competência "2026-11" nas formas que o Tareffa pode devolver: "11/2026" e "2026-11". */
export function formasCompetencia(competencia: string): string[] {
  const [a, m] = competencia.split("-");
  return [`${m}/${a}`, `${a}-${m}`];
}

interface Registro { [k: string]: unknown }

/** Lista de registros da resposta, qualquer que seja o nome da lista (records, content, data, ou a própria lista). */
export function registrosDe(json: unknown): Registro[] {
  if (Array.isArray(json)) return json as Registro[];
  if (json && typeof json === "object") {
    const o = json as Record<string, unknown>;
    for (const k of ["records", "content", "data", "items", "result"]) if (Array.isArray(o[k])) return o[k] as Registro[];
  }
  return [];
}

const CONCLUIDA = /conclu|baix|finaliz|encerr/i;

/**
 * Ids das tarefas abertas daquela competência. Só devolve registro cuja competência bate EXATAMENTE
 * (campo "competencia" ou, na falta, qualquer campo texto igual); nunca baixa por aproximação.
 */
export function idsParaBaixar(json: unknown, competencia: string): number[] {
  const formas = formasCompetencia(competencia);
  const ids: number[] = [];
  for (const r of registrosDe(json)) {
    const id = Number(r.id);
    if (!Number.isInteger(id) || id <= 0) continue;
    const comp = typeof r.competencia === "string" ? r.competencia.trim() : null;
    const bate = comp !== null
      ? formas.some((f) => comp === f || comp.startsWith(f))
      : Object.values(r).some((v) => typeof v === "string" && formas.includes(v.trim()));
    if (!bate) continue;
    // Tarefa concluída no Tareffa: status 3 (o mesmo valor que a baixa grava) e/ou data de término preenchida.
    const situacao = [r.status, r.situacao, r.statusDescricao].filter((v) => typeof v === "string").join(" ");
    if (Number(r.status) === 3 || r.dataTermino || r.dataConclusao || r.dataBaixa || CONCLUIDA.test(situacao)) continue;
    ids.push(id);
  }
  return ids;
}

/** Janela de datas programadas da busca: do início do ano da competência até o fim do ano seguinte (em ms). */
export function janelaBusca(competencia: string): { inicio: number; fim: number } {
  const a = Number(competencia.split("-")[0]);
  return { inicio: Date.UTC(a, 0, 1), fim: Date.UTC(a + 2, 0, 1) - 1 };
}

/** Campos de situação/data de um registro (para diagnóstico na mensagem): nunca devolve dados de pessoas. */
export function resumoSituacao(json: unknown, competencia: string): string {
  const formas = formasCompetencia(competencia);
  const regs = registrosDe(json).filter((r) => Object.values(r).some((v) => typeof v === "string" && formas.some((f) => v.trim().startsWith(f))));
  return regs.slice(0, 3).map((r) => Object.entries(r)
    .filter(([k, v]) => /status|situa|conclu|baix|termin|fim|data/i.test(k) && (v === null || ["string", "number", "boolean"].includes(typeof v)))
    .map(([k, v]) => `${k}=${JSON.stringify(v)}`).join(", ")).join(" | ").slice(0, 400);
}
