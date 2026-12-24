-- Concurso Inicial: modelo de dados base (laboratório, não aplicado em produção)
-- Supabase do Pacote Inicial, tabelas com prefixo concurso_.
-- Conteúdo conferido (provas, questões, árvore): todos leem, só curadores gravam.
-- Dados de estudo (respostas, cadernos, comentários): cada pessoa vê os seus.

create table if not exists concurso_curador (
  user_id uuid primary key,
  desde timestamptz not null default now()
);

create or replace function concurso_eh_curador() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from concurso_curador where user_id = auth.uid())
$$;

create table concurso_trilha (
  id smallint generated always as identity primary key,
  slug text not null unique,
  nome text not null,
  cargo text not null
);

create table concurso_banca (
  id smallint generated always as identity primary key,
  sigla text not null unique,
  nome text not null
);

create table concurso_orgao (
  id smallint generated always as identity primary key,
  sigla text not null unique,
  nome text not null,
  uf char(2),                       -- nulo para órgão nacional (PF)
  esfera text not null check (esfera in ('federal', 'estadual', 'municipal', 'estatal'))
);

-- Uma prova aplicada. Só entra na estatística com situacao = 'conferida'.
create table concurso_prova (
  id integer generated always as identity primary key,
  trilha_id smallint not null references concurso_trilha,
  orgao_id smallint not null references concurso_orgao,
  banca_id smallint not null references concurso_banca,
  ano smallint not null check (ano between 1990 and 2100),
  cargo text not null,
  data_aplicacao date,
  formato text not null check (formato in ('multipla_escolha', 'certo_errado', 'misto')),
  n_questoes smallint check (n_questoes > 0),
  oficial boolean not null default true,     -- false: cópia de terceiro, como a da Cagece de 2013
  observacao text,
  fonte_prova_url text,
  fonte_gabarito_url text,
  arquivo_sha256 text,
  situacao text not null default 'listada' check (situacao in ('listada', 'extraida', 'conferida')),
  criado_em timestamptz not null default now(),
  unique (orgao_id, ano, cargo)
);

-- Árvore de assuntos por trilha. Pode ganhar ou perder disciplinas: nada se apaga, só desativa.
create table concurso_disciplina (
  id integer generated always as identity primary key,
  trilha_id smallint not null references concurso_trilha,
  nome text not null,
  ordem smallint not null default 0,
  ativa boolean not null default true,
  origem text not null default 'plano' check (origem in ('plano', 'edital', 'prova')),
  unique (trilha_id, nome)
);

create table concurso_assunto (
  id integer generated always as identity primary key,
  disciplina_id integer not null references concurso_disciplina,
  pai_id integer references concurso_assunto,
  nome text not null,
  ordem smallint not null default 0,
  ativo boolean not null default true,
  origem text not null default 'plano' check (origem in ('plano', 'edital', 'prova')),
  unique (disciplina_id, nome)
);

create table concurso_questao (
  id integer generated always as identity primary key,
  prova_id integer not null references concurso_prova on delete cascade,
  numero smallint not null check (numero > 0),
  tipo text not null check (tipo in ('multipla_escolha', 'certo_errado', 'discursiva')),
  disciplina_edital text,                    -- nome como está no edital daquela prova
  disciplina_id integer references concurso_disciplina,
  texto_base text,
  enunciado text not null,
  alternativas jsonb not null default '[]',  -- [{letra, texto}]; vazio em certo_errado
  gabarito_preliminar text,
  gabarito_definitivo text,                  -- nulo quando anulada
  situacao text not null default 'valida' check (situacao in ('valida', 'anulada', 'alterada')),
  forma text check (forma in ('lei', 'jurisprudencia', 'doutrina', 'caso')),
  desatualizada boolean not null default false,  -- lei revogada etc.: conta no histórico, sai do treino
  desatualizada_motivo text,
  comentario text,
  comentario_fonte text,
  comentario_conferido boolean not null default false,
  conferida boolean not null default false,
  unique (prova_id, numero),
  check (situacao <> 'anulada' or gabarito_definitivo is null),
  check (not desatualizada or desatualizada_motivo is not null)
);
create index on concurso_questao (disciplina_id);

-- Classificação: uma questão pode tocar mais de um assunto; um só é o principal.
create table concurso_questao_assunto (
  questao_id integer not null references concurso_questao on delete cascade,
  assunto_id integer not null references concurso_assunto,
  principal boolean not null default true,
  primary key (questao_id, assunto_id)
);
create unique index concurso_questao_assunto_um_principal on concurso_questao_assunto (questao_id) where principal;
create index on concurso_questao_assunto (assunto_id);

-- Assunto que apareceu em prova e não está na árvore: abre aviso para revisão da árvore.
create table concurso_assunto_pendente (
  id integer generated always as identity primary key,
  questao_id integer not null references concurso_questao on delete cascade,
  sugestao text not null,
  criado_em timestamptz not null default now(),
  resolvido boolean not null default false
);

-- Dados de estudo, por pessoa.
create table concurso_resposta (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid(),
  questao_id integer not null references concurso_questao,
  resposta text not null,
  acertou boolean,                 -- preenchido pelo gatilho a partir do gabarito definitivo
  confianca smallint check (confianca between 0 and 2),  -- 0 chutei, 1 dúvida, 2 certeza
  tempo_s integer check (tempo_s >= 0),
  origem text not null default 'treino' check (origem in ('treino', 'sessao', 'simulado')),
  respondida_em timestamptz not null default now()
);
create index on concurso_resposta (user_id, questao_id);
create index on concurso_resposta (questao_id);

create or replace function concurso_corrigir_resposta() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  select new.resposta = q.gabarito_definitivo into new.acertou
  from concurso_questao q where q.id = new.questao_id;
  return new;
end $$;
create trigger concurso_resposta_corrigir before insert on concurso_resposta
for each row execute function concurso_corrigir_resposta();

create table concurso_comentario (
  id bigint generated always as identity primary key,
  questao_id integer not null references concurso_questao on delete cascade,
  user_id uuid not null default auth.uid(),
  autor_nome text not null,
  texto text not null check (length(texto) between 1 and 4000),
  oculto boolean not null default false,
  criado_em timestamptz not null default now()
);
create index on concurso_comentario (questao_id);

create table concurso_comentario_util (
  comentario_id bigint not null references concurso_comentario on delete cascade,
  user_id uuid not null default auth.uid(),
  primary key (comentario_id, user_id)
);

create table concurso_caderno (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid(),
  nome text not null,
  filtro jsonb,                    -- caderno automático: os filtros que o montam
  criado_em timestamptz not null default now()
);
create table concurso_caderno_questao (
  caderno_id bigint not null references concurso_caderno on delete cascade,
  questao_id integer not null references concurso_questao,
  incluida_em timestamptz not null default now(),
  primary key (caderno_id, questao_id)
);

-- Segurança por linha
alter table concurso_curador enable row level security;
alter table concurso_trilha enable row level security;
alter table concurso_banca enable row level security;
alter table concurso_orgao enable row level security;
alter table concurso_prova enable row level security;
alter table concurso_disciplina enable row level security;
alter table concurso_assunto enable row level security;
alter table concurso_questao enable row level security;
alter table concurso_questao_assunto enable row level security;
alter table concurso_assunto_pendente enable row level security;
alter table concurso_resposta enable row level security;
alter table concurso_comentario enable row level security;
alter table concurso_comentario_util enable row level security;
alter table concurso_caderno enable row level security;
alter table concurso_caderno_questao enable row level security;

create policy curador_le on concurso_curador for select to authenticated using (user_id = auth.uid());

do $$
declare t text;
begin
  foreach t in array array['concurso_trilha', 'concurso_banca', 'concurso_orgao', 'concurso_prova',
    'concurso_disciplina', 'concurso_assunto', 'concurso_questao', 'concurso_questao_assunto', 'concurso_assunto_pendente']
  loop
    execute format('create policy le on %I for select to authenticated using (true)', t);
    execute format('create policy curadoria on %I for all to authenticated using (concurso_eh_curador()) with check (concurso_eh_curador())', t);
  end loop;
  foreach t in array array['concurso_resposta', 'concurso_caderno', 'concurso_comentario_util']
  loop
    execute format('create policy dono on %I for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
end $$;

-- Comentários: todos leem os visíveis; cada um escreve e apaga os seus; curador oculta.
create policy le on concurso_comentario for select to authenticated using (not oculto or user_id = auth.uid() or concurso_eh_curador());
create policy escreve on concurso_comentario for insert to authenticated with check (user_id = auth.uid() and not oculto);
create policy apaga on concurso_comentario for delete to authenticated using (user_id = auth.uid());
create policy modera on concurso_comentario for update to authenticated using (concurso_eh_curador()) with check (concurso_eh_curador());

create policy dono on concurso_caderno_questao for all to authenticated
  using (exists (select 1 from concurso_caderno c where c.id = caderno_id and c.user_id = auth.uid()))
  with check (exists (select 1 from concurso_caderno c where c.id = caderno_id and c.user_id = auth.uid()));

-- Permissões só nas tabelas concurso_ (as do Termo ficam como estão).
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename like 'concurso\_%' loop
    execute format('grant select, insert, update, delete on %I to authenticated', t);
  end loop;
end $$;
