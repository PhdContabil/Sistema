-- Paralegal · Painel de Licenças (VISA, C.L.I. e licença Municipal).
-- Origem: planilha "Controle VISA, C.L.I. e licença Municipal" (SharePoint · Legalização).
-- Os textos da planilha são gravados COMO ESTÃO (colunas visa/cli/municipal...); a tela só interpreta.
-- Acesso só pelo servidor (service role); RLS ligado sem policies, como as demais tabelas.
-- Linhas de pessoa física (CPF) NÃO são importadas: não têm licença e carregam dado pessoal.

create table if not exists public.licencas_empresas (
  id bigserial primary key,
  aba text not null default 'todas',      -- 'todas' (aba "Todas as Empresas") | 'medicos' (aba "Serviços medicos")
  cod_empresa integer not null,
  filial integer not null default 1,
  empresa text not null,
  cnpj text,                              -- como veio da planilha (algumas linhas têm formato fora do padrão)
  municipio text,
  uf text,
  cnae text,
  visa text,                              -- texto original: data, "Sem informação", "DEFERIDO SEM DATA"...
  cli text,                               -- texto original: data, "Sem C.L.I.", "Cassado/Vencido"...
  municipal text,                         -- texto original (só aba 'todas'); "C.L.I." = vale a C.L.I.
  conselho text,
  inscricao text,                         -- n.º de inscrição no conselho
  observacoes text,
  atividade text,                         -- só aba 'medicos'
  tipo_atividade text,                    -- só aba 'medicos': Principal | Secundária
  estabelecimento text,                   -- só aba 'medicos': Estabelecido | não estabelecido
  ordem integer not null default 0,       -- posição na planilha
  atualizado_em timestamptz not null default now(),
  atualizado_por text,
  unique (aba, cod_empresa, filial)
);
create index if not exists licencas_empresas_aba_idx on public.licencas_empresas (aba);
create index if not exists licencas_empresas_municipio_idx on public.licencas_empresas (municipio);
alter table public.licencas_empresas enable row level security;

-- Aba "Planilha2": CNAE -> conselho profissional (referência).
create table if not exists public.licencas_cnae_conselho (
  id bigserial primary key,
  cnae text not null,
  conselho text not null,
  ordem integer not null default 0
);
create index if not exists licencas_cnae_conselho_cnae_idx on public.licencas_cnae_conselho (cnae);
alter table public.licencas_cnae_conselho enable row level security;
