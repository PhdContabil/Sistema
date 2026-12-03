-- Fiscal · ISS SP (DAMSP): robô que entra na NFS-e da Prefeitura de São Paulo
-- com a Senha Web do cliente, lê as guias de ISS (emitidas + retidas, a
-- Prefeitura junta as duas), emite as pendentes, guarda o PDF e envia ao Zen
-- (Retenções Municipais) e ao Tareffa.

create table if not exists public.iss_sp_empresas (
  codigoempresa     integer primary key,
  nome              text not null,
  cnpj              text not null,
  -- Login da Senha Web (CPF/CNPJ). A senha fica CIFRADA (AES-256-GCM, mesma
  -- chave do servidor dos certificados de NFS-e) e nunca volta para a tela.
  usuario           text not null,
  senha_enc         text not null,
  ativo             boolean not null default true,
  emitir_auto       boolean not null default true,
  ultima_execucao   timestamptz,
  ultima_competencia text,
  ultimo_status     text,
  ultimo_erro       text,
  criado_por        text,
  criado_em         timestamptz not null default now()
);

create table if not exists public.iss_sp_guias (
  id                bigserial primary key,
  codigoempresa     integer not null references public.iss_sp_empresas(codigoempresa) on delete cascade,
  ccm               text not null,
  razao             text,
  competencia       text not null,            -- 'AAAA-MM' (incidência)
  -- '' enquanto está "a emitir" (a Prefeitura ainda não deu número).
  numero_guia       text not null default '',
  situacao          text not null,            -- 'a_emitir' | 'emitida'
  valor             numeric(14,2),
  vencimento        date,
  emissao           date,
  pdf_path          text,
  zen_documento_id  text,
  zen_erro          text,
  zen_em            timestamptz,
  tareffa_documento_id text,
  tareffa_erro      text,
  tareffa_em        timestamptz,
  atualizado_em     timestamptz not null default now(),
  unique (ccm, competencia, numero_guia)
);
create index if not exists iss_sp_guias_comp on public.iss_sp_guias (competencia);

alter table public.iss_sp_empresas enable row level security;
alter table public.iss_sp_guias enable row level security;

-- PDFs das guias (privado; download só pelo servidor).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('iss-sp-guias', 'iss-sp-guias', false, 5242880, array['application/pdf'])
on conflict (id) do nothing;
