-- Pessoas > Oportunidades: informações da vaga (regime, modalidade, horário, local,
-- remuneração) e benefícios. Aditiva; campos opcionais.
alter table public.opv_vagas
  add column if not exists regime text,
  add column if not exists modalidade text,
  add column if not exists horario text,
  add column if not exists local_trabalho text,
  add column if not exists remuneracao text,
  add column if not exists beneficios text[] not null default '{}',
  add column if not exists beneficios_obs text;

-- Preenche as vagas existentes com o padrão PHD.
update public.opv_vagas set
  regime = 'CLT', modalidade = 'Presencial 4 dias, Home 1 dia',
  horario = 'Segunda a sexta das 8h às 17h20min', local_trabalho = 'Taboão da Serra - SP',
  remuneracao = 'A combinar',
  beneficios = array['VT/Transporte próprio da empresa','VR (R$ 37 por dia)','Plano de saúde Sulamérica','Plano odontológico Sulamérica','Seguro de vida','Café da manhã','PLR','Gympass / TotalPass'],
  beneficios_obs = 'Sem desconto';
