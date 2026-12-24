-- Concurso Inicial: estatística das provas (laboratório, não aplicado em produção)
-- Tudo aqui é refeito pela função concurso_recalcular_estatisticas(), toda noite.
-- Regras: só provas conferidas; anuladas fora da conta; desatualizadas contam no histórico.
-- banca_id nulo nas tabelas de estatística = todas as bancas da trilha.

create or replace function concurso_wilson(k numeric, n numeric, out lo numeric, out hi numeric)
language sql immutable as $$
  select case when n > 0 then ((k/n + 1.9208/n) - 1.96*sqrt((k/n)*(1-k/n)/n + 0.9604/(n*n))) / (1 + 3.8416/n) end,
         case when n > 0 then ((k/n + 1.9208/n) + 1.96*sqrt((k/n)*(1-k/n)/n + 0.9604/(n*n))) / (1 + 3.8416/n) end
$$;

-- Questões que entram na conta, já com a parte do caderno (1 a 5).
create or replace view concurso_est_base with (security_invoker = true) as
select q.id as questao_id, p.id as prova_id, p.trilha_id, p.banca_id, p.ano, o.uf, p.orgao_id,
       q.numero, coalesce(p.n_questoes, max(q.numero) over (partition by p.id)) as n_caderno,
       qa.assunto_id, a.disciplina_id, q.forma
from concurso_questao q
join concurso_prova p on p.id = q.prova_id and p.situacao = 'conferida'
join concurso_orgao o on o.id = p.orgao_id
left join concurso_questao_assunto qa on qa.questao_id = q.id and qa.principal
left join concurso_assunto a on a.id = qa.assunto_id
where q.situacao <> 'anulada' and q.gabarito_definitivo is not null and q.tipo <> 'discursiva';

create table concurso_est_rodada (
  id integer generated always as identity primary key,
  iniciada_em timestamptz not null default now(),
  terminada_em timestamptz,
  provas integer, questoes integer, avisos integer
);

create table concurso_est_resumo (
  trilha_id smallint not null, banca_id smallint,
  n_provas integer not null, n_questoes integer not null, n_bancas integer not null, n_ufs integer not null,
  conclusiva boolean not null           -- 5 provas ou mais
);
create unique index on concurso_est_resumo (trilha_id, coalesce(banca_id, 0));

create table concurso_est_assunto (
  trilha_id smallint not null, banca_id smallint, assunto_id integer not null,
  posicao integer not null, k integer not null, n integer not null, n_provas integer not null,
  pct numeric not null, lo numeric not null, hi numeric not null
);
create unique index on concurso_est_assunto (trilha_id, coalesce(banca_id, 0), assunto_id);

create table concurso_est_posicao (
  trilha_id smallint not null, banca_id smallint, disciplina_id integer not null,
  faixa smallint not null check (faixa between 1 and 5), k integer not null, n integer not null, pct numeric not null
);
create unique index on concurso_est_posicao (trilha_id, coalesce(banca_id, 0), disciplina_id, faixa);

-- Onde cada assunto aparece no caderno, em quintos, e a posição média (0 = começo, 1 = fim).
create table concurso_est_posicao_assunto (
  trilha_id smallint not null, banca_id smallint, assunto_id integer not null, disciplina_id integer not null,
  faixa smallint not null check (faixa between 1 and 5), k integer not null, n integer not null, pct numeric not null,
  posicao_media numeric not null
);
create unique index on concurso_est_posicao_assunto (trilha_id, coalesce(banca_id, 0), assunto_id, faixa);

-- Quanto a ordem das disciplinas se repete entre provas: W de Kendall, de 0 a 1.
create table concurso_est_ordem (
  trilha_id smallint not null, banca_id smallint,
  n_provas integer not null, n_disciplinas integer not null, w numeric
);
create unique index on concurso_est_ordem (trilha_id, coalesce(banca_id, 0));

create table concurso_est_forma (
  trilha_id smallint not null, banca_id smallint, forma text not null,
  k integer not null, n integer not null, pct numeric not null
);
create unique index on concurso_est_forma (trilha_id, coalesce(banca_id, 0), forma);

create table concurso_est_ano (
  trilha_id smallint not null, banca_id smallint, assunto_id integer not null, ano smallint not null,
  k integer not null, n integer not null, pct numeric not null
);
create unique index on concurso_est_ano (trilha_id, coalesce(banca_id, 0), assunto_id, ano);

-- Como as pessoas responderam cada questão: só a primeira resposta de cada pessoa.
create table concurso_est_questao (
  questao_id integer primary key, n_respostas integer not null, n_acertos integer not null, dist jsonb not null
);

-- Aviso ao Planejamento quando a posição de um assunto muda no ranking de um grupo conclusivo.
create table concurso_est_aviso (
  id bigint generated always as identity primary key,
  rodada_id integer not null references concurso_est_rodada,
  trilha_id smallint not null, banca_id smallint, assunto_id integer not null,
  posicao_antes integer, posicao_depois integer,
  criado_em timestamptz not null default now()
);

create or replace function concurso_recalcular_estatisticas() returns integer
language plpgsql security definer set search_path = public as $$
declare
  r_id integer; n_av integer;
begin
  insert into concurso_est_rodada default values returning id into r_id;
  create temp table _antes on commit drop as select trilha_id, banca_id, assunto_id, posicao from concurso_est_assunto;
  create temp table _base on commit drop as select * from concurso_est_base;

  delete from concurso_est_resumo; delete from concurso_est_assunto; delete from concurso_est_posicao;
  delete from concurso_est_ordem; delete from concurso_est_posicao_assunto; delete from concurso_est_forma; delete from concurso_est_ano; delete from concurso_est_questao;

  insert into concurso_est_resumo
  select trilha_id, banca_id, count(distinct prova_id), count(*), count(distinct b2), count(distinct uf), count(distinct prova_id) >= 5
  from (select *, banca_id as b2 from _base) b
  group by grouping sets ((trilha_id, banca_id), (trilha_id));

  -- Assuntos: parte do total de questões do grupo, faixa de Wilson e posição no ranking.
  insert into concurso_est_assunto
  with grupo as (
    select trilha_id, banca_id, count(*) n, count(distinct prova_id) n_provas from _base
    group by grouping sets ((trilha_id, banca_id), (trilha_id))
  ), cont as (
    select trilha_id, banca_id, assunto_id, count(*) k from _base where assunto_id is not null
    group by grouping sets ((trilha_id, banca_id, assunto_id), (trilha_id, assunto_id))
  )
  select c.trilha_id, c.banca_id, c.assunto_id,
         rank() over (partition by c.trilha_id, c.banca_id order by c.k desc)::integer,
         c.k, g.n, g.n_provas, round(c.k::numeric / g.n, 4), round(w.lo, 4), round(w.hi, 4)
  from cont c
  join grupo g on g.trilha_id = c.trilha_id and g.banca_id is not distinct from c.banca_id
  cross join lateral concurso_wilson(c.k, g.n) w;

  -- Onde cada disciplina aparece no caderno, em quintos.
  insert into concurso_est_posicao
  with x as (
    select trilha_id, banca_id, disciplina_id, least(5, 1 + floor(5.0 * (numero - 1) / n_caderno))::smallint faixa
    from _base where disciplina_id is not null
  ), cont as (
    select trilha_id, banca_id, disciplina_id, faixa, count(*) k from x
    group by grouping sets ((trilha_id, banca_id, disciplina_id, faixa), (trilha_id, disciplina_id, faixa))
  )
  select trilha_id, banca_id, disciplina_id, faixa, k, sum(k) over w, round(k::numeric / sum(k) over w, 4)
  from cont window w as (partition by trilha_id, banca_id, disciplina_id);

  insert into concurso_est_posicao_assunto
  with x as (
    select trilha_id, banca_id, assunto_id, disciplina_id, least(5, 1 + floor(5.0 * (numero - 1) / n_caderno))::smallint faixa,
           (numero - 1)::numeric / greatest(n_caderno - 1, 1) rel
    from _base where assunto_id is not null
  ), cont as (
    select trilha_id, banca_id, assunto_id, disciplina_id, faixa, count(*) k, sum(rel) srel from x
    group by grouping sets ((trilha_id, banca_id, assunto_id, disciplina_id, faixa), (trilha_id, assunto_id, disciplina_id, faixa))
  )
  select trilha_id, banca_id, assunto_id, disciplina_id, faixa, k, sum(k) over w, round(k::numeric / sum(k) over w, 4),
         round(sum(srel) over w / sum(k) over w, 4)
  from cont window w as (partition by trilha_id, banca_id, assunto_id);

  -- Forma de cobrança.
  insert into concurso_est_forma
  with cont as (
    select trilha_id, banca_id, forma, count(*) k from _base where forma is not null
    group by grouping sets ((trilha_id, banca_id, forma), (trilha_id, forma))
  )
  select trilha_id, banca_id, forma, k, sum(k) over w, round(k::numeric / sum(k) over w, 4)
  from cont window w as (partition by trilha_id, banca_id);

  -- Por ano: parte das questões daquele ano.
  insert into concurso_est_ano
  with tot as (
    select trilha_id, banca_id, ano, count(*) n from _base
    group by grouping sets ((trilha_id, banca_id, ano), (trilha_id, ano))
  ), cont as (
    select trilha_id, banca_id, assunto_id, ano, count(*) k from _base where assunto_id is not null
    group by grouping sets ((trilha_id, banca_id, assunto_id, ano), (trilha_id, assunto_id, ano))
  )
  select c.trilha_id, c.banca_id, c.assunto_id, c.ano, c.k, t.n, round(c.k::numeric / t.n, 4)
  from cont c join tot t on t.trilha_id = c.trilha_id and t.banca_id is not distinct from c.banca_id and t.ano = c.ano;

  -- Ordem das disciplinas: W de Kendall sobre as disciplinas presentes em todas as provas do grupo.
  insert into concurso_est_ordem
  with grupos as (
    select distinct trilha_id, banca_id, banca_id as bk from _base
    union select distinct trilha_id, null::smallint, 0::smallint from _base
  ), media as (
    select g.trilha_id, g.bk, b.prova_id, b.disciplina_id, avg(b.numero::numeric / b.n_caderno) pos
    from grupos g join _base b on b.trilha_id = g.trilha_id and (g.bk = 0 or b.banca_id = g.bk)
    where b.disciplina_id is not null
    group by 1, 2, 3, 4
  ), np as (
    select trilha_id, bk, count(distinct prova_id) m from media group by 1, 2
  ), comuns as (
    select me.trilha_id, me.bk, me.disciplina_id from media me
    join np on np.trilha_id = me.trilha_id and np.bk = me.bk
    group by me.trilha_id, me.bk, me.disciplina_id, np.m having count(distinct me.prova_id) = np.m
  ), postos as (
    select me.trilha_id, me.bk, me.prova_id, me.disciplina_id,
           rank() over (partition by me.trilha_id, me.bk, me.prova_id order by me.pos) posto
    from media me join comuns c on c.trilha_id = me.trilha_id and c.bk = me.bk and c.disciplina_id = me.disciplina_id
  ), soma as (
    select trilha_id, bk, disciplina_id, sum(posto)::numeric r from postos group by 1, 2, 3
  )
  select g.trilha_id, g.banca_id, coalesce(np.m, 0), coalesce(x.n, 0),
         case when np.m >= 2 and x.n >= 2 then round(12 * x.s_dev / (np.m * np.m * (x.n * x.n * x.n - x.n)), 3) end
  from grupos g
  left join np on np.trilha_id = g.trilha_id and np.bk = g.bk
  left join lateral (
    select count(*)::numeric n, sum((r - av) * (r - av)) s_dev from (
      select r, avg(r) over () av from soma s where s.trilha_id = g.trilha_id and s.bk = g.bk
    ) z
  ) x on true;

  -- Respostas: primeira de cada pessoa em cada questão.
  insert into concurso_est_questao
  with primeira as (
    select distinct on (user_id, questao_id) questao_id, resposta, acertou
    from concurso_resposta order by user_id, questao_id, respondida_em
  ), dist as (
    select questao_id, resposta, count(*) c from primeira group by 1, 2
  )
  select p.questao_id, count(*), count(*) filter (where p.acertou),
         (select jsonb_object_agg(d.resposta, d.c) from dist d where d.questao_id = p.questao_id)
  from primeira p group by p.questao_id;

  -- Avisos: mudança de posição entre os 10 primeiros, só em grupos conclusivos.
  insert into concurso_est_aviso (rodada_id, trilha_id, banca_id, assunto_id, posicao_antes, posicao_depois)
  select r_id, coalesce(n.trilha_id, a.trilha_id), coalesce(n.banca_id, a.banca_id), coalesce(n.assunto_id, a.assunto_id), a.posicao, n.posicao
  from (select * from concurso_est_assunto where posicao <= 10) n
  full join (select * from _antes where posicao <= 10) a
    on a.trilha_id = n.trilha_id and a.banca_id is not distinct from n.banca_id and a.assunto_id = n.assunto_id
  join concurso_est_resumo r on r.trilha_id = coalesce(n.trilha_id, a.trilha_id)
    and r.banca_id is not distinct from coalesce(n.banca_id, a.banca_id) and r.conclusiva
  where a.posicao is distinct from n.posicao and exists (select 1 from _antes);
  get diagnostics n_av = row_count;

  update concurso_est_rodada set terminada_em = now(),
    provas = (select count(distinct prova_id) from _base), questoes = (select count(*) from _base), avisos = n_av
  where id = r_id;
  return r_id;
end $$;

-- Só a estatística de questão com 5 respostas ou mais aparece para as pessoas.
create or replace view concurso_est_questao_publica with (security_invoker = true) as
select * from concurso_est_questao where n_respostas >= 5;

do $$
declare t text;
begin
  foreach t in array array['concurso_est_rodada', 'concurso_est_resumo', 'concurso_est_assunto', 'concurso_est_posicao',
    'concurso_est_ordem', 'concurso_est_posicao_assunto', 'concurso_est_forma', 'concurso_est_ano', 'concurso_est_questao', 'concurso_est_aviso']
  loop
    execute format('alter table %I enable row level security', t);
    if t <> 'concurso_est_questao' then
      execute format('create policy le on %I for select to authenticated using (true)', t);
    end if;
    execute format('grant select on %I to authenticated', t);
  end loop;
end $$;
-- A tabela concurso_est_questao fica sem leitura direta: a tela lê a visão com o mínimo de 5 respostas.
create policy le_minimo on concurso_est_questao for select to authenticated using (n_respostas >= 5);
grant select on concurso_est_questao_publica to authenticated;
revoke execute on function concurso_recalcular_estatisticas() from public, anon, authenticated;

-- Agendamento no Supabase (não aplicado): toda noite às 3h de Brasília.
-- select cron.schedule('concurso-estatistica', '0 6 * * *', 'select concurso_recalcular_estatisticas()');
