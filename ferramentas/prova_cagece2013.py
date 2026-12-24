#!/usr/bin/env python3
"""Gera o SQL da prova Advogado - Direito, Cagece 2013 (FUNCAB, S01-P), a partir da transcrição e do gabarito da FUNCAB impresso em 30/05/2013.
Cópia de terceiro (jcconcursos 30551 e gabarito 31277), não oficial."""
import re, json, pathlib, sys
TXT = pathlib.Path('/mnt/project-files/concurso-cagece/provas/cagece_2013_advogado.txt').read_text()
GAB = list('DCBAEBDCECABADC' 'CDABD' 'EDAAC' 'BCEAD' 'DBAEBBABCEECDBEAECAC')
assert len(GAB) == 50
LP, AT, RL, INF = 'Língua Portuguesa', 'Atualidades', 'Raciocínio Lógico Matemático', 'Informática Básica'
CON, ADM, FT, TRA, PRE, CIV, PC = 'Direito Constitucional', 'Direito Administrativo', 'Direito Financeiro e Tributário', 'Direito do Trabalho e Processo do Trabalho', 'Direito Previdenciário', 'Direito Civil', 'Direito Processual Civil'
COMP, CLA, PONT, COES = 'Compreensão e interpretação de textos', 'Classes de palavras, concordância e regência', 'Crase, pontuação e colocação pronominal', 'Coesão, coerência e reescrita de frases'
A = {1: (LP, COMP), 2: (LP, COMP), 3: (LP, COES), 4: (LP, CLA), 5: (LP, COMP), 6: (LP, COES), 7: (LP, CLA), 8: (LP, CLA), 9: (LP, CLA), 10: (LP, COES),
     11: (LP, COES), 12: (LP, CLA), 13: (LP, CLA), 14: (LP, PONT), 15: (LP, PONT)}
for n in range(16, 21): A[n] = (AT, 'Política, economia e sociedade: fatos recentes')
for n in range(21, 26): A[n] = (RL, 'Proposições, conectivos e equivalências lógicas')
A.update({26: (INF, 'Editores de texto e planilhas'), 27: (INF, 'Segurança da informação e proteção de dados'), 28: (INF, 'Internet, correio eletrônico e navegação'),
          29: (INF, 'Editores de texto e planilhas'), 30: (INF, 'Sistema operacional e arquivos'),
          31: (CON, 'Princípios fundamentais, direitos e garantias'), 32: (CON, 'Controle de constitucionalidade'), 33: (CON, 'Princípios fundamentais, direitos e garantias'),
          34: (CON, 'Poderes da República e processo legislativo'), 35: (TRA, 'Empregado público de estatal: concurso, dispensa e teto'),
          36: (ADM, 'Licitações e contratos das estatais'), 37: (CON, 'Poderes da República e processo legislativo'), 38: (ADM, 'Processo administrativo'),
          39: (ADM, 'Improbidade administrativa'), 40: (PC, 'Procedimento comum, sentença e cumprimento'), 41: (CON, 'Administração Pública na Constituição'),
          42: (FT, 'Obrigação, crédito, prescrição e decadência'), 43: (CIV, 'LINDB e parte geral'), 44: (CIV, 'LINDB e parte geral'), 45: (PC, 'Recursos e precedentes'),
          46: (PC, 'Procedimento comum, sentença e cumprimento'), 47: (CIV, 'Prescrição e decadência'), 48: (CON, 'Ordem econômica, estatais e serviços públicos'),
          49: (PRE, 'Regime geral: segurados, custeio e benefícios'), 50: (CON, 'Interpretação constitucional')})
NOVOS = [(CON, 'Poderes da República e processo legislativo'), (CON, 'Interpretação constitucional')]
FORMA = {34: 'jurisprudencia', 35: 'jurisprudencia', 36: 'jurisprudencia', 50: 'doutrina'}
q, cur, base, de = {}, None, '', ''
for ln in TXT.splitlines():
    if ln.startswith('#') and not ln.startswith('## '): continue
    if ln.startswith('## '):
        de, base = [x.strip() for x in ln[3:].split('|', 1)]
    elif re.match(r'^\d+ \| ', ln):
        n, t = ln.split(' | ', 1); cur = int(n); q[cur] = {'de': de, 'b': base or None, 't': t.strip(), 'alt': []}
    elif re.match(r'^[A-E]\) ', ln):
        q[cur]['alt'].append({'letra': ln[0], 'texto': ln[3:].strip()})
assert sorted(q) == list(range(1, 51)) and all(len(v['alt']) == 5 for v in q.values())
linhas = [{'n': n, 'de': q[n]['de'], 'd': A[n][0], 'a': A[n][1], 'b': q[n]['b'], 't': q[n]['t'], 'alt': q[n]['alt'], 'g': GAB[n-1], 'f': FORMA.get(n, 'lei')} for n in range(1, 51)]
J = json.dumps(linhas, ensure_ascii=False, separators=(',', ':')).replace("'", "''")
P = "(select p.id from concurso_prova p join concurso_orgao o on o.id = p.orgao_id where o.sigla = 'Cagece' and p.ano = 2013 and p.cargo = 'Advogado - Direito')"
sql = f"""insert into concurso_banca (sigla, nome) values ('FUNCAB', 'Fundação Professor Carlos Augusto Bittencourt') on conflict (sigla) do nothing;
insert into concurso_orgao (sigla, nome, uf, esfera) values ('Cagece', 'Companhia de Água e Esgoto do Ceará', 'CE', 'estatal') on conflict (sigla) do nothing;
insert into concurso_prova (trilha_id, orgao_id, banca_id, ano, cargo, formato, n_questoes, oficial, fonte_prova_url, fonte_gabarito_url, situacao, observacao)
 select t.id, o.id, b.id, 2013, 'Advogado - Direito', 'multipla_escolha', 50, false, 'https://jcconcursos.com.br/media/uploads/provas/provas/2013/30551.pdf', 'https://jcconcursos.com.br/media/uploads/provas/gabaritos/2013/31277.pdf', 'extraida',
 'Cópia de terceiro (JC Concursos), não oficial. Caderno S01-P transcrito por CLDE; gabarito da FUNCAB impresso em 30/05/2013, sem indicação de preliminar ou definitivo e sem anuladas. Texto de Língua Portuguesa não transcrito (direito autoral de terceiro). Assuntos classificados por CLDE.'
 from concurso_trilha t, concurso_orgao o, concurso_banca b where t.slug = 'cagece-advogado' and o.sigla = 'Cagece' and b.sigla = 'FUNCAB' on conflict (orgao_id, ano, cargo) do nothing;
insert into concurso_assunto (disciplina_id, nome, ordem, origem) select di.id, v.a, 50, 'prova' from (values {', '.join(f"('{d}', '{a}')" for d, a in NOVOS)}) v(d, a)
 join concurso_disciplina di on di.nome = v.d join concurso_trilha t on t.id = di.trilha_id and t.slug = 'cagece-advogado' on conflict (disciplina_id, nome) do nothing;
with j as (select * from json_to_recordset('{J}'::json) as x(n int, de text, d text, a text, b text, t text, alt jsonb, g text, f text)),
ins as (insert into concurso_questao (prova_id, numero, tipo, disciplina_edital, disciplina_id, texto_base, enunciado, alternativas, gabarito_preliminar, gabarito_definitivo, situacao, forma, conferida)
 select {P}, j.n, 'multipla_escolha', j.de, di.id, j.b, j.t, j.alt, j.g, j.g, 'valida', j.f, false from j join concurso_disciplina di on di.nome = j.d join concurso_trilha tr on tr.id = di.trilha_id and tr.slug = 'cagece-advogado'
 on conflict (prova_id, numero) do nothing returning id, numero, disciplina_id)
insert into concurso_questao_assunto (questao_id, assunto_id, principal)
 select ins.id, a.id, true from ins join j on j.n = ins.numero join concurso_assunto a on a.disciplina_id = ins.disciplina_id and a.nome = j.a on conflict do nothing;
"""
pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/cg/cagece2013.sql').write_text(sql)
print('ok', len(sql))
