-- ISS SP: o robô passa a rodar num PC da PHD (a Prefeitura de SP derruba
-- conexões vindas da nuvem). O Núcleo guarda a fila; o robô local pede o
-- próximo trabalho, fala com a Prefeitura e devolve guias + PDFs.

alter table public.iss_sp_empresas
  add column if not exists solicitado_em      timestamptz,   -- "Rodar agora" / "Emitir guia" na tela
  add column if not exists solicitado_comp    text,
  add column if not exists solicitado_emitir  boolean not null default false,
  add column if not exists reservado_ate      timestamptz;   -- robô pegou e está trabalhando

-- Robô local autorizado (um só). O token fica só no PC; aqui vai o hash.
create table if not exists public.iss_sp_agente (
  id              integer primary key default 1 check (id = 1),
  token_hash      text not null,
  maquina         text,
  ativado_por     text,
  ativado_em      timestamptz not null default now(),
  ultimo_contato  timestamptz
);
alter table public.iss_sp_agente enable row level security;
