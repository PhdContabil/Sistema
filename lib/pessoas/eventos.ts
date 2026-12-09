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
  /** Selo grande ao lado do texto na página padrão (ex.: "17" / "anos de PHD"). */
  destaque?: { numero: string; rotulo: string; sub?: string; saudacao?: string };
  /** Tipo no calendário do Pessoas (cor/legenda). Padrão: "confraternizacao". */
  tipoAgenda?: "confraternizacao" | "bem_estar" | "outro";
  /** Página própria já feita (slides etc.). Sem isso, usa a página padrão. */
  pagina?: "circuito" | "confraternizacao";
}

export const PASTA_FOTOS = "https://phdcontabil.sharepoint.com/sites/Pessoas/Documentos%20Compartilhados/Eventos%20PHD";

// Padrão: todo evento novo ganha, no mesmo momento do cadastro, uma pasta em
// SharePoint › Pessoas › Eventos PHD chamada "AAAA-MM-DD Nome do evento" (ver CLAUDE.md).
export const EVENTOS_PHD: EventoPHD[] = [
  {
    id: "aniversario-phd-17-anos",
    titulo: "Aniversário PHD · 17 anos",
    data: "2026-12-11",
    horario: "11h30",
    local: "Almoço · saída da PHD",
    tema: "Almoço de aniversário",
    cor: "#6f7680",
    resumo: "Almoço de comemoração dos 17 anos da PHD Contábil, nesta sexta-feira, 11/12, às 11h30.",
    texto: [
      "Dizem que não pode comemorar aniversário antes da data, mas depois... está super liberado!",
      "Pois é, pessoal... Jamais deixaríamos passar uma data tão especial: o aniversário daquela que é construída diariamente e existe por causa de cada um(a) de nós: a PHD Contábil!",
      "Então é issoooo! Nesta sexta-feira, vamos fazer um piquenique comunitário! Tragam suas marmitas. Quem não trouxer, tudo bem... está tudo pago!",
      "Sexta-feira, às 11h30, sairemos para comemorar\nos 17 anos da PHD Contábil!",
    ],
    // Pasta que o Júnior cria depois (Eventos PHD > 2026-12-11 Aniversário PHD 17 anos).
    fotos: `${PASTA_FOTOS}/2026-12-11%20Anivers%C3%A1rio%20PHD%2017%20anos`,
    tipoAgenda: "confraternizacao",
    destaque: { numero: "17", rotulo: "anos de PHD", sub: "30/11/2009 – 30/11/2026", saudacao: "Parabéns, PHD!" },
  },
  {
    id: "confraternizacao-2026",
    titulo: "Festa de Confraternização 2026",
    data: "2026-12-17",
    horario: "7h às 18h",
    local: "Sítio Temporada Juquitiba",
    tema: "Fim de ano",
    cor: "#d99a00",
    resumo: "Um dia especial para celebrarmos juntos o encerramento de mais um ano. Local, transporte, horários e roteiro aqui.",
    // Sem confirmação de presença: é em dia de expediente e todos vão.
    // Pasta que o Júnior cria depois da festa (Eventos PHD > 2026-12-17 Confraternização).
    fotos: `${PASTA_FOTOS}/2026-12-17%20Confraterniza%C3%A7%C3%A3o`,
    pagina: "confraternizacao",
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
    tipoAgenda: "bem_estar",
    pagina: "circuito",
  },
];

export const eventoPorId = (id: string) => EVENTOS_PHD.find((e) => e.id === id);

/** Data de hoje em São Paulo (AAAA-MM-DD). */
export function hojeSP(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}

// ── Calendário ────────────────────────────────────────────────────────────────
// Todo evento daqui aparece sozinho na Agenda do Pessoas (mensal e semana da tela
// inicial), no DIA DO EVENTO — que nem sempre é a data comemorativa. Não precisa
// cadastrar de novo em Datas e Marcos.

export interface EventoDoCalendario { id: string; tipo: string; titulo: string; inicio: string; fim: string; detalhe: string | null }

/** Todos os eventos da Programação no formato do calendário. */
export function eventosPHDParaCalendario(): EventoDoCalendario[] {
  return EVENTOS_PHD.map((e) => ({
    id: `phd:evento:${e.id}`,
    tipo: e.tipoAgenda ?? "confraternizacao",
    titulo: e.titulo,
    inicio: e.data,
    fim: e.data,
    detalhe: ["Evento PHD", e.horario, e.local].filter(Boolean).join(" · "),
  }));
}
