-- NFS-e: XML oficial também vai ao Zen (segundo documento) e PDF réplica quando o ADN não devolve o oficial.
alter table public.nfse_notas add column if not exists zen_xml_documento_id text, add column if not exists zen_xml_erro text, add column if not exists zen_lock_em timestamptz;
update public.nfse_notas set pdf_origem = 'replica' where pdf_origem = 'local';
comment on column public.nfse_notas.pdf_origem is 'oficial = DANFSe do ADN; replica = DANFSe gerado do XML no leiaute da NT 008/2026';
comment on column public.nfse_notas.zen_xml_documento_id is 'Documento do XML oficial da NFS-e no Zen (Edoc)';
