-- Agenda Inicial e Concurso Inicial são opcionais um para o outro (pedido do Moisés, 24/12/2026).
-- O cronograma só aparece na Agenda Inicial quando a pessoa liga esta opção no plano. Vem desligada.
alter table concurso_plano add column na_agenda boolean not null default false;
