-- Roda depois da 0008, numa cópia da base. Tudo dentro de uma transação desfeita no fim.
\set ON_ERROR_STOP 1
begin;
create temp table r (nome text, ok boolean, info text);
grant insert, select on r to authenticated;
insert into concurso_curador values ('00000000-0000-0000-0000-0000000000c1') on conflict do nothing;

-- Estrutura e dados iniciais
insert into r select 'toda assunto de edital tem par na árvore geral', count(*) = 0, count(*)::text from concurso_assunto a join concurso_disciplina d on d.id = a.disciplina_id where d.trilha_id is not null and a.geral_id is null;
insert into r select 'a vista geral tem uma linha por ligação de questão', (select count(*) from concurso_questao_assunto_geral) = (select count(*) from concurso_questao_assunto), null;
insert into r select 'a vista aponta só para a árvore geral', count(*) = 0, count(*)::text from concurso_questao_assunto_geral g join concurso_assunto a on a.id = g.assunto_id join concurso_disciplina d on d.id = a.disciplina_id where d.trilha_id is not null;
insert into r select 'Direito de Empresa e Direito Empresarial viram uma só', count(*) = 1, null from concurso_disciplina where trilha_id is null and nome in ('Direito Empresarial', 'Direito de Empresa');
insert into r select 'provas atuais ganharam carreira', count(*) = 0, null from concurso_prova where carreira_id is null;
insert into r select 'focos prontos criados, Cagece ligado ao edital', (select count(*) from concurso_foco where user_id is null) >= 9 and exists (select 1 from concurso_foco f join concurso_trilha t on t.id = f.trilha_id where f.slug = 'cagece' and t.slug = 'cagece-advogado'), null;

-- Prova importada sem trilha
insert into concurso_banca (sigla, nome) values ('TESTE-B', 'Banca de teste') on conflict do nothing;
insert into concurso_orgao (sigla, nome, uf, esfera, segmento) values ('TESTE-SAN', 'Saneamento de teste', 'SP', 'estatal', '{saneamento}');
insert into concurso_prova (orgao_id, banca_id, ano, cargo, formato, situacao, carreira_id, area_cargo, nivel)
  select o.id, b.id, 2024, 'Analista de teste', 'multipla_escolha', 'importada', c.id, 'administrativa', 'superior' from concurso_orgao o, concurso_banca b, concurso_carreira c where o.sigla = 'TESTE-SAN' and b.sigla = 'TESTE-B' and c.slug = 'estatais-geral';
insert into r select 'prova importada sem trilha entra', exists (select 1 from concurso_prova where cargo = 'Analista de teste' and trilha_id is null and situacao = 'importada'), null;
insert into concurso_questao (prova_id, numero, tipo, enunciado, alternativas, gabarito_definitivo)
  select id, 1, 'multipla_escolha', 'Enunciado de teste', '[{"letra":"A","texto":"a"}]', 'A' from concurso_prova where cargo = 'Analista de teste';
insert into concurso_questao_assunto (questao_id, assunto_id, confianca, origem)
  select q.id, ac.geral_id, 0.92, 'auto' from concurso_questao q, concurso_assunto ac join concurso_disciplina d on d.id = ac.disciplina_id join concurso_trilha t on t.id = d.trilha_id
  where q.enunciado = 'Enunciado de teste' and t.slug = 'cagece-advogado' and d.nome = 'Direito Administrativo' order by ac.id limit 1;
insert into r select 'questão classificada direto na árvore geral aparece na vista', exists (select 1 from concurso_questao_assunto_geral g join concurso_questao q on q.id = g.questao_id where q.enunciado = 'Enunciado de teste' and g.origem = 'auto' and g.confianca = 0.92), null;
-- Foco Cagece alcança a questão da outra companhia pelo assunto do edital
insert into r select 'o edital da Cagece alcança a questão de outra companhia pelo assunto geral', exists (
  select 1 from concurso_questao_assunto_geral g join concurso_questao q on q.id = g.questao_id
  where q.enunciado = 'Enunciado de teste' and g.assunto_id in (select a.geral_id from concurso_assunto a join concurso_disciplina d on d.id = a.disciplina_id join concurso_trilha t on t.id = d.trilha_id where t.slug = 'cagece-advogado')), null;

-- Estatística antiga continua rodando
select concurso_recalcular_estatisticas();
insert into r select 'a estatística continua sem a prova importada', (select count(*) from concurso_est_resumo) > 0 and not exists (select 1 from concurso_est_resumo where trilha_id is null), null;

-- Segurança: pessoa comum
set local role authenticated; set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
insert into r select 'pessoa comum lê os focos prontos', count(*) >= 9, null from concurso_foco;
insert into concurso_foco (nome, user_id, filtros) values ('Meu foco', '00000000-0000-0000-0000-0000000000a1', '{"carreira":["delegado"],"uf":["RS"]}');
insert into r select 'pessoa comum cria o próprio foco', exists (select 1 from concurso_foco where nome = 'Meu foco'), null;
insert into r select 'pessoa comum não vê o inventário nem as rodadas', (select count(*) from concurso_fonte) = 0 and (select count(*) from concurso_importacao_rodada) = 0, null;
do $$ begin
  begin insert into concurso_foco (nome, filtros) values ('Pronto falso', '{}'); insert into r values ('pessoa comum não cria foco pronto', false, null);
  exception when others then insert into r values ('pessoa comum não cria foco pronto', true, null); end;
  begin perform concurso_assunto_unir(1, 2); insert into r values ('pessoa comum não junta assuntos', false, null);
  exception when others then insert into r values ('pessoa comum não junta assuntos', true, null); end;
  begin insert into concurso_fonte (carreira_id, orgao, ano, cargo) values (1, 'X', 2024, 'Y'); insert into r values ('pessoa comum não grava no inventário', false, null);
  exception when others then insert into r values ('pessoa comum não grava no inventário', true, null); end;
end $$;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a2';
insert into r select 'outra pessoa não vê o foco alheio', not exists (select 1 from concurso_foco where nome = 'Meu foco'), null;
-- Curador
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
insert into concurso_fonte (carreira_id, orgao, uf, ano, cargo, banca, url_prova) select id, 'Sabesp', 'SP', 2024, 'Advogado', 'Vunesp', 'https://exemplo.invalid/prova.pdf' from concurso_carreira where slug = 'estatais-juridico';
insert into r select 'curador grava no inventário', exists (select 1 from concurso_fonte where orgao = 'Sabesp'), null;
insert into concurso_foco (slug, nome, filtros) values ('teste-pronto', 'Pronto do curador', '{}');
insert into r select 'curador cria foco pronto', exists (select 1 from concurso_foco where slug = 'teste-pronto'), null;
reset role;

select case when ok then 'ok    ' else 'FALHA ' end || nome || coalesce('  [' || info || ']', '') from r;
select case when bool_and(ok) then 'TUDO CERTO' else 'HÁ FALHAS' end from r;
rollback;
