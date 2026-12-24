// Testa o modo banco (Supabase) com um cliente falso montado com os dados do laboratório.
// Uso: NODE_PATH=<pasta com jsdom> node testes/teste_banco_jsdom.cjs
const fs = require('fs'), path = require('path');
const { JSDOM } = require('jsdom');
const raiz = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8').replace(/<link[^>]+fonts[^>]+>/g, '');
const lab = JSON.parse(fs.readFileSync(path.join(raiz, 'lab/dados-lab.json'), 'utf8'));
let falhas = 0;
const ok = (nome, cond, info = '') => { console.log((cond ? 'ok    ' : 'FALHA ') + nome + (info ? '  [' + info + ']' : '')); if (!cond) falhas++; };
function tabelas(vazia) {
  const T = { concurso_trilha: lab.trilhas, concurso_banca: lab.bancas, concurso_orgao: lab.orgaos,
    concurso_prova: lab.provas.map((p) => ({ ...p, situacao: vazia ? 'listada' : p.situacao })),
    concurso_disciplina: lab.disciplinas.map((d) => ({ ...d, ativa: true })), concurso_assunto: lab.assuntos.map((a) => ({ ...a, ativo: true })),
    concurso_questao: lab.questoes.map(({ gabarito, assunto_id, ...q }) => ({ ...q, gabarito_definitivo: gabarito, comentario_conferido: !!q.comentario })),
    concurso_questao_assunto: lab.questoes.filter((q) => q.assunto_id).map((q) => ({ questao_id: q.id, assunto_id: q.assunto_id, principal: true })),
    concurso_est_rodada: [lab.rodada], concurso_est_questao_publica: lab.est.questao_publica,
    concurso_resposta: [], concurso_comentario: [{ questao_id: lab.questoes[0].id, user_id: 'outra', autor_nome: 'Colega', texto: 'Comentário de colega', criado_em: '2026-12-20T10:00:00Z' }], concurso_caderno: [], concurso_caderno_questao: [] };
  for (const k of ['resumo', 'assunto', 'posicao', 'posicao_assunto', 'ordem', 'forma', 'ano']) T['concurso_est_' + k] = lab.est[k];
  return T;
}
function abrir(vazia, depois) {
  const T = tabelas(vazia), gravados = [];
  const fake = { auth: { getSession: async () => ({ data: { session: { user: { id: 'eu', user_metadata: { full_name: 'Teste' } } } } }), signOut: async () => ({}), signInWithOAuth: async () => ({}) },
    from(tab) { return {
      select() { return { range: async (a, b) => ({ data: (T[tab] || []).slice(a, b + 1), error: null }) }; },
      insert(linha) { const row = { id: gravados.length + 1, ...linha }; gravados.push([tab, linha]); (T[tab] ||= []).push(row); return { select: () => ({ single: async () => ({ data: row, error: null }) }) }; } }; } };
  const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://lab.local/', beforeParse(w) {
    w.supabase = { createClient: () => fake };
    w.fetch = () => Promise.resolve({ ok: true, json: () => Promise.resolve(JSON.parse(JSON.stringify(lab))) });
    w.matchMedia = () => ({ matches: false, addEventListener() {} });
  } });
  setTimeout(() => depois(dom.window, gravados), 400);
}
abrir(false, (w, gravados) => {
  const d = w.document, CI = w.ConcursoInicial;
  ok('com login, abre no modo banco', CI.MODO === 'banco' && d.querySelector('h1').textContent === 'Estatística das provas');
  ok('sem faixa de laboratório no modo banco', !d.querySelector('.faixa-lab'));
  ok('nome da pessoa e botão Sair no alto', d.querySelector('.topo').textContent.includes('Teste') && !!d.querySelector('[data-acao="sair"]'));
  ok('estatística vem das tabelas do banco', d.querySelectorAll('table.t')[0].querySelectorAll('tbody tr').length === 10);
  d.querySelector('[data-acao="ir"][data-v="questoes"]').click();
  const alt = d.querySelector('[data-acao="qa"]'); alt.click(); d.querySelector('[data-acao="responder"]').click();
  setTimeout(() => {
    const r = gravados.find((g) => g[0] === 'concurso_resposta');
    ok('resposta gravada no banco', r && r[1].resposta === alt.dataset.v && typeof r[1].questao_id === 'number', JSON.stringify(r && r[1]));
    d.querySelector('[data-acao="qt"][data-v="1"]').click();
    ok('comentário de colega aparece com o nome', d.body.textContent.includes('Colega') && d.body.textContent.includes('Comentário de colega'));
    d.querySelector('#coment').value = 'Meu comentário'; d.querySelector('[data-acao="comentar"]').click();
    d.querySelector('[data-acao="caderno"]').click();
    setTimeout(() => {
      const c = gravados.find((g) => g[0] === 'concurso_comentario');
      ok('comentário gravado com o nome da pessoa', c && c[1].autor_nome === 'Teste' && c[1].texto === 'Meu comentário');
      const ord = gravados.map((g) => g[0]);
      ok('caderno criado e questão guardada nele', ord.includes('concurso_caderno') && ord.indexOf('concurso_caderno') < ord.indexOf('concurso_caderno_questao'));
      ok('nada do modo banco vai para o armazenamento do navegador', !(w.localStorage.getItem('concurso-inicial-lab-v1') || '').includes('Meu comentário'));
      abrir(true, (w2) => {
        ok('base sem prova conferida mostra o laboratório com aviso', w2.ConcursoInicial.MODO === 'lab' && w2.document.querySelector('.faixa-lab').textContent.includes('ainda não tem prova conferida'));
        console.log('\n' + (falhas ? falhas + ' FALHA(S)' : 'TUDO CERTO')); process.exit(falhas ? 1 : 0);
      });
    }, 200);
  }, 200);
});
