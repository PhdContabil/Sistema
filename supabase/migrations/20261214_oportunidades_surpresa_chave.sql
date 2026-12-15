-- Vaga surpresa: qual surpresa a vaga revela (lib/pessoas/surpresas.ts). Nulo = prêmio 2026 (primeira vaga).
alter table opv_vagas add column if not exists surpresa_chave text;
update opv_vagas set surpresa_chave = 'premio-2026' where surpresa and surpresa_chave is null;
