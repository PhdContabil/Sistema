-- IRPF (migração do IRPF_Sistema.accdb): recibos (antiga tabela local reciboir) e log de senhas.
create table if not exists public.irpf_recibos (
  cpf text not null, ano text not null, recibo text not null default '',
  atualizado_em timestamptz not null default now(), primary key (cpf, ano)
);
create table if not exists public.irpf_senhas_log (
  id bigserial primary key, cpf text not null, tipo text not null, acao text not null,
  por text not null, em timestamptz not null default now()
);
alter table public.irpf_recibos enable row level security;
alter table public.irpf_senhas_log enable row level security;
