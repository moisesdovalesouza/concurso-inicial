// 0.6.0: guia Primeiros passos. Cada passo só anda por ação da pessoa ou por Pular; redesenhar não muda nada;
// fechado não reabre sozinho; concluído fica concluído. Uso: NODE_PATH=<pasta com jsdom> node testes/teste_guia_jsdom.cjs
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
  const fake = { auth: { getSession: async () => ({ data: { session: { user } } }), signOut: async () => ({}), updateUser: async (o) => { gravados.push(['updateUser', o.data]); Object.assign(user.user_metadata, o.data); return { data: { user }, error: null }; } }, from: consulta };
  const erros = [];
  const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://lab.local/', beforeParse(w) {
    w.supabase = { createClient: () => fake }; w.matchMedia = () => ({ matches: false, addEventListener() {} });
    if (guardado) for (const [k, v] of Object.entries(guardado)) w.localStorage.setItem(k, v);
    w.addEventListener('error', (e) => erros.push(e.message));
  } });
  setTimeout(() => depois(dom.window, gravados, erros), 400);
}
const txt = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
const espera = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const ap = { concurso_apresentado: true };
abrir(ap, null, async (w, gravados, erros) => {
  const d = w.document, E = w.ConcursoInicial.E;
  const guia = () => d.querySelector('.guia'), clk = (s) => { const e = d.querySelector(s); if (!e) throw new Error('sem ' + s); e.click(); };
  ok('conta sem guia salvo: o guia abre uma vez, no passo 1', !!guia() && txt(guia()).includes('Primeiros passos: 1 de 5'));
  ok('o menu tem Ajuda: Primeiros passos', !!d.querySelector('nav [data-v="guia"]'));
  ok('passo 1 destaca Onde estudar primeiro', (d.querySelector('.alvo h2') || {}).textContent === 'Onde estudar primeiro');
  for (let k = 0; k < 6; k++) { clk('[data-acao="tema"][data-v="escuro"]'); clk('[data-acao="ir"][data-v="estatistica"]'); }
  ok('redesenhar várias vezes não muda o passo', E.guia.passo === 1 && E.guia.feitos.length === 0 && txt(guia()).includes('1 de 5'));
  clk('[data-acao="ir"][data-v="cronograma"]');
  ok('em outra tela, o guia oferece abrir a tela do passo', !!guia().querySelector('[data-acao="ir"][data-v="estatistica"]') && txt(guia()).includes('Abrir Estatística das provas'));
  clk('.guia [data-acao="ir"][data-v="estatistica"]');
  clk('[data-acao="resolver"]');
  ok('tocar em Resolver marca o passo 1 e leva ao 2', E.guia.feitos.includes(1) && E.guia.passo === 2 && E.tela === 'questoes');
  ok('passo 2 destaca a questão', !!d.querySelector('section.alvo [data-acao="qa"]'));
  clk('[data-acao="qa"]'); clk('[data-acao="responder"]'); await espera();
  ok('responder marca o passo 2', E.guia.feitos.includes(2) && E.guia.passo === 3);
  ok('passo 3 destaca Salvar em caderno', !!d.querySelector('[data-acao="caderno"].alvo'));
  clk('[data-acao="caderno"]'); await espera();
  ok('salvar marca o passo 3', E.guia.feitos.includes(3) && E.guia.passo === 4);
  clk('.guia [data-acao="guia-voltar"]');
  ok('Voltar volta um passo sem desmarcar', E.guia.passo === 3 && E.guia.feitos.includes(3));
  clk('.guia [data-acao="guia-pular"]');
  ok('Pular este passo anda sem marcar', E.guia.passo === 4 && E.guia.feitos.length === 3);
  clk('[data-acao="cad-abrir"]');
  ok('abrir o caderno marca o passo 4', E.guia.feitos.includes(4) && E.guia.passo === 5);
  clk('[data-acao="ir"][data-v="cronograma"]');
  ok('passo 5 destaca Criar o cronograma', !!d.querySelector('[data-acao="cr-criar"].alvo'));
  clk('[data-acao="cr-criar"]'); await espera(80);
  ok('criar o cronograma conclui o guia', E.guia.fim && txt(guia()).includes('Tudo pronto'));
  ok('o fim fica guardado na conta', gravados.some((g) => g[0] === 'updateUser' && g[1].concurso_guia && g[1].concurso_guia.fim === true));
  ok('o fim fica guardado no navegador', JSON.parse(w.localStorage.getItem('concursoInicial.guia.eu') || '{}').fim === true);
  clk('.guia [data-acao="guia-fechar"]');
  ok('Concluir fecha o painel', !guia() && !d.querySelector('.alvo'));
  ok('sem erros de página', erros.length === 0, erros.join(' | '));
  abrir({ ...ap, concurso_guia: { passo: 6, feitos: [1, 2, 3, 4, 5], fechado: true, fim: true } }, null, (w2) => {
    ok('conta com o guia concluído: não abre sozinho', !w2.document.querySelector('.guia'));
    w2.document.querySelector('[data-acao="ir"][data-v="guia"]').click();
    ok('Ajuda: Primeiros passos reabre do começo', txt(w2.document.querySelector('.guia')).includes('1 de 5'));
    abrir({ ...ap, concurso_guia: { passo: 3, feitos: [1, 2], fechado: true, fim: false } }, null, (w3) => {
      const d3 = w3.document;
      ok('fechado no meio: não reabre sozinho', !d3.querySelector('.guia') && !d3.querySelector('.alvo'));
      d3.querySelector('[data-acao="ir"][data-v="guia"]').click();
      ok('reaberto, volta do mesmo passo', txt(d3.querySelector('.guia')).includes('3 de 5'));
      abrir(ap, { 'concursoInicial.guia.eu': JSON.stringify({ passo: 2, feitos: [1], fechado: true, fim: false }) }, (w4) => {
        ok('sem nada na conta, vale a reserva do navegador', !w4.document.querySelector('.guia'));
        abrir({}, null, (w5) => {
          const d5 = w5.document;
          ok('durante a apresentação o painel não aparece', d5.querySelector('h1').textContent === 'Bem-vindo ao Concurso Inicial' && !d5.querySelector('.guia'));
          d5.querySelector('[data-acao="ap-pular"]').click();
          ok('depois da apresentação o guia aparece', !!d5.querySelector('.guia'));
          console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTUDO CERTO'); process.exit(falhas ? 1 : 0);
        });
      });
    });
  });
});
