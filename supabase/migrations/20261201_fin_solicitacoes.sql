-- Financeiro › Solicitações Financeiras: pedidos de compra, reembolso, VT e outros.
-- Quem vê tudo: Financeiro (Débora, Graciele, Eloiza), T.I. e Diretoria. Os demais só os próprios.
create table if not exists public.fin_solicitacoes (
  id bigserial primary key,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  criado_por text not null,
  criado_por_nome text,
  categoria text not null default 'compra',      -- compra | reembolso | vt | outros
  item text not null,
  descricao text,
  valor numeric(14,2),
  link text,
  status text not null default 'aberta',         -- aberta | em_analise | aprovada | recusada | concluida
  status_por text,
  status_em timestamptz
);
create index if not exists fin_solicitacoes_criado_por_idx on public.fin_solicitacoes (criado_por);
alter table public.fin_solicitacoes enable row level security;

create table if not exists public.fin_solic_anexos (
  id bigserial primary key,
  solicitacao_id bigint not null references public.fin_solicitacoes(id) on delete cascade,
  criado_em timestamptz not null default now(),
  criado_por text not null,
  caminho text not null,                          -- bucket ticket-anexos, pasta fin-solicitacoes/
  nome text,
  tipo text
);
create index if not exists fin_solic_anexos_sol_idx on public.fin_solic_anexos (solicitacao_id);
alter table public.fin_solic_anexos enable row level security;

create table if not exists public.fin_solic_comentarios (
  id bigserial primary key,
  solicitacao_id bigint not null references public.fin_solicitacoes(id) on delete cascade,
  criado_em timestamptz not null default now(),
  autor text not null,
  autor_nome text,
  texto text not null
);
create index if not exists fin_solic_coment_sol_idx on public.fin_solic_comentarios (solicitacao_id);
alter table public.fin_solic_comentarios enable row level security;

-- Vários itens por solicitação (nome, quantidade, valor unitário, link, descrição).
alter table public.fin_solicitacoes add column if not exists itens jsonb not null default '[]'::jsonb;

-- E-mail ao Financeiro ao criar.
alter table public.fin_solicitacoes add column if not exists email_enviado_em timestamptz;
alter table public.fin_solicitacoes add column if not exists email_de text;

-- Dados para receber o reembolso (Pix ou conta), só quando categoria = reembolso.
alter table public.fin_solicitacoes add column if not exists reembolso jsonb;

-- Recibo do reembolso (colaborador, CPF, empresa pagadora 725/893...), preenchido pelo Financeiro.
alter table public.fin_solicitacoes add column if not exists recibo jsonb;
