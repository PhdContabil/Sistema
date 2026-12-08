// ============================================================================
// CONTEÚDOS DO APP PESSOAS — edite os textos aqui; as telas se atualizam.
//
// Como editar:
//   • texto: string única (parágrafo). Use \n\n para separar parágrafos.
//   • pendente: true  -> aparece o aviso "conteúdo em elaboração" na tela.
//   • Ao colar o texto definitivo, troque pendente para false (ou remova).
//
// Marcação disponível dentro de `texto` (sempre no começo da linha):
//   ## Título              título de seção
//   ### Subtítulo          subtítulo
//   @ 2011 | CHAMADA       marco da linha do tempo (a chamada é opcional)
//   > Frase                citação em destaque
//   - item                 item de lista (linhas seguidas viram uma lista só)
//   ![legenda](/img.png)   uma figura
//   :::galeria ... :::     várias figuras lado a lado
// Linha sem marca nenhuma vira parágrafo. Ver lib/pessoas/conteudo-formato.ts.
// ============================================================================

import { TEXTO_IDENTIDADE } from "./sobre-nos";
import { TEXTO_AUSENCIAS, TEXTO_ALIMENTACAO, TEXTO_LGPD, TEXTO_POSTURA, TEXTO_MULHERES, TEXTO_DIVERSIDADE } from "./normas";

export interface Secao {
  id: string;
  titulo: string;
  /** Descrição curta exibida no card. */
  resumo: string;
  /** Texto completo da tela (aceita \n\n para parágrafos). */
  texto?: string;
  /** true = ainda sem conteúdo definitivo. */
  pendente?: boolean;
  /** Sub-itens (terceiro nível). */
  itens?: Secao[];
  /** Link externo (abre em nova aba). */
  externo?: string;
  /** Tela especial (renderização própria). */
  especial?: "hierarquia" | "pessoas" | "agenda" | "livro" | "cultura" | "evento";
  /** Link interno direto (o card abre esta rota em vez da tela de conteúdo). */
  rota?: string;
  /**
   * Fora da lista da área, mas a rota continua no ar.
   *
   * Serve para validar uma aplicação com um grupo pequeno antes de abrir para
   * o escritório: quem tem o link entra e usa normalmente, e o card não aparece
   * para quem ainda não deveria ver.
   */
  oculto?: boolean;
  /** Aviso de onde virá o dado (ex.: preenchido manualmente pelo JR). */
  nota?: string;
  /** Arquivos para baixar, listados no fim da tela. */
  anexos?: Anexo[];
  /** Título acima dos anexos. Padrão: "Para baixar". */
  rotuloAnexos?: string;
}

export interface Anexo {
  titulo: string;
  /** Uma linha dizendo o que é e, quando pesa, quanto pesa. */
  descricao?: string;
  /** Caminho em /public ou URL externa. */
  href: string;
  /** Selo do cartão. Padrão: PDF. */
  formato?: string;
}

export interface AreaPessoas {
  id: string;
  titulo: string;
  resumo: string;
  cor: string;
  secoes: Secao[];
}

export const PONTO_DIGITAL_URL = "https://gestor.coalize.com.br/login";

export const AREAS: AreaPessoas[] = [
  {
    id: "sobre-nos", titulo: "Sobre nós", resumo: "História, hierarquia, cultura e identidade visual da PHD.",
    cor: "oklch(0.62 0.13 255)",
    secoes: [
      { id: "historia", titulo: "História", resumo: "Como a PHD começou e chegou até aqui — para folhear como um livro.", especial: "livro" },
      { id: "hierarquia", titulo: "Hierarquia", resumo: "Organograma: gestores e setores.", especial: "hierarquia" },
      { id: "cultura", titulo: "Cultura e Estratégia", resumo: "Missão, visão, valores e planejamento estratégico.", especial: "cultura" },
      {
        id: "identidade-visual", titulo: "Identidade Visual",
        resumo: "A história do nome, dos símbolos e das quatro marcas da PHD.",
        texto: TEXTO_IDENTIDADE,
        anexos: [
          {
            titulo: "Manual completo — Identidade Visual",
            descricao: "Marca, aplicações, paleta, tipografia e usos proibidos. PDF de 20 MB.",
            href: "/pessoas/manual-identidade-visual-phd.pdf",
          },
        ],
      },
    ],
  },
  {
    id: "pessoas", titulo: "Pessoas", resumo: "Quem é quem, por setor — e o espaço de cada um.",
    cor: "oklch(0.62 0.13 150)",
    secoes: [
      { id: "equipe", titulo: "Setor e Nome", resumo: "Relação das pessoas organizada por setor.", especial: "pessoas" },
      { id: "meu-perfil", titulo: "Meu perfil", resumo: "Preencha seus dados: foto, histórico, formação, cursos e gostos.", rota: "/m/pessoas/meu-perfil" },
      { id: "sobre-mim", titulo: "Sobre mim", resumo: "Apresente-se: gostos, hobbies e curiosidades.", rota: "/m/pessoas/meu-perfil" },
      { id: "formacao", titulo: "Formação acadêmica", resumo: "Cadastre suas formações, com grau, instituição e período.", rota: "/m/pessoas/meu-perfil" },
      { id: "cursos", titulo: "Cursos e eventos", resumo: "Cursos, congressos, seminários e apresentações.", rota: "/m/pessoas/meu-perfil" },
      { id: "espaco-cultural", titulo: "Espaço cultural", resumo: "Livros, feiras e apresentações que fazem parte da sua história.", rota: "/m/pessoas/meu-perfil" },
    ],
  },
  {
    id: "comunicacao", titulo: "Comunicação", resumo: "Férias, ausências, reuniões e confraternizações.",
    cor: "oklch(0.62 0.13 200)",
    secoes: [
      { id: "ferias", titulo: "Férias", resumo: "Solicite seus períodos e acompanhe a aprovação.", rota: "/m/pessoas/ferias" },
      { id: "ausencias", titulo: "Ausências", resumo: "Solicitação de banco de horas e demais ausências.", rota: "/m/pessoas/ausencias" },
      { id: "reunioes", titulo: "Reuniões", resumo: "Agenda de reuniões: data, local e horário.", rota: "/m/pessoas/reunioes" },
      {
        id: "confraternizacao", titulo: "Confraternização", resumo: "Agenda dos encontros e álbum de fotos.",
        itens: [{
          id: "agenda", titulo: "Agenda e fotos", resumo: "Datas dos encontros e arquivo de fotos.",
          // Fotos ficam no SharePoint (site Pessoas), não no Núcleo: o
          // armazenamento do Supabase é pequeno demais pra álbum de evento.
          texto: "As fotos dos nossos encontros ficam guardadas no SharePoint da PHD, numa pasta para cada evento. Clique abaixo para abrir o álbum (entre com o seu login da PHD, se pedir).",
          rotuloAnexos: "Álbum de fotos",
          anexos: [{
            titulo: "Fotos dos eventos PHD",
            descricao: "Pasta no SharePoint, site Pessoas, uma subpasta por evento.",
            href: "https://phdcontabil.sharepoint.com/sites/Pessoas/Documentos%20Compartilhados/Eventos%20PHD",
            formato: "FOTOS",
          }],
        }],
      },
    ],
  },
  {
    // Tela própria em /m/pessoas/datas-marcos (a rota fixa vale mais que [area]).
    id: "datas-marcos", titulo: "Datas e Marcos",
    resumo: "Aniversários, tempo de casa, experiência, datas comemorativas e campanhas do ano.",
    cor: "oklch(0.62 0.13 150)",
    secoes: [],
  },
  {
    id: "remuneracao", titulo: "Remuneração", resumo: "Cargos e salários, PLR e demais benefícios.",
    cor: "oklch(0.62 0.13 60)",
    secoes: [
      { id: "cargos-salarios", titulo: "Cargos e salários", resumo: "Histórico da folha e ficha de atualização da CTPS.", pendente: true, nota: "Futuramente puxado do histórico da folha." },
      { id: "plr", titulo: "PLR", resumo: "Participação nos lucros e resultados.", pendente: true },
      { id: "outros", titulo: "Outros", resumo: "Demais itens de remuneração.", pendente: true },
    ],
  },
  {
    id: "saude", titulo: "Saúde e Bem-Estar", resumo: "Escuta, exames, convênios, saúde mental e segurança.",
    cor: "oklch(0.62 0.13 305)",
    secoes: [
      {
        id: "escuta", titulo: "Seu espaço de escuta", resumo: "Agende uma conversa reservada.",
        itens: [{ id: "agende", titulo: "Agende", resumo: "Marque seu horário.", pendente: true, nota: "Detalhamento a ser definido pelo Júnior." }],
      },
      {
        id: "exames", titulo: "Exames médicos — NR7", resumo: "Exames ocupacionais realizados e agendados.",
        itens: [
          { id: "realizados", titulo: "Realizados", resumo: "Histórico de exames já realizados.", pendente: true, nota: "Alimentado manualmente pelo Júnior." },
          { id: "agendados", titulo: "Agendados", resumo: "Próximos exames marcados.", pendente: true, nota: "Alimentado manualmente pelo Júnior." },
        ],
      },
      { id: "alimentar", titulo: "Saúde alimentar", resumo: "Orientações sobre alimentação.", pendente: true, nota: "Texto explicativo do Júnior." },
      {
        id: "fisica", titulo: "Saúde física", resumo: "Convênios médico e odontológico e academia.",
        itens: [
          { id: "convenio-medico", titulo: "Convênio médico", resumo: "Como funciona e como utilizar.", pendente: true, nota: "Texto explicativo do Júnior." },
          { id: "convenio-odonto", titulo: "Convênio odontológico", resumo: "Como funciona e como utilizar.", pendente: true, nota: "Texto explicativo do Júnior." },
          { id: "gympass", titulo: "Gympass / Pass Total", resumo: "Acesso a academias e atividades físicas.", pendente: true, nota: "Texto explicativo do Júnior." },
        ],
      },
      {
        id: "roda-vida", titulo: "Roda da Vida", resumo: "Retrato da sua vida em 9 dimensões e um plano de pequenas ações.",
        rota: "/m/pessoas/roda-vida",
      },
      {
        id: "mental", titulo: "Saúde mental — NR1", resumo: "Orientações, diagnóstico e ações.",
        itens: [
          { id: "orientacoes", titulo: "Orientações", resumo: "Medidas iniciais adotadas pela PHD.", pendente: true, nota: "Texto do Júnior." },
          { id: "diagnostico", titulo: "Diagnóstico", resumo: "Como é feito o diagnóstico.", pendente: true, nota: "Texto do Júnior." },
          { id: "acoes", titulo: "Ações", resumo: "Ações em andamento e previstas.", pendente: true, nota: "Texto do Júnior." },
        ],
      },
      { id: "seguranca-trabalho", titulo: "Segurança do trabalho", resumo: "Laudos e normas de segurança da PHD.", pendente: true, nota: "Explicação dos laudos existentes." },
      { id: "seguro-vida", titulo: "Seguro de vida", resumo: "Regras da apólice, para quando precisar.", pendente: true, nota: "Regras da apólice a serem descritas." },
      { id: "programacao-eventos", titulo: "Programação - Eventos", resumo: "1º Circuito PHD Viva com Saúde — 07/11, Parque Villa-Lobos. Inscreva-se!", especial: "evento" },
    ],
  },
  {
    id: "normas", titulo: "Normas e Procedimentos", resumo: "Políticas internas da PHD.",
    cor: "oklch(0.62 0.13 20)",
    secoes: [
      { id: "ausencias", titulo: "Ausências, Horários, Pagamentos e Descontos", resumo: "Horário e ponto, home office, faltas, férias, salário, transporte e benefícios.", texto: TEXTO_AUSENCIAS },
      { id: "alimentacao", titulo: "Alimentação e uso da Copa", resumo: "Café da manhã, marmitas, micro-ondas e cuidado com o espaço de todos.", texto: TEXTO_ALIMENTACAO },
      {
        id: "lgpd", titulo: "Segurança da Informação (LGPD)", resumo: "Cláusulas de proteção de dados, sigilo e termos de consentimento.", texto: TEXTO_LGPD,
        anexos: [{ titulo: "Segurança da Informação — LGPD (documento completo)", descricao: "Cláusulas e termos, como no documento original. PDF, 13 páginas.", href: "/pessoas/normas/seguranca-da-informacao-lgpd.pdf" }],
      },
      { id: "postura", titulo: "Postura e Comportamento", resumo: "Convivência, celular, sigilo, clientes, vestimenta e espaços comuns.", texto: TEXTO_POSTURA },
      { id: "mulheres", titulo: "Respeito e Valorização às Mulheres", resumo: "Atitudes de consideração, maternidade e respeito no dia a dia.", texto: TEXTO_MULHERES },
      { id: "diversidade", titulo: "Política de Respeito à Diversidade", resumo: "Raça, gênero e igualdade de oportunidades. Em construção com a equipe.", texto: TEXTO_DIVERSIDADE },
    ],
  },
  {
    id: "avaliacao", titulo: "Avaliação de Desempenho", resumo: "Período de experiência e avaliação semestral.",
    cor: "oklch(0.62 0.13 100)",
    secoes: [
      { id: "experiencia", titulo: "Período de experiência", resumo: "Como funciona a avaliação nos primeiros meses.", pendente: true, nota: "Texto do Júnior; futuramente preenchido pelo líder." },
      { id: "semestral", titulo: "Avaliação semestral", resumo: "Ciclo semestral de avaliação.", pendente: true, nota: "Texto do Júnior; futuramente preenchido pelo líder." },
    ],
  },
];

// ===== Agenda semanal (tela inicial) =====
// Legenda usada nas marcações do quadro.
export const AGENDA_LEGENDA: { sigla: string; rotulo: string; cor: string }[] = [
  { sigla: "A", rotulo: "Aniversário", cor: "#8b5cf6" },
  { sigla: "T", rotulo: "Tempo de casa", cor: "#6d28d9" },
  { sigla: "D", rotulo: "Data comemorativa", cor: "#64748b" },
  { sigla: "B", rotulo: "Bem-Estar", cor: "#d6336c" },
  { sigla: "C", rotulo: "Confraternização", cor: "#ec4899" },
  { sigla: "E", rotulo: "Emenda de feriado", cor: "#0ea5e9" },
  { sigla: "F", rotulo: "Férias", cor: "#16a34a" },
  { sigla: "L", rotulo: "Licença B.H.", cor: "#f59e0b" },
  { sigla: "R", rotulo: "Reunião interna", cor: "#0f766e" },
];

export interface AgendaDia {
  /** Data no formato YYYY-MM-DD. */
  data: string;
  /** Marcações do dia: siglas da legenda. */
  marcas: { sigla: string; detalhe: string }[];
}

// Preencher semanalmente (exemplo baseado no rascunho da planilha).
export const AGENDA_SEMANA: AgendaDia[] = [
  { data: "2026-08-03", marcas: [{ sigla: "F", detalhe: "Férias: Pedro" }, { sigla: "E", detalhe: "Emenda de feriado" }] },
  { data: "2026-08-04", marcas: [{ sigla: "F", detalhe: "Férias: Pedro" }] },
  { data: "2026-08-05", marcas: [{ sigla: "F", detalhe: "Férias: Débora" }, { sigla: "L", detalhe: "Licença B.H.: Jaison" }] },
  { data: "2026-08-06", marcas: [{ sigla: "F", detalhe: "Férias: Mônica" }, { sigla: "C", detalhe: "Confraternização aniversário PHD" }, { sigla: "R", detalhe: "Reunião interna: encarregados" }] },
  { data: "2026-08-07", marcas: [{ sigla: "F", detalhe: "Férias: Mônica" }, { sigla: "A", detalhe: "Aniversário: Kelly, Ed Carlos" }] },
];

export function getArea(id: string): AreaPessoas | undefined {
  return AREAS.find((a) => a.id === id);
}
export function getSecao(areaId: string, secaoId: string): Secao | undefined {
  return getArea(areaId)?.secoes.find((s) => s.id === secaoId);
}
