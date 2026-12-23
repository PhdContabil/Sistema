// Pessoas › Datas e campanhas: regras puras de ideias e comissão (sem banco, sem rede).
//
//   node --experimental-strip-types --test lib/pessoas/datas-ideias.test.ts

export type StatusIdeia = "analise" | "aprovada" | "guardada" | "nao";
/** auto: fecha ao atingir a meta | fechada: a gestão fechou | aberta: a gestão manteve aberta. */
export type ModoCandidatura = "auto" | "fechada" | "aberta";

export const STATUS_IDEIA: Record<StatusIdeia, string> = {
  analise: "Em análise", aprovada: "Aprovada", guardada: "Guardada para outra vez", nao: "Não será feita",
};
export const PUBLICOS = [
  "Apenas colaboradores(as)", "Colaboradores(as) e filhos", "Colaboradores(as) e familiares", "Colaboradores(as), familiares e amigos(as)",
];
const ORDEM: Record<StatusIdeia, number> = { aprovada: 0, analise: 1, guardada: 2, nao: 3 };
export const ordenarIdeias = <T extends { status: StatusIdeia; id: number }>(l: T[]): T[] =>
  [...l].sort((a, b) => ORDEM[a.status] - ORDEM[b.status] || b.id - a.id);

/**
 * A meta de vagas é uma referência, não uma trava: quem clicou ao mesmo tempo continua na
 * comissão. Sem meta, sempre aberta. "fechada"/"aberta" são decisões manuais da gestão.
 */
export function candidaturasAbertas(modo: ModoCandidatura, meta: number | null, membros: number): boolean {
  if (modo === "fechada") return false;
  if (modo === "aberta") return true;
  return meta == null || membros < meta;
}

/** O prazo vale até o fim do dia indicado. */
export const ideiasEncerradas = (prazo: string | null, hoje: string): boolean => Boolean(prazo) && (prazo as string) < hoje;

/** Quantas pessoas da lista de espera entram agora (as vagas livres, uma a uma, na ordem de chegada). */
export function quantosDaEsperaEntram(modo: ModoCandidatura, meta: number | null, membros: number, espera: number): number {
  let n = 0;
  while (n < espera && candidaturasAbertas(modo, meta, membros + n)) n++;
  return n;
}
