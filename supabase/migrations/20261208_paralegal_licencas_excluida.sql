-- Paralegal · Painel de Licenças — excluir empresa do painel (ex.: baixada/encerrada).
-- Não apaga a linha: só marca. Assim a sincronização com o Questor não traz a empresa de volta
-- e o histórico continua guardado. Para desfazer: excluida = false.
alter table public.licencas_empresas add column if not exists excluida boolean not null default false;
alter table public.licencas_empresas add column if not exists excluida_motivo text;
alter table public.licencas_empresas add column if not exists excluida_em timestamptz;
alter table public.licencas_empresas add column if not exists excluida_por text;
