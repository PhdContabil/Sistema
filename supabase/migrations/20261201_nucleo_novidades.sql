-- Novidades do Núcleo (sino da tela inicial): avisos de atualização por setor.
-- setor = id do setor (contabil, fiscal, trabalhista, financeiro, paralegal, mei, ti) ou 'todos'.
-- T.I. e Diretoria veem todas.
create table if not exists public.nucleo_novidades (
  id bigserial primary key,
  criado_em timestamptz not null default now(),
  criado_por text not null,
  setor text not null default 'todos',
  titulo text not null,
  resumo text not null,
  link text
);
alter table public.nucleo_novidades enable row level security;

create table if not exists public.nucleo_novidades_lidas (
  novidade_id bigint not null references public.nucleo_novidades(id) on delete cascade,
  email text not null,
  lida_em timestamptz not null default now(),
  primary key (novidade_id, email)
);
alter table public.nucleo_novidades_lidas enable row level security;
