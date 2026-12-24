#!/usr/bin/env python3
"""Gera supabase/0005_concurso_arvores.sql com as trilhas e as árvores de assuntos (conteúdo real, rascunho v0).
A árvore é parâmetro, não lista fechada: rodar de novo só acrescenta o que faltar (on conflict do nothing)."""
import json, pathlib
RAIZ = pathlib.Path(__file__).resolve().parent.parent
q = lambda v: "'" + str(v).replace("'", "''") + "'"
TRILHAS = [('delegado', 'Delegado', 'Delegado de Polícia', 'lab/taxonomia-delegado.json'),
           ('cagece-advogado', 'Advogado Cagece', 'Advogado', 'lab/taxonomia-cagece-advogado.json')]
out = ['-- Concurso Inicial: trilhas e árvores de assuntos (rascunho v0, gerado por ferramentas/semear_arvores.py).', '']
for slug, nome, cargo, arq in TRILHAS:
    tax = json.loads((RAIZ / arq).read_text())
    out.append(f"insert into concurso_trilha (slug, nome, cargo) values ({q(slug)}, {q(nome)}, {q(cargo)}) on conflict (slug) do nothing;")
    for di, d in enumerate(tax['disciplinas']):
        out.append(f"insert into concurso_disciplina (trilha_id, nome, ordem) select id, {q(d['disciplina'])}, {di} from concurso_trilha where slug = {q(slug)} on conflict (trilha_id, nome) do nothing;")
        vals = ', '.join(f"({q(a['nome'])}, {ai})" for ai, a in enumerate(d['assuntos']))
        out.append(f"insert into concurso_assunto (disciplina_id, nome, ordem) select di.id, v.nome, v.ordem from (values {vals}) v(nome, ordem) "
                   f"join concurso_disciplina di on di.nome = {q(d['disciplina'])} join concurso_trilha t on t.id = di.trilha_id and t.slug = {q(slug)} on conflict (disciplina_id, nome) do nothing;")
    out.append('')
(RAIZ / 'supabase/0005_concurso_arvores.sql').write_text('\n'.join(out) + '\n')
print('ok', len(out))
