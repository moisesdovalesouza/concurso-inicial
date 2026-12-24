-- Concurso Inicial: a conta noturna pode rodar mais de uma vez na mesma transação.
create or replace function concurso_recalcular_estatisticas() returns integer
language plpgsql security definer set search_path = public as $$
declare
  r_id integer; n_av integer;
begin
  drop table if exists _antes, _base;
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
