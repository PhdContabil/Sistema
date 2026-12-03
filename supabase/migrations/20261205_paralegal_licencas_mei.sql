-- Paralegal · Painel de Licenças — MEI fica fora do controle (o setor MEI tem o seu próprio).
-- A marcação é refeita a cada sincronização com o Questor, a partir da lista oficial de MEI
-- (/mei/empresas). Nada é apagado: a linha continua no banco, só some das telas e do relatório.
alter table public.licencas_empresas add column if not exists mei boolean not null default false;
