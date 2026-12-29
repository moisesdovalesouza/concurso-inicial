#!/usr/bin/env python3
"""Converte um arquivo concurso-inicial.prova.v1 em SQL para a base geral (migração 0008).
Uso: python3 -I importar_prova_v2.py prova.json --carreira estatais-geral --area administrativa --nivel superior
       --orgao-uf SP --esfera estatal [--segmento saneamento] [--classificacao classes.json] > prova.sql
- A prova entra como 'importada'. Vira 'conferida' quando toda questão válida ou alterada tem gabarito definitivo
  e o número de questões bate com n_questoes do arquivo (quando informado).
- Texto base de terceiro chega só com a referência (o AGTY já omite o texto); o importador não muda isso.
- classes.json (opcional): {"<numero>": {"assunto_geral": "Disciplina > Assunto", "confianca": 0.0 a 1.0}}.
  Confiança abaixo de 0,7, ou assunto que não existe na árvore geral, vira pendência de assunto.
- Disciplina do edital é ligada à disciplina da árvore geral pelo nome (com os mesmos sinônimos da 0008)."""
import json, sys, argparse

SINON = {'direito de empresa': 'Direito Empresarial', 'direito financeiro': 'Direito Financeiro e Tributário',
         'direito tributário': 'Direito Financeiro e Tributário'}
AREAS = {'juridica', 'administrativa', 'contabil', 'engenharia', 'ti', 'operacional', 'saude', 'outra'}

def q(v):
    if v is None: return 'null'
    if isinstance(v, bool): return 'true' if v else 'false'
    if isinstance(v, (int, float)): return str(v)
    return "'" + str(v).replace("'", "''") + "'"

def validar(d):
    if d.get('formato') != 'concurso-inicial.prova.v1': return ['formato desconhecido']
    erros, qs = [], d['questoes']
    for x in qs:
        n = x.get('numero')
        if x.get('tipo') not in ('multipla_escolha', 'certo_errado', 'discursiva'): erros.append(f'questão {n}: tipo {x.get("tipo")}')
        if x.get('situacao', 'valida') not in ('valida', 'anulada', 'alterada'): erros.append(f'questão {n}: situação {x.get("situacao")}')
        if x.get('situacao') == 'anulada' and x.get('gabarito_definitivo') is not None: erros.append(f'questão {n}: anulada com gabarito')
        if x.get('tipo') == 'certo_errado' and x.get('gabarito_definitivo') not in (None, 'C', 'E'): erros.append(f'questão {n}: gabarito fora de C ou E')
        if x.get('tipo') == 'multipla_escolha':
            letras = [a.get('letra') for a in x.get('alternativas') or []]
            if len(letras) < 2: erros.append(f'questão {n}: menos de 2 alternativas')
            if x.get('gabarito_definitivo') and x['gabarito_definitivo'] not in letras: erros.append(f'questão {n}: gabarito fora das alternativas')
        if x.get('origem', 'oficial') != 'oficial': erros.append(f'questão {n}: origem {x.get("origem")} não entra')
        if not (x.get('enunciado') or '').strip(): erros.append(f'questão {n}: enunciado vazio')
    nums = [x.get('numero') for x in qs]
    if len(nums) != len(set(nums)): erros.append('números de questão repetidos')
    return erros

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('arquivo'); ap.add_argument('--carreira', required=True); ap.add_argument('--area', required=True, choices=sorted(AREAS))
    ap.add_argument('--nivel', default='superior', choices=['superior', 'medio', 'fundamental'])
    ap.add_argument('--orgao-uf', default=None); ap.add_argument('--esfera', default='estadual', choices=['federal', 'estadual', 'municipal', 'estatal'])
    ap.add_argument('--segmento', action='append', default=[]); ap.add_argument('--classificacao', default=None)
    a = ap.parse_args()
    d = json.load(open(a.arquivo, encoding='utf-8'))
    erros = validar(d)
    if erros: sys.exit('Arquivo recusado:\n- ' + '\n- '.join(erros))
    cls = json.load(open(a.classificacao, encoding='utf-8')) if a.classificacao else {}
    p, qs = d['prova'], d['questoes']
    textos = {t['id']: t.get('texto') or t.get('referencia') for t in d.get('textos_base') or []}
    tipos = {x['tipo'] for x in qs if x['tipo'] != 'discursiva'}
    formato = tipos.pop() if len(tipos) == 1 else 'misto'
    completa = all(x.get('gabarito_definitivo') for x in qs if x.get('situacao', 'valida') != 'anulada' and x['tipo'] != 'discursiva')
    conta_ok = p.get('n_questoes') in (None, len(qs))
    situacao = 'conferida' if completa and conta_ok else 'importada'
    seg = '{' + ','.join(a.segmento) + '}'
    o = ['begin;',
        f"insert into concurso_banca (sigla, nome) values ({q(p['banca'])}, {q(p['banca'])}) on conflict (sigla) do nothing;",
        f"insert into concurso_orgao (sigla, nome, uf, esfera, segmento) values ({q(p['orgao'])}, {q(p.get('orgao_nome') or p['orgao'])}, {q(a.orgao_uf)}, {q(a.esfera)}, {q(seg)}) on conflict (sigla) do update set segmento = (select array(select distinct unnest(concurso_orgao.segmento || excluded.segmento)));",
        f"""insert into concurso_prova (orgao_id, banca_id, ano, cargo, data_aplicacao, formato, n_questoes, oficial, observacao,
  fonte_prova_url, fonte_gabarito_url, arquivo_sha256, situacao, carreira_id, area_cargo, nivel)
select o.id, b.id, {q(p['ano'])}, {q(p['cargo'])}, {q(p.get('data_aplicacao'))}, {q(formato)}, {len(qs)}, {q(p.get('oficial', True))}, {q(p.get('observacao'))},
  {q(p.get('fonte_prova_url'))}, {q(p.get('fonte_gabarito_url'))}, {q(p.get('arquivo_sha256'))}, {q(situacao)}, c.id, {q(a.area)}, {q(a.nivel)}
from concurso_orgao o, concurso_banca b, concurso_carreira c
where o.sigla = {q(p['orgao'])} and b.sigla = {q(p['banca'])} and c.slug = {q(a.carreira)}
on conflict (orgao_id, ano, cargo) do nothing;"""]
    prova = f"(select pr.id from concurso_prova pr join concurso_orgao o on o.id = pr.orgao_id where o.sigla = {q(p['orgao'])} and pr.ano = {q(p['ano'])} and pr.cargo = {q(p['cargo'])})"
    for x in qs:
        de = (x.get('disciplina_edital') or '').strip()
        dg = SINON.get(de.lower(), de)
        tb = textos.get(x.get('texto_base_id')) if x.get('texto_base_id') else x.get('texto_base')
        o.append(f"""insert into concurso_questao (prova_id, numero, tipo, disciplina_edital, disciplina_id, texto_base, enunciado, alternativas,
  gabarito_preliminar, gabarito_definitivo, situacao, conferida)
select {prova}, {q(x['numero'])}, {q(x['tipo'])}, {q(de or None)},
  (select di.id from concurso_disciplina di where di.trilha_id is null and lower(di.nome) = lower({q(dg)})),
  {q(tb)}, {q(x['enunciado'])}, {q(json.dumps(x.get('alternativas') or [], ensure_ascii=False))}::jsonb,
  {q(x.get('gabarito_preliminar'))}, {q(x.get('gabarito_definitivo'))}, {q(x.get('situacao', 'valida'))}, {q(situacao == 'conferida')}
on conflict (prova_id, numero) do nothing;""")
        c = cls.get(str(x['numero']))
        qid = f"(select id from concurso_questao where prova_id = {prova} and numero = {q(x['numero'])})"
        if c and '>' in c.get('assunto_geral', ''):
            disc, ass = [s.strip() for s in c['assunto_geral'].split('>', 1)]
            conf = float(c.get('confianca', 0))
            alvo = f"(select a.id from concurso_assunto a join concurso_disciplina di on di.id = a.disciplina_id where di.trilha_id is null and lower(di.nome) = lower({q(SINON.get(disc.lower(), disc))}) and lower(a.nome) = lower({q(ass)}) and a.ativo)"
            if conf >= 0.7:
                o.append(f"insert into concurso_questao_assunto (questao_id, assunto_id, confianca, origem) select {qid}, {alvo}, {conf:.2f}, 'auto' where {alvo} is not null on conflict do nothing;")
            sug = q(c['assunto_geral'] + f' (confiança {conf:.2f})')
            o.append(f"insert into concurso_assunto_pendente (questao_id, sugestao) select {qid}, {sug} where ({('true' if conf < 0.7 else 'false')} or {alvo} is null) and not exists (select 1 from concurso_assunto_pendente ap where ap.questao_id = {qid} and ap.sugestao = {sug});")
        else:
            sug = q('sem classificação: ' + (de or 'disciplina não informada'))
            o.append(f"insert into concurso_assunto_pendente (questao_id, sugestao) select {qid}, {sug} where not exists (select 1 from concurso_assunto_pendente ap where ap.questao_id = {qid} and ap.sugestao = {sug});")
    o.append('commit;')
    print('\n'.join(o))
    print(f'-- {len(qs)} questões, situação {situacao}', file=sys.stderr)

if __name__ == '__main__': main()
