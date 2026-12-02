-- Financeiro › Contas a Pagar (faturas lidas pelo código de barras do boleto).
create table if not exists public.fin_contas_pagar (
  id bigserial primary key,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  criado_por text not null,
  fornecedor text not null,
  descricao text,
  categoria text,
  tipo text not null default 'bancario',   -- bancario | arrecadacao | outro
  linha_digitavel text,
  codigo_barras text,
  banco text,
  valor numeric(14,2),
  vencimento date,
  status text not null default 'a_pagar',  -- a_pagar | paga | cancelada
  pago_em date,
  pago_por text,
  anexo text,                               -- bucket ticket-anexos, pasta fin-contas-pagar/
  anexo_nome text,
  obs text
);
create index if not exists fin_contas_pagar_venc_idx on public.fin_contas_pagar (vencimento);
create unique index if not exists fin_contas_pagar_linha_uk on public.fin_contas_pagar (linha_digitavel) where linha_digitavel is not null and status <> 'cancelada';
alter table public.fin_contas_pagar enable row level security;
