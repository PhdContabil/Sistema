-- NFS-e -> Questor Zen sem duplicar (aditivo).
-- 1) Marcação "em envio" por parte, gravada ANTES do POST /documentos; sem id confirmado
--    a parte fica "a conferir" e a rotina automática não reenvia.
alter table public.nfse_notas add column if not exists zen_pdf_envio_em timestamptz;
alter table public.nfse_notas add column if not exists zen_xml_envio_em timestamptz;
alter table public.nfse_notas add column if not exists zen_lock_dono text;

-- Marcação antiga (commit 4d5190c) no texto do erro do XML vira a coluna nova.
update public.nfse_notas set zen_xml_envio_em = coalesce(zen_xml_envio_em, now())
 where zen_xml_documento_id is null and (zen_xml_erro like 'ENVIANDO %' or zen_xml_erro like 'Envio do XML interrompido%');

-- 2) Nada zera nem troca id de documento já enviado ao Zen.
create or replace function public.nfse_zen_ids_imutaveis() returns trigger language plpgsql as $$
begin
  if old.zen_documento_id is not null then new.zen_documento_id := old.zen_documento_id; end if;
  if old.zen_xml_documento_id is not null then new.zen_xml_documento_id := old.zen_xml_documento_id; end if;
  return new;
end $$;
drop trigger if exists nfse_zen_ids_imutaveis on public.nfse_notas;
create trigger nfse_zen_ids_imutaveis before update on public.nfse_notas
  for each row execute function public.nfse_zen_ids_imutaveis();

-- 3) Uma rodada por vez (trava global em app_config, vence em 10 min) e dentro do
--    statement_timeout (2 min): só começa nova chamada se passaram < 45 s.
insert into public.app_config (chave, valor) values ('NFSE_RODADA_LOCK', '') on conflict (chave) do nothing;

create or replace procedure public.nfse_pdf_rodada(max_chamadas integer default 40)
language plpgsql as $procedure$
declare rid bigint; r record; restantes int; i int; espera int; t0 timestamptz := clock_timestamp(); pegou int;
begin
  update public.app_config set valor = now()::text, atualizado_em = now()
   where chave = 'NFSE_RODADA_LOCK' and (valor = '' or valor::timestamptz < now() - interval '10 minutes');
  get diagnostics pegou = row_count;
  if pegou = 0 then raise notice 'nfse_pdf_rodada: outra rodada em andamento'; return; end if;
  commit;
  for i in 1..max_chamadas loop
    exit when i > 1 and clock_timestamp() - t0 > interval '45 seconds';
    select net.http_get(
      url := 'https://system-contabilidade.vercel.app/api/financeiro/nfse/cron',
      headers := jsonb_build_object('x-cron-secret', (select valor from public.app_config where chave = 'NFSE_PDF_TOKEN')),
      timeout_milliseconds := 60000) into rid;
    commit;
    r := null; espera := 0;
    loop
      perform pg_sleep(3); espera := espera + 3;
      select status_code, content, timed_out into r from net._http_response where id = rid;
      exit when found or espera >= 66;
      commit;
    end loop;
    if r is null or r.status_code is distinct from 200 then
      raise notice 'nfse_pdf_rodada: chamada % parou (status %)', i, coalesce(r.status_code::text, 'sem resposta');
      exit;
    end if;
    restantes := coalesce((r.content::jsonb #>> '{resultado,restantes}')::int, 0);
    exit when restantes <= 0;
  end loop;
  update public.app_config set valor = '', atualizado_em = now() where chave = 'NFSE_RODADA_LOCK';
  commit;
end $procedure$;
