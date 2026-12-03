-- Pessoas > Oportunidade de Emprego e Desenvolvimento: divulgação por e-mail.
-- confidencial = true (padrão) => vaga não é divulgada. Vagas existentes ficam confidenciais.
-- divulgada_em: quando o e-mail com o PDF foi enviado para geral@ (envia só uma vez).
alter table public.opv_vagas add column if not exists confidencial boolean not null default true;
alter table public.opv_vagas add column if not exists divulgada_em timestamptz;
alter table public.opv_vagas add column if not exists divulgacao_erro text;
