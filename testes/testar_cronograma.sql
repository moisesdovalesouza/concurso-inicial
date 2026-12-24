-- Roda depois de 0001 a 0006 e das árvores; desfaz tudo no fim.
do $$
declare
  ua uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); t int; d int; a int; pl bigint; bl bigint; v text; n int;
  ok text := ''; falhas text := '';
begin
  select id into t from concurso_trilha where slug = 'cagece-advogado';
  select id into d from concurso_disciplina where trilha_id = t order by ordem limit 1;
  select id into a from concurso_assunto where disciplina_id = d order by ordem limit 1;
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into concurso_plano (trilha_id, nome, minutos_semana) values (t, 'Plano', 600) returning id into pl;
  insert into concurso_plano_bloco (plano_id, data, disciplina_id, minutos_previstos) values (pl, current_date, d, 120) returning id into bl;
  insert into concurso_plano_bloco_assunto (bloco_id, assunto_id) values (bl, a);
  update concurso_plano_bloco set minutos_feitos = 70 where id = bl;
  select coalesce(concluido_em::text, 'aberto') into v from concurso_plano_bloco where id = bl;
  if v = 'aberto' then ok := ok || 'parcial-aberto '; else falhas := falhas || 'parcial-fechou '; end if;
  update concurso_plano_bloco set minutos_feitos = 120 where id = bl;
  select coalesce(concluido_em::text, 'aberto') into v from concurso_plano_bloco where id = bl;
  if v <> 'aberto' then ok := ok || 'horas-fecham '; else falhas := falhas || 'horas-nao-fecham '; end if;
  update concurso_plano_bloco set concluido_em = null where id = bl;
  select coalesce(concluido_em::text, 'aberto') into v from concurso_plano_bloco where id = bl;
  if v = 'aberto' then ok := ok || 'reabre '; else falhas := falhas || 'nao-reabre '; end if;
  update concurso_plano_bloco set concluido_em = now() where id = bl;
  update concurso_plano_bloco_assunto set visto = true where bloco_id = bl;
  select visto::text into v from concurso_plano_bloco_assunto where bloco_id = bl;
  if v = 'true' then ok := ok || 'assunto-visto '; else falhas := falhas || 'assunto '; end if;
  begin insert into concurso_plano (trilha_id, nome, minutos_semana) values (t, 'Outro', 300); falhas := falhas || 'dois-ativos ';
  exception when unique_violation then ok := ok || 'um-plano-ativo '; end;
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  select count(*) into n from concurso_plano_bloco; if n = 0 then ok := ok || 'nao-ve-alheio '; else falhas := falhas || 've-alheio '; end if;
  update concurso_plano_bloco set concluido_em = null where id = bl; get diagnostics n = row_count;
  if n = 0 then ok := ok || 'nao-mexe-alheio '; else falhas := falhas || 'mexeu-alheio '; end if;
  begin insert into concurso_plano_bloco (plano_id, data, disciplina_id, minutos_previstos, user_id) values (pl, current_date, d, 60, ub); falhas := falhas || 'bloco-em-plano-alheio ';
  exception when others then ok := ok || 'barra-plano-alheio '; end;
  reset role;
  raise exception 'RESULTADO (tudo desfeito) | certos: % | falhas: %', ok, coalesce(nullif(falhas, ''), 'nenhuma');
end $$;
