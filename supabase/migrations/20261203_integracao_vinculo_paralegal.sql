-- Integração: vínculo com o Paralegal (aditivo).
--   paralegal_os_id          = ID do item da OS (lista SharePoint "osfinanceiro", Nº da OS)
--   paralegal_codigo_empresa = código da empresa no Questor (OS.questor / ControleContrato.CodigoEmpresa)
--   paralegal_cnpj           = CNPJ/CPF só dígitos (casamento com contratos quando não há código)
alter table public.integ_integracao add column if not exists paralegal_os_id text;
alter table public.integ_integracao add column if not exists paralegal_codigo_empresa text;
alter table public.integ_integracao add column if not exists paralegal_cnpj text;
