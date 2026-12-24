-- Concurso Inicial: base geral, carreiras, focos e importação automática (24/12/2026).
-- Pedido do Moisés: as trilhas viram focos pré-montados, que são filtros combináveis sobre uma base geral.
-- Tudo aqui é acrescentado: o app 0.5.0 continua funcionando como está.

-- 1. Carreiras
create table concurso_carreira (
  id smallint generated always as identity primary key,
  slug text not null unique,
  nome text not null,
  grupo text not null check (grupo in ('policial', 'magistratura', 'ministerio_publico', 'defensoria', 'advocacia_publica', 'estatais', 'outros'))
);
insert into concurso_carreira (slug, nome, grupo) values
  ('delegado', 'Delegado', 'policial'),
  ('policial-civil', 'Policial civil', 'policial'),
  ('policial-federal', 'Policial federal', 'policial'),
  ('juiz', 'Juiz', 'magistratura'),
  ('promotor', 'Promotor e procurador da República', 'ministerio_publico'),
  ('defensor', 'Defensor', 'defensoria'),
  ('procurador', 'Procurador e advogado público', 'advocacia_publica'),
  ('estatais-juridico', 'Estatais: jurídico', 'estatais'),
  ('estatais-geral', 'Estatais: outros cargos', 'estatais');

-- 2. Prova: dados de filtro e a situação "importada"
alter table concurso_prova
  add column carreira_id smallint references concurso_carreira,
  add column area_cargo text check (area_cargo in ('juridica', 'administrativa', 'contabil', 'engenharia', 'ti', 'operacional', 'saude', 'outra')),
  add column nivel text check (nivel in ('superior', 'medio', 'fundamental')),
  alter column trilha_id drop not null;
alter table concurso_prova drop constraint concurso_prova_situacao_check;
alter table concurso_prova add constraint concurso_prova_situacao_check check (situacao in ('listada', 'extraida', 'importada', 'conferida'));
create index on concurso_prova (carreira_id);
update concurso_prova p set carreira_id = c.id, area_cargo = 'juridica', nivel = 'superior'
  from concurso_trilha t, concurso_carreira c
  where p.trilha_id = t.id and c.slug = case t.slug when 'delegado' then 'delegado' else 'estatais-juridico' end;

-- 3. Árvore geral: disciplinas sem trilha. As árvores atuais viram árvores de edital ligadas a ela.
alter table concurso_disciplina alter column trilha_id drop not null;
create unique index concurso_disciplina_geral_nome on concurso_disciplina (nome) where trilha_id is null;
alter table concurso_assunto add column geral_id integer references concurso_assunto;
create index on concurso_assunto (geral_id);

-- Nome da disciplina na árvore geral (junta nomes diferentes da mesma matéria).
create or replace function concurso_disciplina_geral_nome(n text) returns text language sql immutable set search_path = public as $$
  select case n
    when 'Direito de Empresa' then 'Direito Empresarial'
    when 'Direito Financeiro' then 'Direito Financeiro e Tributário'
    when 'Direito Tributário' then 'Direito Financeiro e Tributário'
    else n end
$$;

insert into concurso_disciplina (trilha_id, nome, ordem, origem)
select null, g.nome, row_number() over (order by g.nome), 'plano'
from (select distinct concurso_disciplina_geral_nome(nome) as nome from concurso_disciplina where trilha_id is not null) g
on conflict do nothing;

insert into concurso_assunto (disciplina_id, nome, ordem, origem)
select dg.id, a.nome, min(a.ordem), 'plano'
from concurso_assunto a
join concurso_disciplina d on d.id = a.disciplina_id and d.trilha_id is not null
join concurso_disciplina dg on dg.trilha_id is null and dg.nome = concurso_disciplina_geral_nome(d.nome)
group by dg.id, a.nome
on conflict (disciplina_id, nome) do nothing;

update concurso_assunto a set geral_id = ag.id
from concurso_disciplina d, concurso_disciplina dg, concurso_assunto ag
where d.id = a.disciplina_id and d.trilha_id is not null
  and dg.trilha_id is null and dg.nome = concurso_disciplina_geral_nome(d.nome)
  and ag.disciplina_id = dg.id and ag.nome = a.nome;

-- Pai na árvore geral, quando o pai também tem par.
update concurso_assunto g set pai_id = pg.geral_id
from concurso_assunto a, concurso_assunto pa, concurso_assunto pg
where a.geral_id = g.id and a.pai_id = pa.id and pg.id = pa.id and pa.geral_id is not null and g.pai_id is null;

-- Questão ligada ao assunto da árvore geral, venha a ligação por um edital ou direto.
alter table concurso_questao_assunto
  add column confianca numeric(3, 2) check (confianca between 0 and 1),
  add column origem text not null default 'curador' check (origem in ('auto', 'curador'));
create view concurso_questao_assunto_geral with (security_invoker = true) as
  select qa.questao_id, coalesce(a.geral_id, a.id) as assunto_id, qa.principal, qa.confianca, qa.origem
  from concurso_questao_assunto qa join concurso_assunto a on a.id = qa.assunto_id;

-- Junta dois assuntos da árvore geral (curadoria): tudo do primeiro passa para o segundo.
create or replace function concurso_assunto_unir(de integer, para integer) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not concurso_eh_curador() then raise exception 'só curadores'; end if;
  update concurso_assunto set geral_id = para where geral_id = de;
  update concurso_assunto set pai_id = para where pai_id = de;
  insert into concurso_questao_assunto (questao_id, assunto_id, principal, confianca, origem)
    select questao_id, para, principal, confianca, origem from concurso_questao_assunto where assunto_id = de
    on conflict (questao_id, assunto_id) do nothing;
  delete from concurso_questao_assunto where assunto_id = de;
  update concurso_assunto set ativo = false, geral_id = para where id = de;
end $$;
revoke all on function concurso_assunto_unir(integer, integer) from public;
grant execute on function concurso_assunto_unir(integer, integer) to authenticated;

-- 4. Focos: filtros salvos. user_id nulo = foco pronto; trilha_id liga ao edital (árvore da trilha), quando houver.
create table concurso_foco (
  id integer generated always as identity primary key,
  slug text,
  nome text not null,
  pai_id integer references concurso_foco on delete cascade,
  user_id uuid,
  trilha_id smallint references concurso_trilha,
  filtros jsonb not null default '{}',   -- {carreira:[slug], cargo:[], area_cargo:[], nivel:[], orgao:[sigla], uf:[], banca:[sigla], ano_min}
  minimo_questoes integer not null default 300 check (minimo_questoes >= 0),
  ordem_alargar text[] not null default '{banca,uf,orgao,cargo}',
  ordem smallint not null default 0,
  criado_em timestamptz not null default now(),
  unique (slug)
);
create index on concurso_foco (user_id);

insert into concurso_foco (slug, nome, filtros, ordem) values
  ('delegado', 'Delegado', '{"carreira":["delegado"]}', 1),
  ('juiz', 'Juiz', '{"carreira":["juiz"]}', 2),
  ('promotor', 'Promotor', '{"carreira":["promotor"]}', 3),
  ('defensor', 'Defensor', '{"carreira":["defensor"]}', 4),
  ('procurador', 'Procurador', '{"carreira":["procurador"]}', 5),
  ('policial-civil', 'Policial civil', '{"carreira":["policial-civil"]}', 6),
  ('estatais-juridico', 'Advogado de estatais', '{"carreira":["estatais-juridico"]}', 7);
insert into concurso_foco (slug, nome, pai_id, filtros, ordem)
  select 'delegado-pf', 'Delegado PF', id, '{"carreira":["delegado"],"orgao":["PF"]}', 1 from concurso_foco where slug = 'delegado';
-- Cagece: o edital da Cagece sobre estatais de saneamento e órgãos do Ceará, de vários cargos.
insert into concurso_foco (slug, nome, trilha_id, filtros, minimo_questoes, ordem)
  select 'cagece', 'Cagece', t.id, '{"carreira":["estatais-juridico","estatais-geral"],"segmento":["saneamento","ceara"]}', 300, 8
  from concurso_trilha t where t.slug = 'cagece-advogado';
update concurso_foco f set trilha_id = t.id from concurso_trilha t where f.slug = 'delegado' and t.slug = 'delegado';

-- Órgão: segmento para focos como o da Cagece (saneamento de qualquer estado, órgãos do Ceará).
alter table concurso_orgao add column segmento text[] not null default '{}';
update concurso_orgao set segmento = '{saneamento,ceara}' where sigla ilike 'cagece';

-- 5. Inventário de provas a buscar e rodadas da importação (só curadores veem).
create table concurso_fonte (
  id integer generated always as identity primary key,
  carreira_id smallint not null references concurso_carreira,
  orgao text not null,
  uf char(2),
  ano smallint not null check (ano between 1990 and 2100),
  cargo text not null,
  banca text,
  url_prova text,
  url_gabarito text,
  estado text not null default 'a_buscar' check (estado in ('a_buscar', 'baixada', 'importada', 'conferida', 'falhou', 'descartada')),
  tentativas smallint not null default 0,
  prova_id integer references concurso_prova on delete set null,
  nota text,
  atualizado_em timestamptz not null default now(),
  unique (orgao, ano, cargo)
);
create table concurso_importacao_rodada (
  id integer generated always as identity primary key,
  iniciada_em timestamptz not null default now(),
  terminada_em timestamptz,
  tentadas smallint not null default 0,
  importadas smallint not null default 0,
  conferidas smallint not null default 0,
  falhas smallint not null default 0,
  resumo text
);

alter table concurso_carreira enable row level security;
alter table concurso_foco enable row level security;
alter table concurso_fonte enable row level security;
alter table concurso_importacao_rodada enable row level security;
create policy le on concurso_carreira for select to authenticated using (true);
create policy curadoria on concurso_carreira for all to authenticated using (concurso_eh_curador()) with check (concurso_eh_curador());
create policy le on concurso_foco for select to authenticated using (user_id is null or user_id = auth.uid());
create policy meu on concurso_foco for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy curadoria on concurso_foco for all to authenticated using (user_id is null and concurso_eh_curador()) with check (user_id is null and concurso_eh_curador());
create policy curadoria on concurso_fonte for all to authenticated using (concurso_eh_curador()) with check (concurso_eh_curador());
create policy curadoria on concurso_importacao_rodada for all to authenticated using (concurso_eh_curador()) with check (concurso_eh_curador());
grant select on concurso_carreira, concurso_questao_assunto_geral to authenticated;
grant select, insert, update, delete on concurso_foco, concurso_fonte, concurso_importacao_rodada to authenticated;
grant insert, update, delete on concurso_carreira to authenticated;
