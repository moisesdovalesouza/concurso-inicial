// Sessão compartilhada com a Agenda Inicial: produção usa a chave da Agenda e migra a chave antiga; homologação fica separada.
const fs = require('fs'), path = require('path'); const { JSDOM } = require('jsdom');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
let falhas = 0; const ok = (n, c, x) => { console.log((c ? 'OK   ' : 'FALHA ') + n + (c || !x ? '' : ': ' + x)); if (!c) falhas++; };
function abrir(url, prep) { return new Promise((fim) => { let opts = null;
  const fake = { auth: { getSession: async () => ({ data: { session: null } }), signInWithOAuth: async () => ({}), signOut: async () => ({}) }, from: () => ({}) };
  const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url, beforeParse(w) {
    prep(w.localStorage); w.supabase = { createClient: (u, k, o) => { opts = o; return fake; } };
    w.fetch = () => Promise.resolve({ ok: false, json: () => Promise.resolve({}) }); w.matchMedia = () => ({ matches: false, addEventListener() {} }); } });
  setTimeout(() => fim({ w: dom.window, opts }), 300); }); }
(async () => {
  const a = await abrir('https://moisesdovalesouza.github.io/concurso-inicial/', (ls) => ls.setItem('concursoInicial.sessao', '{"x":1}'));
  ok('produção usa a mesma sessão da Agenda Inicial', a.opts && a.opts.auth.storageKey === 'agendaInicial.sessao', a.opts && a.opts.auth.storageKey);
  ok('a sessão antiga do Concurso passa para a chave comum', a.w.localStorage.getItem('agendaInicial.sessao') === '{"x":1}' && a.w.localStorage.getItem('concursoInicial.sessao') === null);
  const b = await abrir('https://moisesdovalesouza.github.io/concurso-inicial/', (ls) => { ls.setItem('agendaInicial.sessao', '{"agenda":1}'); ls.setItem('concursoInicial.sessao', '{"velha":1}'); });
  ok('se a Agenda já tem sessão, ela vale e a antiga sai', b.w.localStorage.getItem('agendaInicial.sessao') === '{"agenda":1}' && b.w.localStorage.getItem('concursoInicial.sessao') === null);
  const c = await abrir('https://moisesdovalesouza.github.io/concurso-inicial/?amb=homolog', () => {});
  ok('homologação continua com sessão própria', c.opts && c.opts.auth.storageKey === 'concursoInicial.sessao.homolog', c.opts && c.opts.auth.storageKey);
  console.log('\n' + (falhas ? falhas + ' FALHA(S)' : 'TUDO CERTO')); process.exit(falhas ? 1 : 0);
})();
