// Registro dos módulos e aplicações do Núcleo Contábil.
// href definido = aplicação já construída; sem href = "Em breve".

export interface AppItem {
  name: string;
  desc: string;
  href?: string;
  /** Submódulo restrito à T.I. (só libera por override individual). */
  apenasTI?: boolean;
  /** Aberto a qualquer pessoa da PHD (mesmo fora do setor do módulo). */
  livre?: boolean;
}

export interface ModuleDef {
  id: string;
  name: string;
  initials: string;
  color: string;
  desc: string;
  apps: AppItem[];
  /** Módulo oculto: só a T.I. vê (nem aparece para os demais). Libera por override individual. */
  apenasTI?: boolean;
}

export const MODULES: ModuleDef[] = [
  {
    id: "fiscal", name: "Fiscal", initials: "FI", color: "#2f5fc4",
    desc: "Apuração de tributos, notas fiscais e obrigações acessórias.",
    apps: [
      { name: "Simples Nacional", desc: "Análise de limite, faturamento, projeção e estouro do Simples.", href: "/m/fiscal/simples" },
      { name: "DCTFWeb", desc: "Obrigadas, situação na Receita, guia, recibo e transmissão (manual ou automática).", href: "/m/fiscal/dctfweb" },
      { name: "Situação Fiscal", desc: "Relatório SITFIS da Receita: pendências, Simples/SIMEI e certidão.", href: "/m/fiscal/situacao-fiscal" },
      { name: "DARE SP", desc: "Guia de ICMS da Sefaz-SP, com multa, juros e envio ao Zen.", href: "/m/fiscal/dare-sp" },
      { name: "Caixa Postal (DEC)", desc: "Mensagens dos domicílios eletrônicos (e-CAC, DEC SP) recebidas pelo Zen.", href: "/m/fiscal/caixa-postal" },
      { name: "ISS SP", desc: "Guias de ISS (DAMSP) da Prefeitura de SP: robô noturno, emissão, PDF e envio ao Zen e Tareffa.", href: "/m/fiscal/iss-sp" },
      { name: "Recálculos", desc: "Guia atualizada (DAS, DCTFWeb, DARF) para nova data de pagamento. Compartilhado com o Trabalhista.", href: "/m/fiscal/recalculos" },
      { name: "Parcelamentos", desc: "Parcelamentos do Simples Nacional (PARCSN, PERT-SN, RELP-SN): parcelas e DAS, um a um ou em lote.", href: "/m/fiscal/parcelamentos" },
      { name: "Notas Fiscais", desc: "NFS-e de clientes do Simples pelo Portal Nacional (certificado da PHD + procuração) e lançamento no Questor.", href: "/m/fiscal/notas-fiscais" },
      { name: "SPED Fiscal", desc: "Geração, validação e transmissão dos arquivos." },
      { name: "Obrigações Acessórias", desc: "Controle de entregas e prazos por cliente.", href: "/m/fiscal/obrigacoes-acessorias" },
    ],
  },
  {
    id: "pessoas", name: "Pessoas", initials: "PE", color: "#3f9142",
    desc: "Nossa gente: cultura, comunicação, saúde, normas e desenvolvimento.",
    apps: [
      { name: "Meu perfil", desc: "Preencha seus dados: foto, histórico, formação e cursos.", href: "/m/pessoas/meu-perfil" },
      { name: "Férias", desc: "Solicite seus períodos e acompanhe a aprovação.", href: "/m/pessoas/ferias" },
      { name: "Aprovar férias", desc: "Encarregados avaliam as solicitações do setor.", href: "/m/pessoas/ferias/aprovacoes" },
      { name: "Agenda", desc: "Linha do tempo do mês: férias, ausências, aniversários e datas comemorativas.", href: "/m/pessoas/agenda" },
      { name: "Datas e Marcos", desc: "Aniversários, tempo de casa, experiência, datas comemorativas e campanhas.", href: "/m/pessoas/datas-marcos" },
      { name: "Ponto Digital", desc: "Registre seu ponto sem sair do sistema.", href: "/m/pessoas/ponto" },
      { name: "Sobre nós", desc: "História, hierarquia e cultura da PHD.", href: "/m/pessoas/sobre-nos" },
      { name: "Pessoas", desc: "Quem é quem, por setor.", href: "/m/pessoas/pessoas" },
      { name: "Comunicação", desc: "Férias, ausências, reuniões e confraternizações.", href: "/m/pessoas/comunicacao" },
      { name: "Remuneração", desc: "Cargos e salários, PLR e benefícios.", href: "/m/pessoas/remuneracao" },
      { name: "Saúde e Bem-Estar", desc: "Escuta, exames, convênios e saúde mental.", href: "/m/pessoas/saude" },
      { name: "Roda da Vida", desc: "Retrato pessoal em 9 dimensões — dentro de Saúde e Bem-Estar.", href: "/m/pessoas/roda-vida" },
      { name: "Normas e Procedimentos", desc: "Políticas internas da PHD.", href: "/m/pessoas/normas" },
      { name: "Avaliação de Desempenho", desc: "Experiência e avaliação semestral.", href: "/m/pessoas/avaliacao" },
      { name: "Oportunidade de Emprego e Desenvolvimento", desc: "Vagas internas: indique um profissional ou manifeste seu interesse.", href: "/m/pessoas/oportunidades" },
    ],
  },
  {
    id: "trabalhista", name: "Trabalhista", initials: "TR", color: "#1f8f76",
    desc: "Folha de pagamento, eSocial e rotinas de departamento pessoal.",
    apps: [
      { name: "Folha de Pagamento", desc: "Cálculo de salários, encargos e benefícios.", href: "/m/trabalhista/folha-pagamento" },
      { name: "eSocial", desc: "Eventos, envios e retornos ao governo.", href: "/m/trabalhista/esocial" },
      { name: "DCTFWeb", desc: "Compartilhada com o Fiscal: obrigadas, situação, guia, recibo e transmissão.", href: "/m/trabalhista/dctfweb" },
      { name: "Recálculos", desc: "Compartilhado com o Fiscal: guia atualizada (DCTFWeb, DAS, DARF) para nova data de pagamento.", href: "/m/trabalhista/recalculos" },
      { name: "Convenções Coletivas", desc: "Sindicatos por nome e CNPJ, pesquisas programadas e consulta de convenções, acordos e aditivos no Mediador.", href: "/m/trabalhista/convencoes" },
      { name: "Admissões", desc: "Registro e onboarding de novos colaboradores." },
      { name: "Férias e 13º", desc: "Programação, avisos e cálculos." },
      { name: "Rescisões", desc: "Cálculo de verbas e homologação." },
      { name: "Ponto Eletrônico", desc: "Apuração de jornadas e horas extras." },
    ],
  },
  {
    id: "financeiro", name: "Financeiro", initials: "FN", color: "#1f9c9c",
    desc: "Conciliação de honorários, contas e fluxo de caixa.",
    apps: [
      { name: "Conciliação de Honorários", desc: "Honorários contratados x movimento real de cada setor.", href: "/m/financeiro/conciliacao" },
      { name: "Análise de Dissídio", desc: "Perfil das empresas por ano e simulação do reajuste anual.", href: "/m/financeiro/dissidio" },
      { name: "Emissão NFS-e PHD", desc: "Notas da PHD no Portal Nacional: emite uma a uma, gera o PDF e publica no Zen.", href: "/m/financeiro/nfse" },
      { name: "Solicitações Financeiras", desc: "Pedidos de compra, reembolso, VT e outros para o Financeiro.", href: "/m/financeiro/solicitacoes", livre: true },
      { name: "Termo de Confissão de Dívida", desc: "Gera o contrato com as empresas e os boletos em aberto, em PDF.", href: "/m/financeiro/confissao-divida" },
      { name: "Distrato", desc: "Distrato de prestação de serviços com os dados do Questor e os boletos em aberto, em PDF.", href: "/m/financeiro/distrato" },
      { name: "Controle de Inadimplentes", desc: "Clientes com honorários vencidos, com juros e multa, por faixa de atraso.", href: "/m/financeiro/inadimplentes" },
      { name: "Contas a Pagar", desc: "Faturas e boletos a pagar: lê o código de barras e mostra o que vence.", href: "/m/financeiro/contas-pagar" },
      { name: "Contas a Receber", desc: "Títulos a receber do Questor: baixa, estorno, prorrogação e título avulso.", href: "/m/financeiro/contas-receber" },
      { name: "Cobrança Bancária", desc: "Remessa dos boletos ao banco e retorno com baixa automática dos pagos.", href: "/m/financeiro/cobranca-bancaria" },
      { name: "Faturamento em Lote", desc: "Notas REC, títulos e boletos das mensalidades da competência, de uma vez.", href: "/m/financeiro/faturamento-lote" },
      { name: "Excedentes da Folha", desc: "Funcionários acima da franquia do contrato e o valor a faturar.", href: "/m/financeiro/excedentes" },
      { name: "Reajuste de Honorários", desc: "Reajuste anual em lote dos serviços fixos, com prévia por cliente.", href: "/m/financeiro/reajuste" },
      { name: "Fluxo de Caixa", desc: "Projeção de entradas e saídas por período." },
      { name: "Conciliação Bancária", desc: "Cruzamento automático de extratos." },
      { name: "DRE Gerencial", desc: "Resultados e margens por período." },
    ],
  },
  {
    id: "paralegal", name: "Paralegal", initials: "PL", color: "#7a5fc0",
    desc: "Certidões, processos, prazos e gestão documental.",
    apps: [
      { name: "Societário", desc: "Processos societários, empresas e atos societários — migrado do Societário PHD.", href: "/m/societario" },
      { name: "Certidões", desc: "Emissão e monitoramento de regularidade." },
      { name: "Processos", desc: "Acompanhamento de andamentos e diligências." },
      { name: "Prazos", desc: "Agenda de vencimentos e alertas." },
      { name: "Painel Gerencial", desc: "Onde está cada processo, o que falta e os prazos perto de vencer — direto do Societário.", href: "/m/paralegal/painel-gerencial", apenasTI: true },
      { name: "Procurações", desc: "Procurações eletrônicas do e-CAC: vigência e serviços por cliente.", href: "/m/paralegal/procuracoes" },
      { name: "Painel de Licenças", desc: "VISA, C.L.I., licença Municipal e conselho de classe por empresa: o que tem, o que falta e o que precisa renovar.", href: "/m/paralegal/licencas" },
      { name: "Documentos", desc: "Repositório digital por cliente." },
      { name: "Robô Zen", desc: "Varre contratos no SharePoint e cadastra no Questor Zen (Edoc).", href: "/m/paralegal/robo-zen" },
      { name: "Controle", desc: "Clientes, contratos, ordens de serviço, indicações e roteiro de troca — migrado do Paralegal System.", href: "/m/paralegal/controle" },
      { name: "Protocolos", desc: "Registro de protocolos em órgãos públicos." },
    ],
  },
  {
    id: "contabil", name: "Contábil", initials: "CT", color: "#c47a2f",
    desc: "Lançamentos, balancetes, demonstrações e SPED Contábil.",
    apps: [
      { name: "Consolidação Departamental", desc: "O que cada empresa movimentou x o que foi contabilizado, mês a mês.", href: "/m/contabil/consolidacao" },
      { name: "Sistema Contábil", desc: "Informe de rendimentos, ganho de capital e lucros distribuídos lançados no Questor.", href: "/m/contabil/informe-rendimentos" },
      { name: "Painel: Lucros por Presunção", desc: "Painel de lucros por presunção, direto do Power BI.", href: "/m/contabil/painel-lucros-presuncao" },
      { name: "Lançamentos", desc: "Registro de partidas dobradas e lotes." },
      { name: "Balancete", desc: "Verificação de saldos e conferência." },
      { name: "Balanço Patrimonial", desc: "Demonstrações contábeis do período." },
      { name: "Plano de Contas", desc: "Estrutura e classificação contábil." },
      { name: "Conciliações", desc: "Fechamento e conferência de contas." },
      { name: "SPED Contábil", desc: "Geração de ECD e ECF." },
    ],
  },
  {
    id: "mei", name: "MEI", initials: "ME", color: "#c2410c",
    desc: "Carteira MEI: acompanhamento, obrigações e indicadores do setor.",
    apps: [
      { name: "Painel MEI", desc: "Indicadores da carteira, direto do Power BI.", href: "/m/mei/painel" },
      { name: "Sistema MEI", desc: "Clientes, ficha, avulsos, notas e relatórios da carteira MEI. Setor MEI, Diretoria e T.I.", href: "/m/mei/sistema" },
    ],
  },
  {
    id: "irpf", name: "IRPF", initials: "IR", color: "#0f766e", apenasTI: true,
    desc: "Declarações de Imposto de Renda Pessoa Física.",
    apps: [
      { name: "Sistema IRPF", desc: "Controle das declarações, clientes, senhas, procurações, DARF e O.S. Substitui o Access.", href: "/m/irpf/sistema" },
      { name: "Painel IRPF", desc: "Indicadores das declarações do ano: status, responsáveis e prazos." },
      { name: "Portal do cliente", desc: "Pedidos de documentos e pendências enviados ao cliente." },
    ],
  },
  {
    id: "integracao", name: "Integração", initials: "IN", color: "#0e7490",
    desc: "Onboarding de clientes: checklist por departamento, CRM, serviços e pontuação.",
    apps: [
      { name: "Painel de Integração", desc: "Abertura, troca, reenquadramento, reintegração, saída e prospecção — visão macro e painéis por cliente.", href: "/m/integracao/painel" },
    ],
  },
  {
    id: "tecnologia", name: "Tecnologia e Inovação", initials: "TI", color: "#5a5fc4",
    desc: "Chamados, inventário, acessos e as ferramentas que sustentam o escritório.",
    apps: [
      { name: "Tickets", desc: "Chamados de cada setor, do backlog à finalização.", href: "/m/tecnologia/tickets" },
      { name: "Dúvidas Frequentes", desc: "Respostas rápidas para as dúvidas mais comuns de T.I.", href: "/m/tecnologia/duvidas" },
      { name: "Usuários por setor", desc: "Setor de cada pessoa — define o acesso aos módulos do Núcleo.", href: "/m/tecnologia/usuarios" },
      { name: "Inventário de TI", desc: "Equipamentos, licenças e a quem estão alocados.", href: "/m/tecnologia/inventario" },
      { name: "Integra Contador", desc: "Certificado A1 da PHD e credenciais do SERPRO (Situação Fiscal, Procurações, DCTFWeb).", href: "/m/tecnologia/integra-contador" },
      { name: "Catálogo de Sistemas", desc: "Sistemas em uso, responsáveis, quem tem acesso e controle da API Questor.", href: "/m/tecnologia/catalogo" },
      { name: "Acessos ao Núcleo", desc: "Módulos e submódulos mais abertos, e por quem. Só T.I. e Diretoria.", href: "/m/tecnologia/acessos" },
      { name: "Base de Conhecimento", desc: "Tutoriais e procedimentos de TI para o time." },
    ],
  },
];

export function getModule(id: string): ModuleDef | undefined {
  return MODULES.find((m) => m.id === id);
}

export function appInitials(name: string): string {
  const w = name.replace(/[^A-Za-zÀ-ú ]/g, "").trim().split(/\s+/);
  return ((w[0]?.[0] || "") + (w[1]?.[0] || w[0]?.[1] || "")).toUpperCase();
}
