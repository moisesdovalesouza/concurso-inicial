// Revisão 0.5.2: menu só com o que funciona, filtros sem disciplina repetida, cadernos que abrem,
// texto do acerto no modo banco e a marca de apresentação de reserva no navegador.
// Uso: NODE_PATH=<pasta com jsdom> node testes/teste_revisao_jsdom.cjs
const fs = require('fs'), path = require('path');
const { JSDOM } = require('jsdom');
const raiz = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8').replace(/<link[^>]+fonts[^>]+>/g, '');
const lab = JSON.parse(fs.readFileSync(path.join(raiz, 'lab/dados-lab.json'), 'utf8'));
let falhas = 0;
const ok = (nome, cond, info = '') => { console.log((cond ? 'ok    ' : 'FALHA ') + nome + (info ? '  [' + info + ']' : '')); if (!cond) falhas++; };
function tabelas() {
  // Uma prova da segunda trilha com "Direito Civil" (nome repetido) e a árvore geral da base (trilha nula), como na produção depois da 0008.
  const prova2 = { ...lab.provas[0], id: 900, trilha_id: 2, banca_id: lab.bancas[1].id, orgao_id: lab.orgaos[1].id, ano: 2013, situacao: 'conferida' };
  const disc = [...lab.disciplinas.map((d) => ({ ...d, ativa: true })), { id: 800, trilha_id: 2, nome: 'Direito Civil', ordem: 1, ativa: true },
    { id: 801, trilha_id: null, nome: 'Direito Civil', ordem: 1, ativa: true }, { id: 802, trilha_id: null, nome: 'Direito Penal', ordem: 2, ativa: true }];
  const ass = [...lab.assuntos.map((a) => ({ ...a, ativo: true })), { id: 850, disciplina_id: 800, nome: 'Parte geral', ordem: 1, ativo: true }, { id: 851, disciplina_id: 801, nome: 'Assunto da base geral', ordem: 1, ativo: true }];
  const qs = lab.questoes.map(({ gabarito, assunto_id, ...q }) => ({ ...q, gabarito_definitivo: gabarito, comentario_conferido: !!q.comentario }));
  qs.push({ ...qs[0], id: 90001, prova_id: 900, numero: 1, disciplina_id: 800, texto_base: null });
  const T = { concurso_trilha: lab.trilhas, concurso_banca: lab.bancas, concurso_orgao: lab.orgaos, concurso_prova: [...lab.provas, prova2],
    concurso_disciplina: disc, concurso_assunto: ass, concurso_questao: qs,
    concurso_questao_assunto: [...lab.questoes.filter((q) => q.assunto_id).map((q) => ({ questao_id: q.id, assunto_id: q.assunto_id, principal: true })), { questao_id: 90001, assunto_id: 850, principal: true }],
    concurso_est_rodada: [lab.rodada], concurso_est_questao_publica: lab.est.questao_publica, concurso_resposta: [], concurso_comentario: [], concurso_caderno: [], concurso_caderno_questao: [], concurso_plano: [], concurso_plano_bloco: [] };
  for (const k of ['resumo', 'assunto', 'posicao', 'posicao_assunto', 'ordem', 'forma', 'ano']) T['concurso_est_' + k] = lab.est[k];
  return T;
}
function abrir(meta, guardado, depois) {
  const T = tabelas(), gravados = []; let seq = 1000;
  const consulta = (tab) => { const filtros = []; let op = 'select', valor = null;
    const casa = (r) => filtros.every(([k, f, v]) => f === 'eq' ? String(r[k]) === String(v) : f === 'in' ? v.map(String).includes(String(r[k])) : f === 'gte' ? r[k] >= v : r[k] <= v);
    const roda = () => { T[tab] ||= []; let data = null;
      if (op === 'select') data = T[tab].filter(casa);
      else if (op === 'insert') { const linhas = (Array.isArray(valor) ? valor : [valor]).map((l) => ({ id: ++seq, user_id: 'eu', ...l })); linhas.forEach((l) => { gravados.push([tab, l]); T[tab].push(l); }); data = Array.isArray(valor) ? linhas : linhas[0]; }
      return { data, error: null }; };
    const q = { select() { return q; }, insert(v) { op = 'insert'; valor = v; return q; }, eq(k, v) { filtros.push([k, 'eq', v]); return q; }, in(k, v) { filtros.push([k, 'in', v]); return q; }, gte(k, v) { filtros.push([k, 'gte', v]); return q; }, lte(k, v) { filtros.push([k, 'lte', v]); return q; },
      range: async (a, b) => { const r = roda(); return { data: r.data.slice(a, b + 1), error: null }; }, single: async () => roda(), then(res, rej) { return Promise.resolve(roda()).then(res, rej); } };
    return q; };
  const user = { id: 'eu', user_metadata: { full_name: 'Teste', ...meta } };
  const fake = { auth: { getSession: async () => ({ data: { session: { user } } }), signOut: async () => ({}), updateUser: async (o) => { gravados.push(['updateUser', o.data]); return { data: { user }, error: null }; } }, from: consulta };
  const erros = [];
  const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://lab.local/', beforeParse(w) {
    w.supabase = { createClient: () => fake }; w.matchMedia = () => ({ matches: false, addEventListener() {} });
    if (guardado) w.localStorage.setItem('concursoInicial.apresentado.eu', '1');
    w.addEventListener('error', (e) => erros.push(e.message));
  } });
  setTimeout(() => depois(dom.window, gravados, erros), 400);
}
const txt = (el) => el.textContent.replace(/\s+/g, ' ').trim();
abrir({ concurso_apresentado: true }, false, async (w, gravados, erros) => {
  const d = w.document;
  const menu = [...d.querySelectorAll('nav .mi')];
  ok('o menu não tem item desligado', menu.length > 0 && !menu.some((b) => b.disabled));
  ok('o menu não mostra "no mockup"', !d.querySelector('nav').textContent.includes('mockup'));
  ok('o menu tem as telas que funcionam', ['estatistica', 'cronograma', 'questoes', 'ajuda'].every((t) => d.querySelector(`nav [data-v="${t}"]`)));
  d.querySelector('[data-acao="ir"][data-v="questoes"]').click();
  const opts = (k) => [...d.querySelector(`select[data-qf="${k}"]`).options].map((o) => o.textContent);
  const setq = (k, v) => { const s = d.querySelector(`select[data-qf="${k}"]`); s.value = v; s.dispatchEvent(new w.Event('change', { bubbles: true })); };
  const dsc = opts('disc');
  ok('a árvore geral da base não entra no filtro de disciplina', dsc.length === lab.disciplinas.length + 1, String(dsc.length));
  ok('nenhum assunto da base geral aparece', !opts('assunto').includes('Assunto da base geral'));
  setq('trilha', '0');
  const dsc0 = opts('disc');
  ok('em Todas, não há disciplina repetida', dsc0.length === new Set(dsc0).size, dsc0.join(';'));
  ok('em Todas, o nome repetido leva a trilha', dsc0.includes('Direito Civil - Delegado') && dsc0.includes('Direito Civil - Advogado Cagece'));
  setq('trilha', '2');
  ok('banca, órgão e ano seguem a trilha escolhida', opts('banca').length === 2 && opts('orgao').length === 2 && opts('ano').join() === 'Todos os anos,2013', opts('banca') + ' ' + opts('orgao') + ' ' + opts('ano'));
  ok('uma questão encontrada fica no singular', d.querySelector('main').textContent.includes('1 questão encontrada'));
  setq('trilha', '1');
  ok('os botões que não faziam nada saíram', !d.querySelector('[data-acao="breve"]') && !d.body.textContent.includes('Montar simulado') && !d.body.textContent.includes('Avisar problema'));
  ok('Erradas fica desligado sem nenhuma errada', d.querySelector('[data-acao="cad-erradas"]').disabled);
  d.querySelector('[data-acao="qa"]').click(); d.querySelector('[data-acao="responder"]').click();
  await new Promise((r) => setTimeout(r, 50));
  const msg = [...d.querySelectorAll('main p.r')].map((p) => p.textContent).find((t) => /Acerto|Errada/.test(t)) || '';
  ok('no modo banco o acerto não fala em navegador', !msg.includes('navegador'), msg);
  d.querySelector('[data-acao="caderno"]').click(); await new Promise((r) => setTimeout(r, 50));
  const cb = d.querySelector('[data-acao="cad-abrir"]');
  ok('o caderno com questão vira botão ligado', cb && !cb.disabled);
  cb.click();
  ok('abrir o caderno mostra só as questões dele', d.querySelector('main').textContent.includes('1 questão encontrada') && !!d.querySelector('[data-acao="cad-fechar"]'));
  d.querySelector('[data-acao="cad-fechar"]').click();
  ok('Ver todas as questões tira o filtro do caderno', !d.querySelector('[data-acao="cad-fechar"]') && !d.querySelector('main').textContent.includes('1 questão encontrada'));
  ok('sem erros de página', erros.length === 0, erros.join(' | '));
  abrir({}, true, (w2, g2) => {
    ok('com a marca de reserva no navegador, a apresentação não volta', w2.document.querySelector('h1').textContent !== 'Bem-vindo ao Concurso Inicial');
    ok('e a conta recebe a marca de novo', g2.some((g) => g[0] === 'updateUser' && g[1].concurso_apresentado === true));
    abrir({}, false, (w3) => {
      const d3 = w3.document;
      ok('conta nova sem marca ainda vê a apresentação', d3.querySelector('h1').textContent === 'Bem-vindo ao Concurso Inicial');
      d3.querySelector('[data-acao="ap-pular"]').click();
      ok('pular grava a marca de reserva no navegador', w3.localStorage.getItem('concursoInicial.apresentado.eu') === '1');
      console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTUDO CERTO'); process.exit(falhas ? 1 : 0);
    });
  });
});
