-- Pessoas · aniversários e tempo de casa gravados direto na agenda do Outlook de quem pediu.
-- Cada evento criado pelo Núcleo fica registrado aqui (pelo id do Graph) para não duplicar
-- e para apagar quando a data deixar de valer (pessoa saiu, data corrigida).
create table if not exists public.pessoas_agenda_outlook (
  email text not null,
  ref text not null,
  data date not null,
  titulo text not null,
  graph_id text not null,
  criado_em timestamptz not null default now(),
  primary key (email, ref)
);
alter table public.pessoas_agenda_outlook enable row level security;
revoke all on public.pessoas_agenda_outlook from anon, authenticated;
