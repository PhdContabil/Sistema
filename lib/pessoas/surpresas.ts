// Vagas surpresa (chamariz) de Oportunidades: cada uma revela uma surpresa diferente ao ser aberta.
export type ChaveSurpresa = "premio-2026" | "kit-natal-2026";

export interface Surpresa {
  chave: ChaveSurpresa;
  nome: string;            // rótulo para a gestão
  kicker: string;          // linha pequena na tela de análise
  passos: string[];        // "checagens" da análise
  selecionado: (primeiro?: string) => string;
  sub: string;             // frase do momento da revelação
  tema: "premio" | "natal";
}

export const SURPRESAS: Record<ChaveSurpresa, Surpresa> = {
  "premio-2026": {
    chave: "premio-2026", nome: "Prêmio 2026 (Pluxee Gift)", tema: "premio",
    kicker: "Vaga temporária · fim de ano · URGENTE",
    passos: ["Verificando sua participação em 2026…", "Conferindo compromisso e dedicação…", "Somando as contribuições do ano…"],
    selecionado: (p) => (p ? `${p}, você foi selecionado(a)!` : "Você foi selecionado(a)!"),
    sub: "Na verdade, a vaga era só desculpa…",
  },
  "kit-natal-2026": {
    chave: "kit-natal-2026", nome: "Kit Natalino 2026", tema: "natal",
    kicker: "Vaga urgente · Papai/Mamãe Noel",
    passos: ["Verificando se você se comportou bem em 2026…", "Testando o seu “ho ho ho”…", "Conferindo o tamanho da barba (pode ser postiça)…"],
    selecionado: (p) => `${p ? `${p}, você` : "Você"} ainda tinha dúvidas?\nAprovadíssima(o)! 🎅`,
    sub: "Só que o Papai Noel chegou antes… e deixou um presente para você!",
  },
};

export function surpresaDaVaga(v: { surpresa?: boolean | null; surpresa_chave?: string | null }): Surpresa | null {
  if (!v.surpresa) return null;
  return SURPRESAS[(v.surpresa_chave as ChaveSurpresa) || "premio-2026"] ?? SURPRESAS["premio-2026"];
}

export const KIT_NATAL = {
  mensagem: [
    "Oi, pessoal!",
    "O Papai Noel passou por aqui novamente e deixou mais uma lembrancinha para vocês!",
    "Desta vez, um KIT NATALINO, como mais um gesto de carinho, reconhecimento e gratidão por cada um de vocês.",
    "Esperamos que possam desfrutar desse presente junto de seus familiares, compartilhando bons momentos, alegria e união.",
    "Que as bênçãos do Altíssimo sejam derramadas abundantemente sobre cada um de vocês e suas famílias.",
  ],
  atencao: "Por conter produtos congelados, pedimos que retirem o kit hoje, a partir das 17h, na sala de baixo.",
  cartao: "Não descartem o cartão Pluxee Multibenefícios: ele poderá ser utilizado novamente no futuro.",
  fecho: "Desde já, um Feliz Natal a todos(as)!",
  imagem: "/pessoas/surpresas/kit-natal/kit-composto.png",
  itens: ["Bolsa térmica", "Chester (congelado)", "Panettone", "Agenda e calendário 2027", "Cartão Pluxee Multibenefícios"],
};
