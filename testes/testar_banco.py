#!/usr/bin/env python3
"""Testa o modelo e a conta noturna num Postgres de laboratório, com dados fictícios.
Uso: python3 -I testar.py  (precisa do servidor de teste em /tmp/pglab, porta 55432)."""
import subprocess, sys, random, uuid, pathlib
AQUI = pathlib.Path(__file__).resolve().parent
PSQL = ['psql', '-h', '/tmp/pglab', '-p', '55432', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q', '-At']

def sql(cmd, db='lab', papel=None, user=None, ok=True):
    pre = ''
    if papel:
        pre = f"set role {papel}; " + (f"set request.jwt.claim.sub = '{user}'; " if user else '')
    r = subprocess.run(PSQL + ['-d', db, '-c', pre + cmd], capture_output=True, text=True)
    if ok and r.returncode:
        raise SystemExit('ERRO SQL: ' + r.stderr + '\n' + cmd[:300])
    return r if not ok else r.stdout.strip()

def arquivo(f, db='lab'):
    r = subprocess.run(PSQL + ['-d', db, '-f', str(AQUI.parent / 'supabase' / f if f.startswith('0') else AQUI / f)], capture_output=True, text=True)
    if r.returncode: raise SystemExit(f'ERRO em {f}: {r.stderr}')

falhas = []
def confere(nome, cond, info=''):
    print(('ok    ' if cond else 'FALHA ') + nome + (f'  [{info}]' if info else ''))
    if not cond: falhas.append(nome)

sql('drop database if exists lab', db='postgres'); sql('create database lab', db='postgres')
for f in ['supabase_simulado.sql', '0001_concurso_base.sql', '0002_concurso_estatistica.sql', '0003_concurso_recalcular_repetivel.sql', '0004_concurso_seguranca.sql']: arquivo(f)

# Dados fictícios
random.seed(7)
q = lambda s: "'" + s.replace("'", "''") + "'"
S = []
S.append("insert into concurso_trilha (slug, nome, cargo) values ('delegado', 'Delegado', 'Delegado de Polícia')")
S.append("insert into concurso_banca (sigla, nome) values ('Cebraspe','Cebraspe'),('FGV','FGV'),('Vunesp','Vunesp')")
orgaos = [('PF', None, 'federal'), ('PC-CE', 'CE', 'estadual'), ('PC-DF', 'DF', 'estadual'), ('PC-PR', 'PR', 'estadual'),
          ('PC-PI', 'PI', 'estadual'), ('PC-SP', 'SP', 'estadual'), ('PC-AM', 'AM', 'estadual'), ('PC-RJ', 'RJ', 'estadual'), ('PC-PE', 'PE', 'estadual'), ('PC-AL', 'AL', 'estadual')]
S.append('insert into concurso_orgao (sigla, nome, uf, esfera) values ' + ','.join(f"({q(s)},{q('Órgão fictício '+s)},{q(u) if u else 'null'},{q(e)})" for s, u, e in orgaos))
DISC = ['Penal', 'Processo Penal', 'Constitucional', 'Administrativo']
for k, d in enumerate(DISC):
    S.append(f"insert into concurso_disciplina (trilha_id, nome, ordem) values (1, {q(d)}, {k})")
    for j in range(2):
        S.append(f"insert into concurso_assunto (disciplina_id, nome, ordem) values ({k+1}, {q(d+' assunto '+str(j+1))}, {j})")
# provas: (orgao_id, banca_id, ano, situacao, ordem das disciplinas)
PROVAS = [(1,1,2021,'conferida',[0,1,2,3]),(2,1,2022,'conferida',[0,1,2,3]),(3,1,2023,'conferida',[0,1,2,3]),(8,1,2024,'conferida',[0,1,2,3]),
          (9,1,2025,'conferida',[0,1,2,3]),(4,2,2022,'conferida',[1,0,3,2]),(5,2,2024,'conferida',[0,1,2,3]),(7,2,2025,'conferida',[0,3,1,2]),
          (6,3,2023,'conferida',[2,0,1,3]),(10,1,2026,'listada',[0,1,2,3])]
FORMAS = {1: ['lei','jurisprudencia','caso','lei','doutrina'], 2: ['caso','caso','jurisprudencia','lei','doutrina'], 3: ['lei','lei','lei','caso','jurisprudencia']}
qid = 0; anuladas = 0; validas_conferidas = 0
for pid, (org, banca, ano, sit, ordem) in enumerate(PROVAS, start=1):
    S.append(f"insert into concurso_prova (trilha_id, orgao_id, banca_id, ano, cargo, formato, n_questoes, situacao, observacao) values (1,{org},{banca},{ano},'Delegado','{'certo_errado' if banca==1 else 'multipla_escolha'}',20,{q(sit)},'fictícia, só para teste')")
    for n in range(1, 21):
        qid += 1
        d = ordem[(n - 1) // 5]; assunto = d * 2 + 1 + (1 if n % 5 == 0 else 0)
        anulada = (n == 7)
        tipo = 'certo_errado' if banca == 1 else 'multipla_escolha'
        gab = 'null' if anulada else (q('C') if tipo == 'certo_errado' else q('B'))
        des = 'true' if n == 3 else 'false'
        S.append(f"insert into concurso_questao (prova_id, numero, tipo, disciplina_id, enunciado, gabarito_definitivo, situacao, forma, desatualizada, desatualizada_motivo) values ({pid},{n},'{tipo}',{d+1},'Enunciado fictício {qid}',{gab},'{'anulada' if anulada else 'valida'}',{q(FORMAS[banca][n%5])},{des},{q('lei revogada (teste)') if n==3 else 'null'})")
        S.append(f"insert into concurso_questao_assunto values ({qid},{assunto},true)")
        if sit == 'conferida':
            if anulada: anuladas += 1
            else: validas_conferidas += 1
sql(';\n'.join(S))

# Testes da conta
rod = sql('select concurso_recalcular_estatisticas()')
confere('rodada registrada', rod.isdigit())
n = int(sql('select questoes from concurso_est_rodada order by id desc limit 1'))
confere('anuladas e prova só listada ficam fora da conta', n == validas_conferidas, f'{n} de {validas_conferidas}')
confere('desatualizadas contam no histórico', int(sql("select count(*) from concurso_est_base b join concurso_questao q on q.id=b.questao_id where q.desatualizada")) == 9)
res = dict(l.split('|', 1) for l in sql("select coalesce(banca_id,0), n_provas||'|'||conclusiva from concurso_est_resumo where trilha_id=1").splitlines())
confere('Cebraspe com 5 provas é conclusiva', res['1'] == '5|true', res['1'])
confere('FGV com 3 provas não é conclusiva', res['2'] == '3|false', res['2'])
confere('todas as bancas somam 9 provas', res['0'].startswith('9|'), res['0'])
w = dict(l.split('|') for l in sql("select coalesce(banca_id,0), coalesce(w::text,'nulo') from concurso_est_ordem").splitlines())
confere('ordem idêntica na Cebraspe dá W = 1', w['1'] == '1.000', w['1'])
confere('ordem variada na FGV dá W menor que 1', w['2'] != 'nulo' and float(w['2']) < 1, w['2'])
confere('Vunesp com 1 prova fica sem W', w['3'] == 'nulo', w['3'])
confere('faixa de Wilson contém a porcentagem', sql('select count(*) from concurso_est_assunto where not (lo <= pct and pct <= hi)') == '0')
confere('partes do caderno somam 100% por disciplina', sql('select count(*) from (select sum(pct) s from concurso_est_posicao group by trilha_id, coalesce(banca_id,0), disciplina_id) x where abs(s-1) > 0.001') == '0')
pe = float(sql("select pct from concurso_est_posicao where banca_id=1 and disciplina_id=1 and faixa=1"))
confere('Penal concentrado no início do caderno na Cebraspe', pe >= 0.75, str(pe))
confere('partes do caderno somam 100% por assunto', sql('select count(*) from (select sum(pct) s from concurso_est_posicao_assunto group by trilha_id, coalesce(banca_id,0), assunto_id) x where abs(s-1) > 0.001') == '0')
pm = sql("select distinct posicao_media from concurso_est_posicao_assunto where banca_id=1 and assunto_id=1")
confere('assunto de Penal aparece no começo do caderno na Cebraspe', pm != '' and float(pm) < 0.25, pm)
confere('todo assunto da conta tem mapa do caderno', sql("select count(*) from concurso_est_assunto a where not exists (select 1 from concurso_est_posicao_assunto p where p.trilha_id=a.trilha_id and p.banca_id is not distinct from a.banca_id and p.assunto_id=a.assunto_id)") == '0')
confere('formas somam 100% por banca', sql('select count(*) from (select sum(pct) s from concurso_est_forma group by trilha_id, coalesce(banca_id,0)) x where abs(s-1) > 0.001') == '0')
confere('tendência por ano preenchida', int(sql('select count(*) from concurso_est_ano')) > 0)
sql('select concurso_recalcular_estatisticas()')
confere('sem prova nova, nenhum aviso', sql('select avisos from concurso_est_rodada order by id desc limit 1') == '0')
# prova nova da Cebraspe concentrada num assunto de Administrativo
pid = '10'
sql("update concurso_prova set situacao = 'conferida' where id = 10; delete from concurso_questao where prova_id = 10")
for nq in range(1, 21):
    qn = sql(f"insert into concurso_questao (prova_id, numero, tipo, disciplina_id, enunciado, gabarito_definitivo, forma) values ({pid},{nq},'certo_errado',4,'nova {nq}','E','caso') returning id")
    sql(f"insert into concurso_questao_assunto values ({qn.splitlines()[0]},8,true)")
sql('select concurso_recalcular_estatisticas()')
av = int(sql('select avisos from concurso_est_rodada order by id desc limit 1'))
confere('prova nova que muda o ranking gera aviso ao Planejamento', av > 0, f'{av} avisos')
confere('assunto da prova nova sobe para 1º na Cebraspe', sql("select posicao from concurso_est_assunto where banca_id=1 and assunto_id=8") == '1')

# Segurança por linha
A, B, C = str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4())
sql(f"insert into concurso_resposta (questao_id, resposta) values (1, 'C')", papel='authenticated', user=A)
confere('resposta corrigida pelo gabarito', sql("select acertou from concurso_resposta where questao_id=1") == 't')
confere('outra pessoa não vê a resposta', sql("select count(*) from concurso_resposta", papel='authenticated', user=B) == '0')
r = sql(f"insert into concurso_resposta (user_id, questao_id, resposta) values ('{A}', 1, 'E')", papel='authenticated', user=B, ok=False)
confere('ninguém grava resposta em nome de outro', r.returncode != 0)
r = sql("insert into concurso_questao (prova_id, numero, tipo, enunciado) values (1, 99, 'certo_errado', 'x')", papel='authenticated', user=B, ok=False)
confere('quem não é curador não grava questão', r.returncode != 0)
sql(f"insert into concurso_curador values ('{C}')")
r = sql("insert into concurso_questao (prova_id, numero, tipo, enunciado) values (1, 99, 'certo_errado', 'x')", papel='authenticated', user=C, ok=False)
confere('curador grava questão', r.returncode == 0, r.stderr.strip()[:120])
r = sql("select concurso_recalcular_estatisticas()", papel='authenticated', user=C, ok=False)
confere('ninguém dispara a conta pelo app', r.returncode != 0)
for k in range(3):
    sql("insert into concurso_resposta (questao_id, resposta) values (2, 'E')", papel='authenticated', user=str(uuid.uuid4()))
sql('select concurso_recalcular_estatisticas()')
confere('com menos de 5 respostas a estatística da questão fica escondida', sql("select count(*) from concurso_est_questao_publica where questao_id=2", papel='authenticated', user=B) == '0')
for k in range(3):
    sql("insert into concurso_resposta (questao_id, resposta) values (2, 'C')", papel='authenticated', user=str(uuid.uuid4()))
sql(f"insert into concurso_resposta (questao_id, resposta) values (2, 'C')", papel='authenticated', user=A)
sql(f"insert into concurso_resposta (questao_id, resposta) values (2, 'E')", papel='authenticated', user=A)
sql('select concurso_recalcular_estatisticas()')
lin = sql("select n_respostas||' '||n_acertos||' '||dist::text from concurso_est_questao_publica where questao_id=2", papel='authenticated', user=B)
confere('com 5 ou mais aparece, contando só a primeira resposta de cada um', lin.startswith('7 4 '), lin)
confere('ninguém lê a estatística escondida direto na tabela', sql("select count(*) from concurso_est_questao where n_respostas < 5", papel='authenticated', user=B) == '0')
sql(f"insert into concurso_comentario (questao_id, autor_nome, texto) values (1, 'Teste', 'comentário')", papel='authenticated', user=A)
r = sql("update concurso_comentario set texto = 'mudado'", papel='authenticated', user=B, ok=False)
confere('ninguém edita comentário alheio', sql("select texto from concurso_comentario") == 'comentário')

print('\n' + ('TUDO CERTO' if not falhas else f'{len(falhas)} FALHA(S): ' + '; '.join(falhas)))
sys.exit(1 if falhas else 0)
