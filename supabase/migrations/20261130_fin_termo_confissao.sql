-- Financeiro: histórico do Termo de Confissão de Dívida (um registro por PDF gerado).
create table if not exists public.fin_termo_confissao (
  id bigserial primary key,
  criado_em timestamptz not null default now(),
  criado_por text not null,
  empresas_codigos integer[] not null,
  empresas jsonb not null,          -- [{codigoempresa, nome, cnpj, linhas:[{descricao, competencia, valor, ...}]}]
  devedor_nome text not null,
  devedor jsonb not null default '{}'::jsonb,
  testemunhas jsonb not null default '[]'::jsonb,
  data_termo date,
  pct numeric(5,2) not null default 0,
  parcelas integer not null default 1,
  total numeric(14,2) not null,     -- boletos + custas bancárias
  custas numeric(14,2) not null default 0,
  custa_boleto numeric(10,2) not null default 0,
  com_juros boolean not null default true,
  blocos jsonb not null             -- texto exato do termo (para baixar de novo igual)
);
create index if not exists fin_termo_confissao_empresas_idx on public.fin_termo_confissao using gin (empresas_codigos);
alter table public.fin_termo_confissao enable row level security;
