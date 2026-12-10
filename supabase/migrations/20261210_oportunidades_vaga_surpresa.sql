-- Oportunidades: "vaga surpresa" (chamariz). Ao abrir, revela o prêmio de fim de ano em vez do formulário.
alter table opv_vagas add column if not exists surpresa boolean not null default false;
