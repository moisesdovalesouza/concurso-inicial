// Testa o modo banco (Supabase) com um cliente falso montado com os dados do laboratório.
// Uso: NODE_PATH=<pasta com jsdom> node testes/teste_banco_jsdom.cjs
const fs = require('fs'), path = require('path');
const { JSDOM } = require('jsdom');
const raiz = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8').replace(/<link[^>]+fonts[^>]+>/g, '');
const lab = JSON.parse(fs.readFileSync(path.join(raiz, 'lab/dados-lab.json'), 'utf8'));
let falhas = 0; let META = { full_name: 'Teste' }; const atualizacoes = [];
const ok = (nome, cond, info = '') => { console.log((cond ? 'ok    ' : 'FALHA ') + nome + (info ? '  [' + info + ']' : '')); if (!cond) falhas++; };
function tabelas(vazia) {
  const T = { concurso_trilha: lab.trilhas, concurso_banca: lab.bancas, concurso_orgao: lab.orgaos,
    concurso_prova: lab.provas.map((p) => ({ ...p, situacao: vazia ? 'listada' : p.situacao })),
    concurso_disciplina: lab.disciplinas.map((d) => ({ ...d, ativa: true })), concurso_assunto: lab.assuntos.map((a) => ({ ...a, ativo: true })),
    concurso_questao: lab.questoes.map(({ gabarito, assunto_id, ...q }) => ({ ...q, texto_base: 'Texto base de teste ' + q.id, gabarito_definitivo: gabarito, comentario_conferido: !!q.comentario })),
    concurso_questao_assunto: lab.questoes.filter((q) => q.assunto_id).map((q) => ({ questao_id: q.id, assunto_id: q.assunto_id, principal: true })),
    concurso_est_rodada: [lab.rodada], concurso_est_questao_publica: lab.est.questao_publica,
    concurso_resposta: [], concurso_comentario: [{ questao_id: lab.questoes[0].id, user_id: 'outra', autor_nome: 'Colega', texto: 'Comentário de colega', criado_em: '2026-12-20T10:00:00Z' }], concurso_caderno: [], concurso_caderno_questao: [] };
  for (const k of ['resumo', 'assunto', 'posicao', 'posicao_assunto', 'ordem', 'forma', 'ano']) T['concurso_est_' + k] = lab.est[k];
  return T;
}
function abrir(vazia, depois) {
  const T = tabelas(vazia), gravados = [];
  let seq = 1000;
  const consulta = (tab) => { const filtros = []; let op = 'select', valor = null, quer = false;
    const casa = (r) => filtros.every(([k, f, v]) => f === 'eq' ? String(r[k]) === String(v) : f === 'in' ? v.map(String).includes(String(r[k])) : f === 'gte' ? r[k] >= v : r[k] <= v);
    const roda = () => { T[tab] ||= []; let data = null;
      if (op === 'select') data = T[tab].filter(casa);
      else if (op === 'insert') { const linhas = (Array.isArray(valor) ? valor : [valor]).map((l) => ({ id: ++seq, user_id: 'eu', ...l })); linhas.forEach((l) => { gravados.push([tab, l]); T[tab].push(l); }); data = Array.isArray(valor) ? linhas : linhas[0]; }
      else if (op === 'update') { data = T[tab].filter(casa); data.forEach((r) => Object.assign(r, valor)); gravados.push([tab + ':update', valor, filtros.slice()]); }
      else if (op === 'delete') { data = T[tab].filter(casa); T[tab] = T[tab].filter((r) => !casa(r)); gravados.push([tab + ':delete', filtros.slice()]); }
      return { data, error: null }; };
    const q = { select() { if (op !== 'select') quer = true; return q; }, insert(v) { op = 'insert'; valor = v; return q; }, update(v) { op = 'update'; valor = v; return q; }, delete() { op = 'delete'; return q; },
      eq(k, v) { filtros.push([k, 'eq', v]); return q; }, in(k, v) { filtros.push([k, 'in', v]); return q; }, gte(k, v) { filtros.push([k, 'gte', v]); return q; }, lte(k, v) { filtros.push([k, 'lte', v]); return q; },
      range: async (a, b) => { const r = roda(); return { data: r.data.slice(a, b + 1), error: null }; },
      single: async () => roda(), then(res, rej) { return Promise.resolve(roda()).then(res, rej); } };
    return q; };
  const fake = { auth: { getSession: async () => ({ data: { session: { user: { id: 'eu', user_metadata: META } } } }), signOut: async () => ({}), updateUser: async (o) => { atualizacoes.push(o); return { data: {}, error: null }; }, signInWithOAuth: async () => ({}) },
    from: (tab) => consulta(tab) };
  const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://lab.local/', beforeParse(w) {
    w.supabase = { createClient: () => fake };
    w.fetch = () => Promise.resolve({ ok: true, json: () => Promise.resolve(JSON.parse(JSON.stringify(lab))) });
    w.matchMedia = () => ({ matches: false, addEventListener() {} });
  } });
  setTimeout(() => depois(dom.window, gravados), 400);
}

const z = (ms) => new Promise((r) => setTimeout(r, ms));
abrir(false, async (w) => {
  const d = w.document, CI = w.ConcursoInicial, txt = () => d.querySelector('#app').textContent;
  ok('primeiro acesso abre a apresentação no passo 1', !!d.querySelector('.apr') && txt().includes('Bem-vindo ao Concurso Inicial') && txt().includes('Passo 1 de 4'));
  ok('sem o menu do app durante a apresentação', !d.querySelector('.casca'));
  ok('Voltar desligado no passo 1', d.querySelector('[data-acao="ap-voltar"]').disabled);
  const tr = [...d.querySelectorAll('[data-acao="ap-trilha"]')]; ok('mostra uma opção por trilha', tr.length === CI.D.trilhas.length && tr.length >= 2);
  const outra = tr.find((b) => b.getAttribute('aria-pressed') === 'false'); outra.click(); await z(10);
  ok('escolher a trilha muda a trilha das telas', CI.E.et === +outra.dataset.v && CI.E.qf.trilha === +outra.dataset.v);
  d.querySelector('[data-acao="ap-avancar"]').click(); await z(10);
  ok('passo 2 lista as ferramentas, no ar e em construção', txt().includes('As ferramentas') && txt().includes('No ar') && txt().includes('Em construção'));
  d.querySelector('[data-acao="ap-avancar"]').click(); await z(10);
  ok('passo 3 diz que a Agenda é opcional', txt().includes('O Pacote Inicial') && txt().includes('Opcional') && d.querySelector('[data-acao="ap-agenda"]').getAttribute('aria-checked') === 'false');
  d.querySelector('[data-acao="ap-agenda"]').click(); await z(10);
  ok('a chave da Agenda liga', d.querySelector('[data-acao="ap-agenda"]').getAttribute('aria-checked') === 'true' && txt().includes('Ligado.'));
  d.querySelector('[data-acao="ap-agenda"]').click(); await z(10);
  d.querySelector('[data-acao="ap-voltar"]').click(); await z(10); ok('Voltar volta um passo', txt().includes('Passo 2 de 4'));
  d.querySelector('[data-acao="ap-avancar"]').click(); d.querySelector('[data-acao="ap-avancar"]').click(); await z(10);
  ok('passo 4 tem o tutorial em três passos', txt().includes('Passo 4 de 4') && d.querySelectorAll('[data-acao="ap-tut"]').length === 3);
  d.querySelectorAll('[data-acao="ap-tut"]')[2].click(); await z(10); ok('tocar num passo do tutorial mostra onde fica', txt().includes('A tabela de prioridade'));
  d.querySelector('[data-acao="ap-avancar"]').click(); await z(20);
  ok('ao concluir, abre Questões e provas', !d.querySelector('.apr') && CI.E.tela === 'questoes' && !!d.querySelector('.casca'));
  ok('a conta guarda que a apresentação foi vista e a trilha', atualizacoes.length === 1 && atualizacoes[0].data.concurso_apresentado === true && atualizacoes[0].data.concurso_trilha === +outra.dataset.v, JSON.stringify(atualizacoes));
  d.querySelector('[data-acao="ir"][data-v="ajuda"]').click(); await z(10);
  ok('Ajuda no menu reabre a apresentação', txt().includes('Passo 1 de 4'));
  d.querySelector('[data-acao="ap-pular"]').click(); await z(10);
  ok('Pular fecha e volta ao app', !d.querySelector('.apr') && !!d.querySelector('.casca'));
  ok('sem separadores proibidos', !/[·|]/.test(txt()));
  META = { full_name: 'Teste', concurso_apresentado: true, concurso_trilha: +outra.dataset.v };
  abrir(false, async (w2) => {
    ok('quem já viu entra direto no app, na trilha guardada', !w2.document.querySelector('.apr') && w2.ConcursoInicial.E.et === +outra.dataset.v);
    console.log('\n' + (falhas ? falhas + ' FALHA(S)' : 'TUDO CERTO')); process.exit(falhas ? 1 : 0);
  });
});
