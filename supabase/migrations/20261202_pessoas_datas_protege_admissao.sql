-- A data de admissão informada manualmente (origem 'planilha') não é sobrescrita pelo Questor.
create or replace function public.pessoas_datas_protege_admissao() returns trigger
language plpgsql as $fn$
begin
  if old.admissao_origem = 'planilha' and old.data_admissao is not null and new.admissao_origem = 'questor' then
    new.data_admissao := old.data_admissao;
    new.admissao_origem := old.admissao_origem;
  end if;
  return new;
end;
$fn$;
drop trigger if exists pessoas_datas_protege_admissao on public.pessoas_datas;
create trigger pessoas_datas_protege_admissao before update on public.pessoas_datas
  for each row execute function public.pessoas_datas_protege_admissao();
