-- Teste no Supabase de homologação: roda tudo e desfaz no fim (a exceção final devolve o resultado).
-- Resultado de 24/12/2026: 12 conferências certas na primeira bateria e 4 na segunda, depois do 0004.
-- Bateria completa no histórico do projeto; esta é a segunda, curta.
do $$
declare
  t int; b1 int; d1 int; a1 int; p int; q int; x int; ok text := ''; falhas text := ''; v text;
  ua uuid := gen_random_uuid(); uc uuid := gen_random_uuid();
begin
  insert into concurso_trilha (slug, nome, cargo) values ('teste-homolog', 'Teste', 'Teste') returning id into t;
  insert into concurso_banca (sigla, nome) values ('TB1', 'Banca teste 1') returning id into b1;
  insert into concurso_disciplina (trilha_id, nome) values (t, 'Disc') returning id into d1;
  insert into concurso_assunto (disciplina_id, nome) values (d1, 'A') returning id into a1;
  insert into concurso_orgao (sigla, nome, uf, esfera) values ('TO1', 'Órgão teste', 'CE', 'estadual') returning id into x;
  insert into concurso_prova (trilha_id, orgao_id, banca_id, ano, cargo, formato, n_questoes, situacao) values (t, x, b1, 2025, 'Teste', 'certo_errado', 5, 'conferida') returning id into p;
  insert into concurso_questao (prova_id, numero, tipo, disciplina_id, enunciado, gabarito_definitivo) values (p, 1, 'certo_errado', d1, 'Q', 'C') returning id into q;
  insert into concurso_curador values (uc);
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into concurso_resposta (questao_id, resposta) values (q, 'E');
  select acertou::text into v from concurso_resposta where questao_id = q;
  if v = 'false' then ok := ok || 'corrige '; else falhas := falhas || 'corrige '; end if;
  update concurso_resposta set acertou = true where questao_id = q;
  select acertou::text into v from concurso_resposta where questao_id = q;
  if v = 'false' then ok := ok || 'nao-forja-acerto '; else falhas := falhas || 'forjou-acerto '; end if;
  begin insert into concurso_questao (prova_id, numero, tipo, enunciado) values (p, 2, 'certo_errado', 'x'); falhas := falhas || 'nao-curador-gravou ';
  exception when others then ok := ok || 'nao-curador-barrado '; end;
  perform set_config('request.jwt.claims', json_build_object('sub', uc, 'role', 'authenticated')::text, true);
  begin insert into concurso_questao (prova_id, numero, tipo, enunciado) values (p, 2, 'certo_errado', 'x'); ok := ok || 'curador-grava ';
  exception when others then falhas := falhas || 'curador-barrado '; end;
  reset role;
  raise exception 'RESULTADO (tudo desfeito) | certos: % | falhas: %', ok, coalesce(nullif(falhas, ''), 'nenhuma');
end $$;
