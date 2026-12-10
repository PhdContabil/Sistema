-- Férias já lançadas no Questor: importadas (origem 'questor', via GET
-- /rh/ferias/funcionario) ou registradas à mão com "Já lançada no Questor"
-- (só no Núcleo, sem POST ao Questor).
alter table ferias_solicitacoes drop constraint if exists ferias_solicitacoes_origem_check;
alter table ferias_solicitacoes add constraint ferias_solicitacoes_origem_check
  check (origem = any (array['solicitacao','lider','rh','questor']));
alter table ferias_solicitacoes add column if not exists lancada_questor boolean not null default false;
alter table ferias_periodos add column if not exists dias_abono integer;
alter table ferias_periodos add column if not exists questor_ref text;
alter table ferias_aquisitivos add column if not exists questor_sincronizado_em timestamptz;
create index if not exists ferias_periodos_questor_ref_idx on ferias_periodos (questor_ref);
