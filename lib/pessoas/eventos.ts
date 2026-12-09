// Pessoas › Saúde e Bem-Estar › Programação - Eventos — cadastro dos eventos da PHD.
// Mantido pelo T.I.: para um evento novo, acrescente um item em EVENTOS_PHD.
// A tela separa sozinha "Próximos" (data >= hoje) e "Histórico" (já passou).
// Usado no cliente (agenda) e no servidor (inscrições): sem dependências de servidor aqui.

export interface InscricaoEvento {
  /** "modalidade": escolhe uma opção (ex.: 3/5/10 km). "presenca": só confirma que vai. */
  tipo: "modalidade" | "presenca";
  modalidades?: { id: string; titulo: string; sub?: string; cor: string }[];
  /** Último dia para se inscrever/confirmar (AAAA-MM-DD). */
  encerra: string;
  /** Deixa informar familiares/acompanhantes. */
  acompanhantes: boolean;
}

export interface EventoPHD {
  id: string;
  titulo: string;
  /** Dia do evento (AAAA-MM-DD). */
  data: string;
  horario?: string;
  local?: string;
  /** Selo colorido (campanha/tema). */
  tema?: string;
  cor: string;
  resumo: string;
  /** Parágrafos da página do evento (eventos sem página própria). */
  texto?: string[];
  inscricao?: InscricaoEvento;
  /** Pasta de fotos no SharePoint (site Pessoas > Eventos PHD). */
  fotos?: string;
  /** Página própria já feita (slides etc.). Sem isso, usa a página padrão. */
  pagina?: "circuito";
}

const PASTA_FOTOS = "https://phdcontabil.sharepoint.com/sites/Pessoas/Documentos%20Compartilhados/Eventos%20PHD";

export const EVENTOS_PHD: EventoPHD[] = [
  {
    id: "confraternizacao-2026",
    titulo: "Festa de Confraternização 2026",
    data: "2026-12-17",
    horario: "Horário a confirmar",
    local: "Local a confirmar",
    tema: "Fim de ano",
    cor: "#b8860b",
    resumo: "Nossa festa de fim de ano: um momento para celebrar as conquistas de 2026 juntos.",
    texto: [
      "Chegou a hora de celebrar! A Festa de Confraternização é o nosso encontro de fim de ano para agradecer pelo ano que passou e comemorar tudo o que conquistamos juntos.",
      "Confirme a sua presença abaixo para ajudar na organização. Horário, local e demais detalhes serão divulgados aqui em breve.",
    ],
    inscricao: { tipo: "presenca", encerra: "2026-12-15", acompanhantes: false },
    fotos: PASTA_FOTOS,
  },
  {
    id: "circuito-viva-saude-2026",
    titulo: "1º Circuito PHD Viva com Saúde",
    data: "2026-11-07",
    horario: "06:30–11:30",
    local: "Parque Villa-Lobos",
    tema: "Outubro Rosa • Novembro Azul",
    cor: "#d6336c",
    resumo: "Caminhada e corrida de 3, 5 e 10 km pela prevenção e qualidade de vida.",
    inscricao: {
      tipo: "modalidade", encerra: "2026-11-06", acompanhantes: true,
      modalidades: [
        { id: "3km", titulo: "3 km", sub: "Caminhada em família", cor: "#d6336c" },
        { id: "5km", titulo: "5 km", sub: "Corrida", cor: "#0b6aa8" },
        { id: "10km", titulo: "10 km", sub: "Corrida", cor: "#123a6b" },
      ],
    },
    fotos: `${PASTA_FOTOS}/2026-11-07%20Circuito%20PHD`,
    pagina: "circuito",
  },
];

export const eventoPorId = (id: string) => EVENTOS_PHD.find((e) => e.id === id);

/** Data de hoje em São Paulo (AAAA-MM-DD). */
export function hojeSP(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}
