-- Integração (onboarding de clientes da PHD).
-- Acesso só pelo servidor (service role); RLS ligado sem policies, como as demais tabelas.

-- Modelo do checklist da Integração Interna (itens padrão, editável).
create table if not exists public.integ_modelo_item (
  chave text primary key,              -- ex.: 'dp_cadastro'
  departamento text not null,          -- COM | FIN | DP | FSC | IRPF | CTB | PARA
  rotulo text not null,
  tipo text not null default 'status', -- 'status' (pend/ok/urgente) | 'contrato' (em_andamento/enviado/assinado)
  ordem integer not null default 0,
  ativo boolean not null default true
);
alter table public.integ_modelo_item enable row level security;

-- Uma integração por cliente/processo.
create table if not exists public.integ_integracao (
  id bigserial primary key,
  tipo text not null default 'abertura',      -- abertura | troca | reenquadramento | reintegracao | saida | prospeccao
  empresa text not null,
  data_ref date not null default current_date, -- mês/ano da integração
  status text not null default 'acomodacao',   -- concluida | emergencia | acomodacao | manutencao
  exemplo boolean not null default false,      -- dado de demonstração (pode apagar)
  empresa_dados jsonb not null default '{}'::jsonb, -- razão social, endereço, responsáveis, senhas_obs (NUNCA senha), procurações, perfil...
  servicos jsonb not null default '[]'::jsonb,       -- [{id, nome, marcado, valor, obs}]
  vencimento date,
  externa jsonb not null default '{}'::jsonb,        -- Integração Externa: {videos, app, duvidas, ..., obs}
  criado_em timestamptz not null default now(),
  criado_por text,
  atualizado_em timestamptz not null default now(),
  atualizado_por text
);
create index if not exists integ_integracao_data_idx on public.integ_integracao (data_ref);
alter table public.integ_integracao enable row level security;

-- Checklist da Integração Interna (cópia do modelo por integração).
create table if not exists public.integ_checklist (
  id bigserial primary key,
  integracao_id bigint not null references public.integ_integracao(id) on delete cascade,
  item_chave text not null,
  departamento text not null,
  rotulo text not null,
  tipo text not null default 'status',
  ordem integer not null default 0,
  valor text not null default 'pend',  -- pend | ok | urgente | em_andamento | enviado | assinado
  origem text not null default 'manual', -- manual | tareffa (sincronização futura)
  id_externo text,                       -- id da tarefa no Tareffa, quando houver
  atualizado_em timestamptz not null default now(),
  atualizado_por text,
  unique (integracao_id, item_chave)
);
alter table public.integ_checklist enable row level security;

-- CRM: registros de relacionamento.
create table if not exists public.integ_crm (
  id bigserial primary key,
  integracao_id bigint not null references public.integ_integracao(id) on delete cascade,
  data date not null default current_date,
  categoria text not null default 'tratativas', -- expectativas | tratativas | reunioes | comunicacao
  descricao text not null,
  criado_em timestamptz not null default now(),
  criado_por text
);
create index if not exists integ_crm_integracao_idx on public.integ_crm (integracao_id);
alter table public.integ_crm enable row level security;

-- Itens padrão.
insert into public.integ_modelo_item (chave, departamento, rotulo, tipo, ordem) values
  ('com_comunicacao',  'COM',  'Comunicação interna', 'status', 10),
  ('com_reuniao',      'COM',  'Reunião inicial', 'status', 20),
  ('com_contrato',     'COM',  'Contrato de prestação', 'contrato', 30),
  ('com_apresentacao', 'COM',  'Apresentação', 'status', 40),
  ('fin_cadastro',     'FIN',  '$ cadastro', 'status', 110),
  ('fin_recebimento',  'FIN',  '$ recebimento', 'status', 120),
  ('dp_cadastro',      'DP',   'Cadastro', 'status', 210),
  ('dp_contato',       'DP',   '1º contato', 'status', 220),
  ('dp_fechamento',    'DP',   '1º fechamento', 'status', 230),
  ('dp_diagnostico',   'DP',   'Diagnóstico', 'status', 240),
  ('dp_prolabore',     'DP',   'Pró-labore', 'status', 250),
  ('dp_reuniao',       'DP',   'Reunião', 'status', 260),
  ('fsc_cadastro',     'FSC',  'Cadastro', 'status', 310),
  ('fsc_contato',      'FSC',  '1º contato', 'status', 320),
  ('fsc_fechamento',   'FSC',  '1º fechamento', 'status', 330),
  ('fsc_diagnostico',  'FSC',  'Diagnóstico', 'status', 340),
  ('fsc_reuniao',      'FSC',  'Reunião', 'status', 350),
  ('irpf_socios',      'IRPF', 'Sócios', 'status', 410),
  ('ctb_cadastro',     'CTB',  'Cadastro', 'status', 510),
  ('ctb_contato',      'CTB',  '1º contato', 'status', 520),
  ('ctb_fechamento',   'CTB',  '1º fechamento', 'status', 530),
  ('ctb_diagnostico',  'CTB',  'Diagnóstico', 'status', 540),
  ('ctb_reuniao',      'CTB',  'Reunião', 'status', 550)
on conflict (chave) do nothing;

-- Dados de EXEMPLO (exemplo = true). Para remover:
--   delete from public.integ_integracao where exemplo;
do $$
declare v_id bigint;
begin
  if not exists (select 1 from public.integ_integracao where exemplo) then
    insert into public.integ_integracao (tipo, empresa, data_ref, status, exemplo, empresa_dados, servicos, vencimento, externa, criado_por)
    values ('abertura', '[EXEMPLO] PHD Contábil', '2026-01-01', 'acomodacao', true,
      '{"razao_social":"PHD Contábil (exemplo)","telefone":"(00) 0000-0000","responsaveis":{"dp":"Ana","fiscal":"Bruno","paralegal":"Carla","contabil":"Diego"},"comercial":"Eduardo","senhas_obs":"Guardadas no cofre de senhas da PHD (exemplo)"}',
      '[{"id":"fiscal","nome":"Escrituração Fiscal","marcado":true,"valor":500,"obs":""},{"id":"folha","nome":"Folha de Pagamento","marcado":true,"valor":350,"obs":""}]',
      '2026-02-10', '{"videos":true,"app":false,"duvidas":true}', 'exemplo')
    returning id into v_id;
    insert into public.integ_checklist (integracao_id, item_chave, departamento, rotulo, tipo, ordem, valor)
      select v_id, chave, departamento, rotulo, tipo, ordem,
        case when tipo = 'contrato' then 'assinado' when ordem % 3 = 0 then 'urgente' when ordem % 20 = 10 then 'ok' else 'pend' end
      from public.integ_modelo_item where ativo;
    insert into public.integ_crm (integracao_id, data, categoria, descricao, criado_por) values
      (v_id, '2026-01-15', 'reunioes', 'Reunião inicial com os sócios (exemplo).', 'exemplo');

    insert into public.integ_integracao (tipo, empresa, data_ref, status, exemplo, empresa_dados, externa, criado_por)
    values ('troca', '[EXEMPLO] Fashion Hair', '2026-02-01', 'emergencia', true,
      '{"razao_social":"Fashion Hair (exemplo)","indicado_por":"Cliente atual (exemplo)"}', '{"videos":false}', 'exemplo')
    returning id into v_id;
    insert into public.integ_checklist (integracao_id, item_chave, departamento, rotulo, tipo, ordem, valor)
      select v_id, chave, departamento, rotulo, tipo, ordem,
        case when tipo = 'contrato' then 'enviado' when ordem % 20 = 10 then 'ok' when ordem % 4 = 0 then 'urgente' else 'pend' end
      from public.integ_modelo_item where ativo;
    insert into public.integ_crm (integracao_id, data, categoria, descricao, criado_por) values
      (v_id, '2026-02-03', 'expectativas', 'Cliente quer folha fechada até o dia 5 (exemplo).', 'exemplo');
  end if;
end $$;
