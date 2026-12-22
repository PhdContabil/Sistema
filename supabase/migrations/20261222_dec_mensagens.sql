-- Caixa Postal (DEC) do Questor Novo Zen: mensagens recebidas pelo webhook
-- /api/webhooks/zen/caixa-postal. Só o servidor (service role) lê e grava.
create table if not exists dec_mensagens (
  id_documento   bigint primary key,          -- IdCodigoDocumento do Zen
  cnpj           text,
  empresa        text,
  id_empresa_zen integer,
  domicilio      text,                         -- PastaPrincipal
  subpasta       text,
  assunto        text,
  status         text,
  lido           boolean,
  relevante      boolean,
  enviada_em     timestamptz,
  exibida_ate    timestamptz,
  link           text,
  protocolo      text,
  tags           jsonb,
  tipo_movimento integer,                      -- 0 inserido, 1 editado
  criado_zen     timestamptz,
  setor          text,                         -- destino (a definir: fiscal, trabalhista...)
  payload        jsonb not null,
  recebido_em    timestamptz not null default now(),
  atualizado_em  timestamptz not null default now()
);
create index if not exists dec_mensagens_cnpj on dec_mensagens (cnpj);
create index if not exists dec_mensagens_enviada on dec_mensagens (enviada_em desc);
alter table dec_mensagens enable row level security;
