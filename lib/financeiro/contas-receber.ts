// Financeiro › Contas a Receber ligado ao Questor Financeiro (API /financeiro/contas-receber). SERVIDOR.
import { getCurrentUser } from "@/lib/societario/supabase-server";
import { obterNivelAcesso, podeAcessarApp } from "@/lib/acesso";

export const APP_CONTAS_RECEBER = "Contas a Receber";

export async function autorizadoCR(): Promise<string | null> {
  const user = await getCurrentUser().catch(() => null);
  const email = user?.email?.toLowerCase();
  if (!email) return null;
  return podeAcessarApp(await obterNivelAcesso(email), "financeiro", APP_CONTAS_RECEBER) ? email : null;
}

/**
 * Trava de gravação: até o teste com a Julia (criar/excluir R$ 1,00 e uma baixa real conferida no Questor),
 * tudo vai como simulação (dry_run). Liberar com CR_GRAVACAO_LIBERADA=sim na Vercel.
 */
export const gravacaoCRLiberada = () => (process.env.CR_GRAVACAO_LIBERADA ?? "").trim().toLowerCase() === "sim";

/** Documento do título no Questor (NFS7, REC40455-2, 11287…). */
export const ID_DOC = /^[A-Za-z0-9._\-/]{1,40}$/;

/** Contas de receita (grupo 4) aceitas no título avulso. */
export const RECEITAS = [
  { codigo: 2892, nome: "Reembolsos de Despesas" },
  { codigo: 2893, nome: "Outras Receitas" },
  { codigo: 2703, nome: "Prestação de Serviços a Prazo" },
];
