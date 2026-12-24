#!/usr/bin/env python3
"""Converte um arquivo concurso-inicial.prova.v1 em SQL para o banco de laboratório.
Uso: python3 -I importar_prova.py prova.json --trilha delegado --orgao-uf CE --esfera estadual > prova.sql
Regras: a prova entra como 'extraida'; vira 'conferida' só quando todas as questões têm conferência.
Disciplina do edital que não casa com a árvore fica sem disciplina e abre pendência."""
import json, sys, argparse

def q(v):
    if v is None: return 'null'
    if isinstance(v, bool): return 'true' if v else 'false'
    if isinstance(v, (int, float)): return str(v)
    return "'" + str(v).replace("'", "''") + "'"

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('arquivo'); ap.add_argument('--trilha', required=True)
    ap.add_argument('--orgao-uf', default=None); ap.add_argument('--esfera', default='estadual')
    a = ap.parse_args()
    d = json.load(open(a.arquivo, encoding='utf-8'))
    if d.get('formato') != 'concurso-inicial.prova.v1': sys.exit('formato desconhecido')
    p, qs = d['prova'], d['questoes']
    erros = []
    for x in qs:
        if x['tipo'] not in ('multipla_escolha', 'certo_errado', 'discursiva'): erros.append(f"questão {x['numero']}: tipo {x['tipo']}")
        if x.get('situacao') == 'anulada' and x.get('gabarito_definitivo') is not None: erros.append(f"questão {x['numero']}: anulada com gabarito")
        if x['tipo'] == 'certo_errado' and x.get('gabarito_definitivo') not in (None, 'C', 'E'): erros.append(f"questão {x['numero']}: gabarito fora de C ou E")
        if x.get('origem', 'oficial') != 'oficial': erros.append(f"questão {x['numero']}: origem {x.get('origem')} não entra nesta etapa")
    nums = [x['numero'] for x in qs]
    if len(nums) != len(set(nums)): erros.append('números de questão repetidos')
    if erros: sys.exit('Arquivo recusado:\n- ' + '\n- '.join(erros))
    tipos = {x['tipo'] for x in qs if x['tipo'] != 'discursiva'}
    formato = tipos.pop() if len(tipos) == 1 else 'misto'
    conferida = all((x.get('conferencia') or {}).get('resultado') == 'ok' for x in qs)
    out = ['begin;',
        f"insert into concurso_banca (sigla, nome) values ({q(p['banca'])}, {q(p['banca'])}) on conflict (sigla) do nothing;",
        f"insert into concurso_orgao (sigla, nome, uf, esfera) values ({q(p['orgao'])}, {q(p['orgao'])}, {q(a.orgao_uf)}, {q(a.esfera)}) on conflict (sigla) do nothing;",
        f"""insert into concurso_prova (trilha_id, orgao_id, banca_id, ano, cargo, data_aplicacao, formato, n_questoes, oficial, observacao,
  fonte_prova_url, fonte_gabarito_url, arquivo_sha256, situacao)
select t.id, o.id, b.id, {q(p['ano'])}, {q(p['cargo'])}, {q(p.get('data_aplicacao'))}, {q(formato)}, {len(qs)}, {q(p.get('oficial', True))}, {q(p.get('observacao'))},
  {q(p.get('fonte_prova_url'))}, {q(p.get('fonte_gabarito_url'))}, {q(p.get('arquivo_sha256'))}, {q('conferida' if conferida else 'extraida')}
from concurso_trilha t, concurso_orgao o, concurso_banca b
where t.slug = {q(a.trilha)} and o.sigla = {q(p['orgao'])} and b.sigla = {q(p['banca'])};"""]
    textos = {t['id']: t['texto'] for t in d.get('textos_base', [])}
    for x in qs:
        out.append(f"""insert into concurso_questao (prova_id, numero, tipo, disciplina_edital, disciplina_id, texto_base, enunciado, alternativas,
  gabarito_preliminar, gabarito_definitivo, situacao, conferida)
select pr.id, {x['numero']}, {q(x['tipo'])}, {q(x.get('disciplina_edital'))},
  (select di.id from concurso_disciplina di where di.trilha_id = pr.trilha_id and lower(di.nome) = lower({q(x.get('disciplina_edital'))})),
  {q(textos.get(x.get('texto_base_id')))}, {q(x['enunciado'])}, {q(json.dumps(x.get('alternativas', []), ensure_ascii=False))}::jsonb,
  {q(x.get('gabarito_preliminar'))}, {q(x.get('gabarito_definitivo'))}, {q(x.get('situacao', 'valida'))}, {q((x.get('conferencia') or {}).get('resultado') == 'ok')}
from concurso_prova pr join concurso_orgao o on o.id = pr.orgao_id
where o.sigla = {q(p['orgao'])} and pr.ano = {q(p['ano'])} and pr.cargo = {q(p['cargo'])};""")
    out.append(f"""insert into concurso_assunto_pendente (questao_id, sugestao)
select qu.id, 'Disciplina do edital sem par na árvore: ' || qu.disciplina_edital
from concurso_questao qu join concurso_prova pr on pr.id = qu.prova_id join concurso_orgao o on o.id = pr.orgao_id
where o.sigla = {q(p['orgao'])} and pr.ano = {q(p['ano'])} and pr.cargo = {q(p['cargo'])} and qu.disciplina_id is null and qu.disciplina_edital is not null;""")
    out.append('commit;')
    print('\n'.join(out))

main()
