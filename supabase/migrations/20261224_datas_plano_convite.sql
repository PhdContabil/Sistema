-- Pessoas › Datas e campanhas, Etapa 2: plano da comissão, convite à equipe, fechamento e avisos à gestão.
--
-- Como as demais tabelas desta área: RLS ligada e SEM acesso para anon/authenticated.
-- Só o servidor (service role) lê e grava; quem vê o quê (plano só para a comissão e a gestão,
-- custo real e histórico só para a gestão) é decidido no servidor.
-- Tudo é por data e por ANO (data_id + ano), como as ideias e a comissão.

-- 1) Roteiro da comissão ----------------------------------------------------------
create table if not exists public.datas_plano (
  data_id bigint not null references public.datas_comemorativas(id) on delete cascade,
  ano smallint not null,
  roteiro text not null default '',
  aviso_enviado_em timestamptz,                 -- quando a gestão mandou o plano à comissão
  atualizado_por text,
  atualizado_em timestamptz not null default now(),
  primary key (data_id, ano)
);

-- 2) Tarefas (quem faz o quê) -------------------------------------------------------
create table if not exists public.datas_tarefas (
  id bigserial primary key,
  data_id bigint not null references public.datas_comemorativas(id) on delete cascade,
  ano smallint not null,
  titulo text not null,
  resp_email text not null,
  resp_nome text not null,
  prazo date,
  status text not null default 'a_fazer' check (status in ('a_fazer', 'em_andamento', 'feita')),
  confirmacao text check (confirmacao in ('aceito', 'ajuda')),   -- resposta do responsável ao aviso
  confirmou_em timestamptz,
  lembrete_em timestamptz,                      -- lembrete de confirmação pendente (3 dias antes do prazo)
  criado_em timestamptz not null default now()
);
create index if not exists datas_tarefas_data_idx on public.datas_tarefas (data_id, ano);

-- 3) Convite à equipe (e-mail em formato de folder) --------------------------------
-- O envio automático nasce DESLIGADO em cada data: a gestão liga quando quiser.
create table if not exists public.datas_convites (
  data_id bigint not null references public.datas_comemorativas(id) on delete cascade,
  ano smallint not null,
  auto boolean not null default false,
  dias_antes integer not null default 45 check (dias_antes between 1 and 365),
  enviado_em timestamptz,
  enviado_por text,
  lembrete_em timestamptz,                      -- lembrete 7 dias antes do fim do prazo
  primary key (data_id, ano)
);

-- 4) Fechamento da data (custo real e nota) — alimenta o histórico dos anos seguintes --
create table if not exists public.datas_fechamento (
  data_id bigint not null references public.datas_comemorativas(id) on delete cascade,
  ano smallint not null,
  custo_real numeric(12,2) not null check (custo_real >= 0),
  nota text,
  encerrado_por text,
  encerrado_em timestamptz not null default now(),
  primary key (data_id, ano)
);

-- 5) Novidades para o resumo diário da gestão ----------------------------------------
create table if not exists public.datas_avisos (
  id bigserial primary key,
  data_id bigint references public.datas_comemorativas(id) on delete cascade,
  ano smallint,
  texto text not null,
  criado_em timestamptz not null default now(),
  enviado_em timestamptz                        -- preenchido quando entra num resumo enviado
);
create index if not exists datas_avisos_pendentes_idx on public.datas_avisos (criado_em) where enviado_em is null;

alter table public.datas_plano enable row level security;
alter table public.datas_tarefas enable row level security;
alter table public.datas_convites enable row level security;
alter table public.datas_fechamento enable row level security;
alter table public.datas_avisos enable row level security;
revoke all on public.datas_plano from anon, authenticated;
revoke all on public.datas_tarefas from anon, authenticated;
revoke all on public.datas_convites from anon, authenticated;
revoke all on public.datas_fechamento from anon, authenticated;
revoke all on public.datas_avisos from anon, authenticated;
revoke all on sequence public.datas_tarefas_id_seq, public.datas_avisos_id_seq from anon, authenticated;

-- 6) Resumo diário à gestão: um lembrete como os outros, nasce desligado -----------------
insert into public.lembretes_config (chave, titulo, descricao, ativo, antecedencia_dias, destinatarios) values
  ('aviso_gestao', 'Novidades de Datas e campanhas',
   'Todo dia: novas ideias, pessoas que entraram na comissão e respostas às tarefas. Só sai quando há novidade.',
   false, 0, '{julia.rodrigues@phdcontabil.com.br,junior@phdcontabil.com.br}')
on conflict (chave) do nothing;
