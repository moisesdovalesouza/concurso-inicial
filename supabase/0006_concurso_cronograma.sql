-- Concurso Inicial: plano de estudos e cronograma diário, ligado à Agenda Inicial.
-- O plano gera blocos por dia (disciplina, minutos e assuntos). A Agenda Inicial mostra os blocos numa agenda
-- "Estudos" e grava o que for marcado lá nestas mesmas tabelas (mesma conta, mesmo banco).
-- Feito = concluido_em preenchido. Chegar às horas previstas fecha o bloco sozinho.

create table concurso_plano (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid(),
  trilha_id smallint not null references concurso_trilha,
  nome text not null,
  minutos_semana integer not null check (minutos_semana between 30 and 6000),
  dias smallint[] not null default '{1,2,3,4,5}',      -- 0 domingo a 6 sábado
  hora time,                                            -- horário do bloco na Agenda; nulo: só a tarefa do dia
  prova_em date,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
create unique index concurso_plano_um_ativo on concurso_plano (user_id, trilha_id) where ativo;

create table concurso_plano_bloco (
  id bigint generated always as identity primary key,
  plano_id bigint not null references concurso_plano on delete cascade,
  user_id uuid not null default auth.uid(),
  data date not null,
  ordem smallint not null default 0,
  tipo text not null default 'estudo' check (tipo in ('estudo', 'revisao', 'questoes')),
  disciplina_id integer not null references concurso_disciplina,
  minutos_previstos smallint not null check (minutos_previstos > 0),
  minutos_feitos smallint not null default 0 check (minutos_feitos >= 0),
  hora time,
  concluido_em timestamptz,
  alterado_em timestamptz not null default now(),
  unique (plano_id, data, ordem)
);
create index on concurso_plano_bloco (user_id, data);

create table concurso_plano_bloco_assunto (
  bloco_id bigint not null references concurso_plano_bloco on delete cascade,
  assunto_id integer not null references concurso_assunto,
  user_id uuid not null default auth.uid(),
  ordem smallint not null default 0,
  visto boolean not null default false,
  primary key (bloco_id, assunto_id)
);

create or replace function concurso_bloco_carimbo() returns trigger
language plpgsql set search_path = public as $$
begin
  new.alterado_em := now();
  if new.minutos_feitos >= new.minutos_previstos and new.concluido_em is null
     and (tg_op = 'INSERT' or old.minutos_feitos < old.minutos_previstos) then
    new.concluido_em := now();
  end if;
  return new;
end $$;
create trigger concurso_bloco_carimbo before insert or update on concurso_plano_bloco
for each row execute function concurso_bloco_carimbo();
revoke execute on function concurso_bloco_carimbo() from public, anon, authenticated;

alter table concurso_plano enable row level security;
alter table concurso_plano_bloco enable row level security;
alter table concurso_plano_bloco_assunto enable row level security;

create policy dono on concurso_plano for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy dono on concurso_plano_bloco for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and exists (select 1 from concurso_plano p where p.id = plano_id and p.user_id = auth.uid()));
create policy dono on concurso_plano_bloco_assunto for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and exists (select 1 from concurso_plano_bloco b where b.id = bloco_id and b.user_id = auth.uid()));

grant select, insert, update, delete on concurso_plano, concurso_plano_bloco, concurso_plano_bloco_assunto to authenticated;
