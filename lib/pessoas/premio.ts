// Prêmio de fim de ano 2026 (crédito Pluxee gift). Revelado pela "vaga surpresa" em
// Oportunidades; depois fica em Remuneração. O card só aparece depois que a vaga surpresa
// é divulgada por e-mail (divulgada_em), para ninguém descobrir antes.
import { supabaseAdmin } from "@/lib/societario/supabase";

export const PREMIO = {
  titulo: "Prêmio de fim de ano 2026",
  selo: "Multibenefícios: Gift",
  mensagem: [
    "Oi, pessoas queridas!",
    "A PHD disponibilizou um singelo crédito financeiro para cada um(a) de vocês, como uma espécie de vale-presente, que poderão utilizar como desejarem.",
    "É mais um pequeno gesto para expressar nosso reconhecimento e agradecimento a cada um(a) de vocês.",
    "Uma empresa é construída por pessoas. Pelas pequenas e grandes contribuições do dia a dia, pelo compromisso, pela dedicação e pela disposição de cada um em fazer a sua parte. E é justamente essa soma que nos permite chegar até aqui.",
    "Não tem sido um ano fácil. Tivemos inúmeros desafios, mudanças e momentos que exigiram muito de todos nós.",
    "Mais do que um valor creditado, queremos que recebam esse gesto como uma demonstração de gratidão!",
    "Na próxima semana, chegará o cartão físico (Cartão virtual, já disponível), que permitirá a utilização do saldo em várias lojas e estabelecimentos. Mas, o crédito já está disponível para consulta no aplicativo da Pluxee.",
    "Muito obrigado por fazerem parte da história da PHD! ❤️",
  ],
};

/** Ambiente de prévia da Vercel: mostra a demonstração sem tocar no banco. */
export const EM_PREVIA = process.env.VERCEL_ENV === "preview";

/** Vaga de demonstração (só na prévia), igual à que será cadastrada no dia. */
export const VAGA_DEMO = {
  id: "demo-premio", surpresa: true, confidencial: false, aberta: true, created_at: "",
  titulo: "Vaga temporária – fim de ano – URGENTE!", area: "Toda a PHD", nivel: "Todos os níveis", descricao: "",
  modalidade: "Presencial e remoto", horario: "Até o último minuto de 2026", regime: "Temporário (e urgente!)",
  local_trabalho: "Onde você estiver", remuneracao: "Surpreendente",
  atribuicoes: ["Encerrar 2026 com chave de ouro", "Fechar balancetes, obrigações e o ano junto com a equipe", "Cumprir prazos (como sempre, né?)"],
  conhecimentos: ["Conhecer a PHD por dentro", "Ter enfrentado os desafios de 2026"],
  habilidades: ["Comprometimento e dedicação", "Disposição para fazer a sua parte", "Saber receber uma boa notícia"],
  beneficios: ["Surpresa garantida", "Reconhecimento"], beneficios_obs: null,
};

/** true depois que a vaga surpresa da chave foi divulgada por e-mail (na prévia, sempre). */
export async function surpresaLiberada(chave: string): Promise<boolean> {
  if (EM_PREVIA) return true;
  const { data } = await supabaseAdmin().from("opv_vagas").select("id").eq("surpresa", true).eq("surpresa_chave", chave).not("divulgada_em", "is", null).limit(1);
  return !!data?.length;
}

/** true depois que alguma vaga surpresa foi divulgada por e-mail (na prévia, sempre). */
export async function premioLiberado(): Promise<boolean> {
  if (EM_PREVIA) return true;
  const { data } = await supabaseAdmin().from("opv_vagas").select("id").eq("surpresa", true).eq("surpresa_chave", "premio-2026").not("divulgada_em", "is", null).limit(1);
  return !!data?.length;
}
