#!/usr/bin/env python3
"""Monta o banco de laboratório com dados FICTÍCIOS, roda a conta noturna de verdade e
exporta lab/dados-lab.json, que o app lê no modo laboratório.
Usa a árvore real de Delegado (lab/taxonomia-delegado.json). Bancas, órgãos, questões e
respostas são inventados: Banca A, Banca B, Banca C, Prova de teste 01 e assim por diante.
Uso: python3 -I ferramentas/semear_lab.py  (Postgres de teste em /tmp/pglab, porta 55432)."""
import json, random, subprocess, pathlib, uuid
RAIZ = pathlib.Path(__file__).resolve().parent.parent
PSQL = ['psql', '-h', '/tmp/pglab', '-p', '55432', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q', '-At']
DB = 'concurso_lab'

def sql(cmd, db=DB):
    r = subprocess.run(PSQL + ['-d', db], input=cmd, capture_output=True, text=True)
    if r.returncode: raise SystemExit('ERRO SQL: ' + r.stderr)
    return r.stdout.strip()

def q(v):
    if v is None: return 'null'
    if isinstance(v, bool): return 'true' if v else 'false'
    if isinstance(v, (int, float)): return str(v)
    return "'" + str(v).replace("'", "''") + "'"

sql(f'drop database if exists {DB}; create database {DB};', db='postgres')
for f in [RAIZ / 'testes/supabase_simulado.sql', RAIZ / 'supabase/0001_concurso_base.sql', RAIZ / 'supabase/0002_concurso_estatistica.sql', RAIZ / 'supabase/0003_concurso_recalcular_repetivel.sql', RAIZ / 'supabase/0004_concurso_seguranca.sql']:
    sql(f.read_text())

random.seed(2026)
tax = json.loads((RAIZ / 'lab/taxonomia-delegado.json').read_text())
S = ["insert into concurso_trilha (slug, nome, cargo) values ('delegado', 'Delegado', 'Delegado de Polícia'), ('cagece-advogado', 'Advogado Cagece', 'Advogado')",
     "insert into concurso_banca (sigla, nome) values ('Banca A', 'Banca A (fictícia)'), ('Banca B', 'Banca B (fictícia)'), ('Banca C', 'Banca C (fictícia)')"]
UFS = ['CE', 'DF', 'PR', 'PI', 'SP', 'AM', 'RJ', 'PE', 'AL', 'RN', 'SC', 'ES']
S.append('insert into concurso_orgao (sigla, nome, uf, esfera) values ' + ','.join(f"('Teste {k+1:02d}', 'Prova de teste {k+1:02d}', '{u}', 'estadual')" for k, u in enumerate(UFS)))
assuntos = []  # (id, disciplina_idx, importante)
aid = 0
for di, d in enumerate(tax['disciplinas']):
    S.append(f"insert into concurso_disciplina (trilha_id, nome, ordem) values (1, {q(d['disciplina'])}, {di})")
    for ai, a in enumerate(d['assuntos']):
        aid += 1
        S.append(f"insert into concurso_assunto (disciplina_id, nome, ordem) values ({di+1}, {q(a['nome'])}, {ai})")
        assuntos.append((aid, di, a.get('importante', False)))
sql(';\n'.join(S) + ';')
ND = len(tax['disciplinas'])
# Provas: banca A tem ordem fixa, banca B varia, banca C tem uma prova só.
PROVAS = [(1, 1, 2021), (2, 1, 2022), (3, 1, 2022), (4, 1, 2023), (5, 1, 2024), (6, 1, 2025), (7, 1, 2026),
          (8, 2, 2021), (9, 2, 2023), (10, 2, 2024), (11, 2, 2025), (12, 3, 2023)]
FORMAS = {1: [38, 30, 12, 20], 2: [22, 24, 14, 40], 3: [55, 15, 10, 20]}
NQ = {1: 70, 2: 60, 3: 50}
base_ordem = list(range(ND))
qid = 0; LIN = []
for pid, (org, banca, ano) in enumerate(PROVAS, start=1):
    n = NQ[banca]
    ordem = base_ordem[:] if banca != 2 else random.sample(base_ordem[:3], 3) + random.sample(base_ordem[3:], ND - 3)
    if banca == 3: ordem = [2, 3, 0, 1] + base_ordem[4:]
    fmt = 'certo_errado' if banca == 1 else 'multipla_escolha'
    LIN.append(f"insert into concurso_prova (trilha_id, orgao_id, banca_id, ano, cargo, formato, n_questoes, situacao, observacao) values (1, {org}, {banca}, {ano}, 'Delegado', '{fmt}', {n}, 'conferida', 'Prova fictícia de laboratório')")
    tam = [n // ND] * ND
    for k in range(n - sum(tam)): tam[k] += 1
    num = 0
    for pos, di in enumerate(ordem):
        da = [a for a in assuntos if a[1] == di]
        pesos = [4 if a[2] else 1 for a in da]
        for _ in range(tam[pos]):
            num += 1; qid += 1
            a = random.choices(da, pesos)[0]
            forma = random.choices(['lei', 'jurisprudencia', 'doutrina', 'caso'], FORMAS[banca])[0]
            anulada = random.random() < 0.02
            if fmt == 'certo_errado':
                alts = []; gab = random.choice(['C', 'E'])
            else:
                alts = [{'letra': L, 'texto': f'Alternativa {L} da questão fictícia {qid}.'} for L in 'ABCDE']; gab = random.choice('ABCDE')
            des = random.random() < 0.02
            LIN.append(f"""insert into concurso_questao (prova_id, numero, tipo, disciplina_id, enunciado, alternativas, gabarito_definitivo, situacao, forma, desatualizada, desatualizada_motivo, comentario, comentario_fonte, comentario_conferido)
values ({pid}, {num}, '{fmt}', {di+1}, {q(f'Questão fictícia {qid} de laboratório. O texto real entra quando a prova for extraída e conferida.')}, {q(json.dumps(alts, ensure_ascii=False))}::jsonb,
 {'null' if anulada else q(gab)}, '{'anulada' if anulada else 'valida'}', '{forma}', {q(des)}, {q('lei revogada (exemplo fictício)') if des else 'null'},
 {q('Comentário fictício de laboratório.') if qid % 3 == 0 else 'null'}, {q('Fonte fictícia') if qid % 3 == 0 else 'null'}, {q(qid % 3 == 0)})""")
            LIN.append(f"insert into concurso_questao_assunto values ({qid}, {a[0]}, true)")
sql(';\n'.join(LIN) + ';')
# Respostas fictícias de 12 pessoas fictícias, para a estatística de cada questão.
R = []
for u in range(12):
    us = str(uuid.UUID(int=u + 1))
    for qn in random.sample(range(1, qid + 1), 120):
        R.append(f"('{us}', {qn}, (select case when random() < 0.62 then coalesce(gabarito_definitivo, 'C') else (case tipo when 'certo_errado' then (case gabarito_definitivo when 'C' then 'E' else 'C' end) else 'A' end) end from concurso_questao where id = {qn}))")
sql('insert into concurso_resposta (user_id, questao_id, resposta) values ' + ',\n'.join(R) + ';')
sql('select concurso_recalcular_estatisticas();')

def tabela(nome, cols='*', where=''):
    out = sql(f"select coalesce(json_agg(t), '[]') from (select {cols} from {nome} {where}) t")
    return json.loads(out)

dados = {
    'formato': 'concurso-inicial.lab.v1', 'aviso': 'Dados fictícios de laboratório. Nenhum número aqui vale como estatística real.',
    'trilhas': tabela('concurso_trilha'), 'bancas': tabela('concurso_banca'), 'orgaos': tabela('concurso_orgao'),
    'provas': tabela('concurso_prova', 'id, trilha_id, orgao_id, banca_id, ano, cargo, formato, n_questoes, situacao, oficial'),
    'disciplinas': tabela('concurso_disciplina', 'id, trilha_id, nome, ordem', 'where ativa order by ordem'),
    'assuntos': tabela('concurso_assunto', 'id, disciplina_id, nome, ordem', 'where ativo order by disciplina_id, ordem'),
    'questoes': tabela('concurso_questao q left join concurso_questao_assunto qa on qa.questao_id = q.id and qa.principal',
                       'q.id, q.prova_id, q.numero, q.tipo, q.disciplina_id, qa.assunto_id, q.enunciado, q.alternativas, q.gabarito_definitivo as gabarito, q.situacao, q.forma, q.desatualizada, q.desatualizada_motivo, q.comentario, q.comentario_fonte', 'order by q.id'),
    'est': {k: tabela('concurso_est_' + k) for k in ['resumo', 'assunto', 'posicao', 'posicao_assunto', 'ordem', 'forma', 'ano', 'questao_publica']},
    'rodada': tabela('concurso_est_rodada', '*', 'order by id desc limit 1')[0],
}
(RAIZ / 'lab/dados-lab.json').write_text(json.dumps(dados, ensure_ascii=False, separators=(',', ':')))
print('questões', qid, 'provas', len(PROVAS), 'rodada', dados['rodada']['id'], 'tamanho', (RAIZ / 'lab/dados-lab.json').stat().st_size)
