# Concurso Inicial

Plataforma de estudos do Pacote Inicial, ao lado do Termo Inicial e da Agenda Inicial: estatística das provas, resolução de questões, planejamento em ciclos, cards com revisão espaçada e caderno de erros.

Situação: **laboratório**. Nada daqui está publicado nem aplicado no Supabase.

## O que já existe

- `index.html`: o app, um arquivo só, com as telas **Estatística das provas** e **Questões e provas** no desenho aprovado. No modo laboratório ele lê `lab/dados-lab.json`, com dados fictícios. As respostas, os comentários e os cadernos ficam no navegador.
- `supabase/0001_concurso_base.sql`: tabelas `concurso_` (trilhas, bancas, órgãos, provas, árvore de assuntos, questões, classificação, respostas, comentários, cadernos) com segurança por linha.
- `supabase/0002_concurso_estatistica.sql`: a conta noturna `concurso_recalcular_estatisticas()`, que refaz a estatística das provas e avisa o Planejamento quando o ranking muda.
- `ferramentas/importar_prova.py`: converte uma prova no formato `concurso-inicial.prova.v1` em SQL.
- `ferramentas/semear_lab.py`: monta o banco de teste com dados fictícios, roda a conta noturna e gera `lab/dados-lab.json`.
- `testes/testar_banco.py` e `testes/teste_telas_jsdom.cjs`: testes do banco e das telas.

## Como testar

1. Postgres 16 de teste em `/tmp/pglab`, porta 55432.
2. `python3 -I testes/testar_banco.py`
3. `python3 -I ferramentas/semear_lab.py`
4. `NODE_PATH=<pasta com jsdom> node testes/teste_telas_jsdom.cjs`
5. Para abrir o app: `python3 -m http.server` na pasta e visitar `http://localhost:8000`.

## Regras

As regras de desenho e de trabalho estão em `docs/DIRETRIZES.md`. O documento de requisitos fica no Google Drive do Moisés.
