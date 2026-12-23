-- Pessoas › Datas e campanhas: ideias da equipe, comissão de cada data e ajuste das datas.
--
-- Como as demais tabelas desta área: RLS ligada e SEM acesso para anon/authenticated.
-- Só o servidor (service role) lê e grava; quem pode ver o quê (orçamento só para a
-- gestão, por exemplo) é decidido no servidor antes de devolver os dados.
--
-- Tudo é por data e por ANO (data_id + ano): a mesma data volta todo ano com ideias
-- e comissão próprias, e o que passou fica como histórico.

-- 1) Configuração por data/ano (definida pela gestão) -----------------------------
create table if not exists public.datas_ideias_config (
  data_id bigint not null references public.datas_comemorativas(id) on delete cascade,
  ano smallint not null,
  orcamento numeric(12,2),                                   -- só a gestão vê (ou a comissão, se liberado)
  mostra_orcamento boolean not null default false,
  meta_vagas integer check (meta_vagas is null or meta_vagas > 0),
  -- auto: fecha ao atingir a meta | fechada: gestão fechou | aberta: gestão manteve aberta
  candidaturas text not null default 'auto' check (candidaturas in ('auto', 'fechada', 'aberta')),
  prazo_ideias date,
  atualizado_por text,
  atualizado_em timestamptz not null default now(),
  primary key (data_id, ano)
);

-- 2) Ideias -----------------------------------------------------------------------
create table if not exists public.datas_ideias (
  id bigserial primary key,
  data_id bigint not null references public.datas_comemorativas(id) on delete cascade,
  ano smallint not null,
  autor_email text not null,
  autor_nome text not null,
  nome text not null,
  descricao text not null,
  objetivo text,
  positivos text,
  atencao text,
  custo text,
  publico text not null default 'Apenas colaboradores(as)',
  status text not null default 'analise' check (status in ('analise', 'aprovada', 'guardada', 'nao')),
  decidido_por text,
  decidido_em timestamptz,
  criado_em timestamptz not null default now()
);
create index if not exists datas_ideias_data_idx on public.datas_ideias (data_id, ano);

create table if not exists public.datas_ideias_reacoes (
  ideia_id bigint not null references public.datas_ideias(id) on delete cascade,
  usuario_email text not null,
  tipo text not null check (tipo in ('curti', 'chuva')),
  criado_em timestamptz not null default now(),
  primary key (ideia_id, usuario_email)
);

create table if not exists public.datas_ideias_comentarios (
  id bigserial primary key,
  ideia_id bigint not null references public.datas_ideias(id) on delete cascade,
  autor_email text not null,
  autor_nome text not null,
  texto text not null,
  criado_em timestamptz not null default now()
);
create index if not exists datas_ideias_coment_idx on public.datas_ideias_comentarios (ideia_id);

-- 3) Comissão (voluntários e lista de espera) ---------------------------------------
create table if not exists public.datas_comissao (
  id bigserial primary key,
  data_id bigint not null references public.datas_comemorativas(id) on delete cascade,
  ano smallint not null,
  pessoa_email text not null,
  pessoa_nome text not null,
  nota text,
  espera boolean not null default false,
  entrou_em timestamptz not null default now(),
  unique (data_id, ano, pessoa_email)
);
create index if not exists datas_comissao_data_idx on public.datas_comissao (data_id, ano);

alter table public.datas_ideias_config enable row level security;
alter table public.datas_ideias enable row level security;
alter table public.datas_ideias_reacoes enable row level security;
alter table public.datas_ideias_comentarios enable row level security;
alter table public.datas_comissao enable row level security;
revoke all on public.datas_ideias_config from anon, authenticated;
revoke all on public.datas_ideias from anon, authenticated;
revoke all on public.datas_ideias_reacoes from anon, authenticated;
revoke all on public.datas_ideias_comentarios from anon, authenticated;
revoke all on public.datas_comissao from anon, authenticated;
revoke all on sequence public.datas_ideias_id_seq, public.datas_ideias_comentarios_id_seq, public.datas_comissao_id_seq from anon, authenticated;

-- 4) Ajuste das datas -----------------------------------------------------------------
-- Aniversário PHD mostra "N anos" a partir deste ano-base.
alter table public.datas_comemorativas add column if not exists ano_base smallint;

delete from public.datas_comemorativas where titulo = 'Dia dos Povos Indígenas';

-- 17/12 passa a se repetir todo ano e ganha o nome definitivo.
update public.datas_comemorativas
   set titulo = 'Confraternização de fim de ano', regra = 'anual', mes = 12, dia = 17, data_unica = null
 where titulo = 'Festa de Confraternização' and regra = 'unica';

insert into public.datas_comemorativas (titulo, tipo, regra, mes, dia, criado_por)
select 'Confraternização do 1º semestre', 'confraternizacao', 'anual', 7, 8, 'migracao'
where not exists (select 1 from public.datas_comemorativas where titulo = 'Confraternização do 1º semestre');

insert into public.datas_comemorativas (titulo, tipo, regra, mes, dia, ano_base, criado_por)
select 'Aniversário PHD', 'confraternizacao', 'anual', 11, 26, 2009, 'migracao'
where not exists (select 1 from public.datas_comemorativas where titulo = 'Aniversário PHD');
