-- Paralegal · Painel de Licenças — controle passa a ser feito pelo Núcleo (a planilha deixa de ser usada).
--  * conselho_venc: vencimento do registro no conselho de classe (CREMESP / CRM-SP), mesmo formato dos outros campos.
--  * ativa_questor / origem / a_preencher: empresas novas entram sozinhas a partir do Questor, "A preencher".
--  * licencas_historico: quem alterou o quê e quando (somente acréscimo).
--  * Pessoas físicas (linhas de CPF) saem do controle: não têm licença e carregam dado pessoal.
-- Acesso só pelo servidor (service role); RLS ligado sem policies.

alter table public.licencas_empresas
  add column if not exists conselho_venc text,                           -- "DD/MM/AAAA", "Sem informação"...
  add column if not exists ativa_questor boolean not null default true,  -- false = saiu da carteira ativa do Questor
  add column if not exists origem text not null default 'planilha',      -- 'planilha' (carga inicial) | 'questor' (entrou sozinha)
  add column if not exists a_preencher boolean not null default false;   -- entrou do Questor e ainda não foi preenchida

create table if not exists public.licencas_historico (
  id bigserial primary key,
  licenca_id bigint references public.licencas_empresas(id) on delete set null,
  cod_empresa integer,
  filial integer,
  empresa text,
  campo text not null,                 -- visa | cli | municipal | conselho | inscricao | conselho_venc | observacoes | cadastro
  valor_antes text,
  valor_depois text,
  usuario text,
  em timestamptz not null default now()
);
create index if not exists licencas_historico_licenca_idx on public.licencas_historico (licenca_id, em desc);
alter table public.licencas_historico enable row level security;

-- Pessoas físicas: marcadas "CPF" em VISA, C.L.I. e Municipal na planilha original.
delete from public.licencas_empresas
 where aba = 'todas' and visa = 'CPF' and cli = 'CPF' and municipal = 'CPF';
