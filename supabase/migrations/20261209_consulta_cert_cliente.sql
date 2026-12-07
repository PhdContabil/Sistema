-- Fiscal › Consultar notas: certificado A1 do próprio cliente (opcional).
-- Com certificado válido, a consulta ao Portal Nacional é feita como o próprio
-- cliente (o ADN entrega notas que pela procuração da PHD ficam de fora);
-- vencido ou sem certificado, segue pela procuração da PHD.
-- Arquivo e senha ficam CIFRADOS (mesma chave dos certificados de NFS-e).
alter table public.fiscal_nfse_consulta_empresas
  add column if not exists cert_pfx_enc     text,
  add column if not exists cert_senha_enc   text,
  add column if not exists cert_validade    timestamptz,
  add column if not exists cert_cnpj        text,
  add column if not exists cert_titular     text,
  add column if not exists cert_enviado_por text,
  add column if not exists cert_enviado_em  timestamptz;
