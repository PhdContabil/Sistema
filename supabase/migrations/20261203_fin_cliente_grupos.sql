-- Grupos dos clientes no CRM do Questor Zen (exportados da tela do Zen; a API do Zen não traz grupos).
-- Usado no Controle de Inadimplentes para separar por grupo. Um cliente pode estar em vários grupos.
create table if not exists public.fin_cliente_grupos (
  documento text not null,           -- CNPJ ou CPF, só dígitos
  grupo text not null,
  importado_em timestamptz not null default now(),
  importado_por text,
  primary key (documento, grupo)
);
alter table public.fin_cliente_grupos enable row level security;

-- Grupos criados à mão no Núcleo: a importação da planilha não apaga esses.
alter table public.fin_cliente_grupos add column if not exists origem text not null default 'importado';
