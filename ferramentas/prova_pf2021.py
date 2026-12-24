#!/usr/bin/env python3
"""Gera o SQL da prova Delegado PF 2021 (Cebraspe) a partir da transcrição e do gabarito definitivo oficial.
Transcrição: /mnt/project-files/concurso-cagece/provas/pf_2021_delegado.txt (CLDE, pela tela, 24/12/2026).
Gabarito: gab_definitivo_dpf.pdf, site da Polícia Federal (matriz 577). X = anulado. Item 36 mudou de C para E."""
import re, pathlib, sys
TXT = pathlib.Path('/mnt/project-files/concurso-cagece/provas/pf_2021_delegado.txt').read_text()
GAB = ('C X C X E C E C C E C E C E E E C C C E C C E C E C C C E E C C E E E E C E E E '
       'C C E E C C C E E C C E X C C E E C E C E E C E C C E C C E C E C C E E C C E E '
       'C C C E E E E C E C E E C C C E C E C C E C C E C C C E C E E X E C C C E E C E').split()
assert len(GAB) == 120
ALTERADA = {36: 'C'}
# assunto principal de cada item: (disciplina, assunto); disciplina ou assunto que não existe na árvore entra com origem 'prova'
A = {}
def faixa(ns, d, a):
    for n in ns: A[n] = (d, a)
ADM, CON, CIV, PEN, PPE, LPE = 'Direito Administrativo', 'Direito Constitucional', 'Direito Civil', 'Direito Penal', 'Direito Processual Penal', 'Legislação Penal Especial'
faixa(range(1, 4), ADM, 'Improbidade administrativa (Lei 8.429 de 1992) e Lei Anticorrupção (Lei 12.846 de 2013)')
faixa(range(4, 6), ADM, 'Responsabilidade civil do Estado')
faixa(range(6, 10), ADM, 'Controle administrativo, legislativo e judicial')
faixa(range(10, 13), ADM, 'Processo administrativo e processo administrativo disciplinar')
faixa(range(13, 16), ADM, 'Agentes públicos e disposições constitucionais')
faixa(range(16, 19), CON, 'Teoria da Constituição, interpretação e eficácia das normas')
faixa([19, 20, 21, 23], CON, 'Direitos e garantias individuais, coletivos e sociais')
faixa([22, 24], CON, 'Estado de defesa, estado de sítio, segurança pública e Polícia Civil')
faixa([25, 26, 27], CON, 'Poder Judiciário e funções essenciais à Justiça')
faixa(range(28, 31), CON, 'Controle de constitucionalidade')
faixa([31, 33], CIV, 'Pessoas jurídicas, domicílio e bens')
faixa([32], CIV, 'Atos unilaterais e responsabilidade civil')
faixa(range(34, 37), 'Direito Processual Civil', 'Jurisdição, competência e tutela provisória')
faixa(range(37, 40), 'Direito Empresarial', 'Sociedade em comum, responsabilidade dos sócios e recuperação judicial')
faixa(range(40, 44), 'Direito Internacional e Migração', 'Extradição e Lei de Migração (Lei 13.445 de 2017)')
faixa([44, 45, 46, 99, 102], LPE, 'Organização criminosa (Lei 12.850 de 2013)')
faixa([47, 98], LPE, 'Drogas (Lei 11.343 de 2006)')
faixa([48, 83, 84, 85], LPE, 'Ordem tributária e econômica (Leis 8.137 de 1990 e 8.176 de 1991)')
faixa([49], LPE, 'Estatuto do Desarmamento (Lei 10.826 de 2003)')
faixa([50], LPE, 'Crimes ambientais (Lei 9.605 de 1998)')
faixa([51], LPE, 'Abuso de autoridade (Lei 13.869 de 2019)')
faixa(range(75, 80), LPE, 'Lavagem de dinheiro (Lei 9.613 de 1998)')
faixa([80, 81, 82], LPE, 'Crimes contra o Sistema Financeiro Nacional (Lei 7.492 de 1986)')
faixa([52, 71, 72, 74], PEN, 'Crimes contra a paz pública e a fé pública')
faixa([53, 55, 56], PEN, 'Crimes contra o patrimônio')
faixa([54], PEN, 'Crimes contra a pessoa')
faixa(range(57, 61), PEN, 'Penas, medidas de segurança e extinção da punibilidade')
faixa([61, 62, 64], PEN, 'Dolo, culpa, tentativa, desistência, arrependimento e ilicitude')
faixa([63], PEN, 'Culpabilidade e excludentes')
faixa([65], PEN, 'Concurso de pessoas')
faixa([66, 67, 68, 69, 70, 73], PEN, 'Crimes contra a administração pública')
faixa(range(86, 90), PPE, 'Prisão, medidas cautelares e liberdade provisória')
faixa(range(90, 93), PPE, 'Jurisdição e competência')
faixa([93, 94, 95, 96, 97, 100, 101], PPE, 'Provas')
faixa(range(103, 106), 'Criminologia', 'Conceito, objetos, prevenção e controle social')
faixa([106, 107], 'Direito Previdenciário', 'Financiamento da seguridade social')
faixa(range(108, 114), 'Direito Previdenciário', 'Segurados, benefícios e crimes previdenciários')
faixa([114, 115], 'Direito Financeiro', 'Orçamento, emendas e transferências')
faixa(range(116, 121), 'Direito Tributário', 'Princípios, legislação e crédito tributário')
assert sorted(A) == list(range(1, 121)), [n for n in range(1, 121) if n not in A]
JURIS = re.compile(r'STF|STJ|Supremo|Superior Tribunal|tribunais superiores|jurisprud|[Ss]úmula', re.I)
DOUT = set(range(16, 19)) | set(range(61, 66)) | set(range(103, 106))
itens, base, disc_ed = {}, None, None
for ln in TXT.splitlines():
    if ln.startswith('## '):
        disc_ed, base = [x.strip() for x in ln[3:].split('|', 1)]
    elif re.match(r'^\d+ \| ', ln):
        n, t = ln.split(' | ', 1); itens[int(n)] = (disc_ed, base, t.strip())
assert sorted(itens) == list(range(1, 121))
q = lambda v: 'null' if v is None else "'" + str(v).replace("'", "''") + "'"
out = ["-- Prova real: Delegado de Polícia Federal 2021 (Cebraspe). Gerado por ferramentas/prova_pf2021.py.",
"insert into concurso_banca (sigla, nome) values ('Cebraspe', 'Centro Brasileiro de Pesquisa em Avaliação e Seleção e de Promoção de Eventos') on conflict (sigla) do nothing;",
"insert into concurso_orgao (sigla, nome, uf, esfera) values ('PF', 'Polícia Federal', null, 'federal') on conflict (sigla) do nothing;",
"insert into concurso_prova (trilha_id, orgao_id, banca_id, ano, cargo, formato, n_questoes, oficial, fonte_prova_url, fonte_gabarito_url, situacao, observacao) "
"select t.id, o.id, b.id, 2021, 'Delegado de Polícia Federal', 'certo_errado', 120, true, "
"'https://cdn.cebraspe.org.br/concursos/PF_21/arquivos/CARGO_1_DELEGADO_DE_POLCIA_FEDERAL.PDF', "
"'https://www.gov.br/pf/pt-br/acesso-a-informacao/servidores/concursos/provas-e-gabaritos-de-concursos-anteriores/concurso-carreira-policial-2021/delegado-de-policia-federal/gab_definitivo_dpf.pdf', "
"'extraida', 'Transcrita por CLDE do caderno oficial; gabarito definitivo oficial (matriz 577). Itens 2, 4, 53 e 112 anulados; item 36 mudou de C para E.' "
"from concurso_trilha t, concurso_orgao o, concurso_banca b where t.slug = 'delegado' and o.sigla = 'PF' and b.sigla = 'Cebraspe' on conflict (orgao_id, ano, cargo) do nothing;"]
discs = {}
for n, (d, a) in A.items(): discs.setdefault(d, set()).add(a)
for d, ass in discs.items():
    out.append(f"insert into concurso_disciplina (trilha_id, nome, ordem, origem) select id, {q(d)}, 50, 'prova' from concurso_trilha where slug = 'delegado' on conflict (trilha_id, nome) do nothing;")
    for a in sorted(ass):
        out.append(f"insert into concurso_assunto (disciplina_id, nome, ordem, origem) select di.id, {q(a)}, 50, 'prova' from concurso_disciplina di join concurso_trilha t on t.id = di.trilha_id and t.slug = 'delegado' where di.nome = {q(d)} on conflict (disciplina_id, nome) do nothing;")
P = "(select p.id from concurso_prova p join concurso_orgao o on o.id = p.orgao_id where o.sigla = 'PF' and p.ano = 2021 and p.cargo = 'Delegado de Polícia Federal')"
import json
linhas = []
for n in range(1, 121):
    d_ed, b, t = itens[n]; d, a = A[n]; g = GAB[n - 1]
    sit = 'anulada' if g == 'X' else ('alterada' if n in ALTERADA else 'valida')
    gd = None if g == 'X' else g; gp = ALTERADA.get(n, None if g == 'X' else g)
    forma = 'jurisprudencia' if JURIS.search(b + ' ' + t) else 'doutrina' if n in DOUT else 'caso' if 'hipotética' in b else 'lei'
    linhas.append({'n': n, 'de': d_ed, 'd': d, 'a': a, 'b': b, 't': t, 'gp': gp, 'gd': gd, 's': sit, 'f': forma})
J = json.dumps(linhas, ensure_ascii=False, separators=(',', ':')).replace("'", "''")
out.append(f"""with j as (select * from json_to_recordset('{J}'::json) as x(n int, de text, d text, a text, b text, t text, gp text, gd text, s text, f text)),
ins as (insert into concurso_questao (prova_id, numero, tipo, disciplina_edital, disciplina_id, texto_base, enunciado, gabarito_preliminar, gabarito_definitivo, situacao, forma, conferida)
 select {P}, j.n, 'certo_errado', j.de, di.id, j.b, j.t, j.gp, j.gd, j.s, j.f, false from j join concurso_disciplina di on di.nome = j.d join concurso_trilha tr on tr.id = di.trilha_id and tr.slug = 'delegado'
 on conflict (prova_id, numero) do nothing returning id, numero, disciplina_id)
insert into concurso_questao_assunto (questao_id, assunto_id, principal)
 select ins.id, a.id, true from ins join j on j.n = ins.numero join concurso_assunto a on a.disciplina_id = ins.disciplina_id and a.nome = j.a on conflict do nothing;""")
pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/pf2021.sql').write_text('\n'.join(out) + '\n')
print('itens', len(itens), 'anuladas', GAB.count('X'), 'C', GAB.count('C'), 'E', GAB.count('E'), 'disciplinas', len(discs))
