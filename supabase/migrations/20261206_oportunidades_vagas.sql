-- Pessoas > Oportunidade de Emprego e Desenvolvimento.
-- Vagas internas + manifestações de interesse / indicações (confidenciais).
-- RLS ligado e sem políticas: acesso só pelo servidor (service role).

create table if not exists public.opv_vagas (
  id uuid primary key default gen_random_uuid(),
  titulo text not null,
  area text not null default '',
  nivel text not null default '',
  descricao text not null default '',
  atribuicoes text[] not null default '{}',
  conhecimentos text[] not null default '{}',
  habilidades text[] not null default '{}',
  aberta boolean not null default true,
  criado_por text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.opv_respostas (
  id uuid primary key default gen_random_uuid(),
  vaga_id uuid not null references public.opv_vagas(id) on delete cascade,
  tipo text not null check (tipo in ('interesse', 'indicacao')),
  autor_email text not null,
  autor_nome text,
  respostas jsonb not null default '{}'::jsonb,
  curriculo_path text,
  curriculo_nome text,
  status text not null default 'novo' check (status in ('novo', 'em_analise', 'contatado', 'encerrado')),
  anotacao text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists opv_respostas_vaga_idx on public.opv_respostas (vaga_id, created_at desc);

alter table public.opv_vagas enable row level security;
alter table public.opv_respostas enable row level security;

-- Bucket privado dos currículos (download só por URL assinada, gerada no servidor).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('opv-curriculos', 'opv-curriculos', false, 10485760, array[
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
])
on conflict (id) do nothing;

-- Vaga inicial (aberta).
insert into public.opv_vagas (titulo, area, nivel, descricao, atribuicoes, conhecimentos, habilidades, aberta, criado_por)
select 'Auxiliar — Integração de Novos Clientes', 'Integração de Novos Clientes', 'Auxiliar', '',
  array[
    'Atendimento ao cliente por telefone, chat e presencialmente',
    'Elaboração e edição de e-mails e cartas',
    'Preparação de materiais e apresentações em PowerPoint',
    'Levantamento e controle de débitos e da situação fiscal das empresas',
    'Recálculo de tributos federais, estaduais e municipais',
    'Relacionamento/comunicação com outros setores'
  ],
  array[
    'Estar cursando curso técnico ou graduação em Contabilidade ou áreas de Tecnologia da Informação',
    'Conhecimento do Pacote Office (Word, Excel e PowerPoint)',
    'Boa capacidade de comunicação escrita e domínio da língua portuguesa'
  ],
  array[
    'Boa comunicação e relacionamento interpessoal',
    'Proatividade e iniciativa',
    'Organização e atenção aos detalhes',
    'Responsabilidade e assiduidade'
  ],
  true, 'seed'
where not exists (select 1 from public.opv_vagas);

-- Acesso inicial: app marcado como apenasTI em lib/modules.ts + liberação individual do Junior.
insert into public.ticket_user_permissoes (email, modulo_id, app_nome, nivel)
select 'junior@phdcontabil.com.br', 'pessoas', 'Oportunidade de Emprego e Desenvolvimento', 'liberado'
where not exists (
  select 1 from public.ticket_user_permissoes
  where email ilike 'junior@phdcontabil.com.br' and modulo_id = 'pessoas' and app_nome = 'Oportunidade de Emprego e Desenvolvimento'
);
