-- Paralegal · Painel de Licenças — marcação manual de MEI/ocultação (a sincronização com o Questor não desfaz).
alter table public.licencas_empresas add column if not exists mei_manual boolean not null default false;
