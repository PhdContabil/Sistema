-- Régua de cobrança automática por WhatsApp (ticket #1461)
create table if not exists cobranca_config (
  id int primary key default 1 check (id = 1),
  ativo boolean not null default false,
  intervalo int not null default 2,
  limite_dia int not null default 60,
  escritorios int[] not null default '{1,893}',
  textos jsonb not null default '{}'::jsonb,
  atualizado_por text, atualizado_em timestamptz default now()
);
insert into cobranca_config (id) values (1) on conflict do nothing;
create table if not exists cobranca_envios (
  id bigserial primary key,
  data date not null,
  criado_em timestamptz not null default now(),
  escritorio int not null, codigocliente int not null, cliente text,
  telefone text, nivel text not null, qtd int, valor numeric(14,2), documentos text, titulos jsonb,
  texto text, status text not null, erro text, enviado_em timestamptz, por text
);
create index if not exists cobranca_envios_cli on cobranca_envios (escritorio, codigocliente, data desc);
create index if not exists cobranca_envios_data on cobranca_envios (data desc, status);
create table if not exists cobranca_pausas (
  escritorio int not null, codigocliente int not null, cliente text, motivo text, ate date,
  criado_por text, criado_em timestamptz not null default now(),
  primary key (escritorio, codigocliente)
);
alter table cobranca_config enable row level security;
alter table cobranca_envios enable row level security;
alter table cobranca_pausas enable row level security;
-- Celular informado no Núcleo (vale antes do cadastro do Questor)
create table if not exists cobranca_contatos (
  escritorio int not null, codigocliente int not null, cliente text, celular text not null,
  atualizado_por text, atualizado_em timestamptz not null default now(),
  primary key (escritorio, codigocliente)
);
alter table cobranca_contatos enable row level security;
