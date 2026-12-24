// Testa as telas de Estatística e de Questões no modo laboratório, sem navegador.
// Uso: NODE_PATH=<pasta com jsdom> node testes/teste_telas_jsdom.cjs
const fs = require('fs'), path = require('path');
const { JSDOM } = require('jsdom');
const raiz = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8').replace(/<link[^>]+fonts[^>]+>/g, '');
const dados = JSON.parse(fs.readFileSync(path.join(raiz, 'lab/dados-lab.json'), 'utf8'));
let falhas = 0;
const ok = (nome, cond, info = '') => { console.log((cond ? 'ok    ' : 'FALHA ') + nome + (info ? '  [' + info + ']' : '')); if (!cond) falhas++; };
const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://lab.local/', beforeParse(w) {
  w.fetch = () => Promise.resolve({ ok: true, json: () => Promise.resolve(JSON.parse(JSON.stringify(dados))) });
  w.matchMedia = () => ({ matches: false, addEventListener() {} });
} });
const w = dom.window, d = w.document;
const clicar = (sel, texto) => { const el = [...d.querySelectorAll(sel)].find((e) => !texto || e.textContent.includes(texto)); if (!el) throw new Error('não achei ' + sel + ' ' + (texto || '')); el.click(); return el; };
const mudar = (sel, valor) => { const el = d.querySelector(sel); el.value = valor; el.dispatchEvent(new w.Event('change', { bubbles: true })); };
const local_limpar = () => { w.localStorage.clear(); w.location.hash = ''; };
setTimeout(() => {
  ok('sem login, abre a tela de entrada', !!d.querySelector('[data-acao="entrar"]') && !!d.querySelector('[data-acao="lab"]'));
  d.querySelector('[data-acao="lab"]').click();
  setTimeout(testar, 300);
}, 300);
function testar() {
  const CI = w.ConcursoInicial, D = CI.D;
  ok('dados carregados e tela de estatística aberta', !!D && d.querySelector('h1').textContent === 'Estatística das provas');
  ok('faixa de laboratório visível', d.querySelector('.faixa-lab').textContent.includes('fictícios'));
  // A conta do navegador tem de bater com a conta da noite.
  const bancas = [0, ...new Set(D.provas.filter((p) => p.trilha_id === 1).map((p) => p.banca_id))];
  for (const b of bancas) {
    const cli = CI.calcular(CI.baseConta(D, { trilha: 1, banca: b })), srv = CI.doServidor(D, 1, b);
    const nome = b ? 'banca ' + b : 'todas';
    ok(`resumo igual (${nome})`, cli.resumo.n_provas === srv.resumo.n_provas && cli.resumo.n_questoes === srv.resumo.n_questoes && cli.resumo.conclusiva === srv.resumo.conclusiva);
    const mapa = (l) => new Map(l.map((x) => [x.assunto_id, x]));
    const ms = mapa(srv.assunto); let dif = 0;
    cli.assunto.forEach((x) => { const s = ms.get(x.assunto_id); if (!s || s.k !== x.k || s.posicao !== x.posicao || Math.abs(s.pct - x.pct) > 1e-4 || Math.abs(s.lo - x.lo) > 1e-3 || Math.abs(s.hi - x.hi) > 1e-3) dif++; });
    ok(`assuntos, posições e faixas iguais (${nome})`, dif === 0 && cli.assunto.length === srv.assunto.length, dif + ' diferenças');
    let dp = 0; cli.posicao.forEach((x) => { const s = srv.posicao.find((y) => y.disciplina_id === x.disciplina_id && y.faixa === x.faixa); if (!s || Math.abs(s.pct - x.pct) > 1e-4) dp++; });
    ok(`partes do caderno iguais (${nome})`, dp === 0 && cli.posicao.length === srv.posicao.length);
    let dpa = 0; cli.posicao_assunto.forEach((x) => { const s2 = srv.posicao_assunto.find((y) => y.assunto_id === x.assunto_id && y.faixa === x.faixa); if (!s2 || Math.abs(s2.pct - x.pct) > 1e-4 || Math.abs(s2.posicao_media - x.posicao_media) > 1e-3) dpa++; });
    ok(`mapa do caderno por assunto igual (${nome})`, dpa === 0 && cli.posicao_assunto.length === srv.posicao_assunto.length, dpa + ' diferenças');
    ok(`forma de cobrança igual (${nome})`, cli.forma.every((x) => { const s = srv.forma.find((y) => y.forma === x.forma); return s && Math.abs(s.pct - x.pct) < 1e-4; }));
    ok(`tendência por ano igual (${nome})`, cli.ano.length === srv.ano.length && cli.ano.every((x) => { const s = srv.ano.find((y) => y.assunto_id === x.assunto_id && y.ano === x.ano); return s && Math.abs(s.pct - x.pct) < 1e-4; }));
    ok(`repetição da ordem igual (${nome})`, (cli.ordem.w ?? null) === (srv.ordem.w ?? null), cli.ordem.w + ' e ' + srv.ordem.w);
  }
  // Tela de estatística: só o que muda o que, quanto e como estudar.
  ok('linha da base no alto', /provas de todas as bancas, de \d{4} a \d{4}, cerca de \d+ questões por prova/.test(d.querySelector('.cab .s').textContent), d.querySelector('.cab .s').textContent);
  const linhasPrio = () => [...d.querySelectorAll('table.t')[0].querySelectorAll('tbody tr')];
  ok('Onde estudar primeiro com 10 assuntos', d.body.textContent.includes('Onde estudar primeiro') && linhasPrio().length === 10);
  ok('sem os enfeites cortados', !d.body.textContent.includes('Por ano:') && !d.querySelector('.nums') && !d.body.textContent.includes('de 0 a 1'));
  const pesos = [...d.querySelectorAll('.g2 .lin strong.n')].map((e) => +e.textContent.replace('%', ''));
  ok('peso das disciplinas soma perto de 100%', Math.abs(pesos.reduce((a, c) => a + c, 0) - 100) <= pesos.length, pesos.join(' '));
  ok('como a banca cobra traz uma linha por banca com dica', d.querySelectorAll('.g2 .lista .li').length === 3 && /Leia a lei seca|Treine aplicação|Acompanhe súmulas|Revise conceitos/.test(d.querySelector('.g2 .lista').textContent));
  ok('provas da base guardadas num detalhe fechado', d.querySelector('details.cx') && !d.querySelector('details.cx').open);
  ok('mapa mostra assuntos agrupados por disciplina', d.body.textContent.includes('Onde cada assunto aparece no caderno') && d.querySelectorAll('.mapa.as').length > 0 && d.querySelectorAll('.mapa.ds').length > 1);
  const nAs = d.querySelectorAll('.mapa.as').length; clicar('[data-acao="mapa"]');
  ok('ver todos os assuntos de uma disciplina', d.querySelectorAll('.mapa.as').length > nAs, nAs + ' para ' + d.querySelectorAll('.mapa.as').length);
  // Errar um assunto faz ele subir na prioridade.
  clicar('[data-acao="eb"]', 'Banca A');
  const alvoLinha = linhasPrio()[9], alvoNome = alvoLinha.querySelector('strong').textContent;
  alvoLinha.querySelector('[data-acao="resolver"]').click();
  ok('Resolver abre as questões daquele assunto', d.querySelector('h1').textContent === 'Questões e provas' && d.body.textContent.includes(alvoNome));
  for (let k = 0; k < 3; k++) {
    const q = w.ConcursoInicial; const certa = d.querySelector('.cp .r').textContent;
    const alts = [...d.querySelectorAll('[data-acao="qa"]')];
    // descobre o gabarito pelos dados e marca uma errada
    const enun = d.querySelector('.cp p[style]').textContent; const qd = D.questoes.find((x) => x.enunciado === enun);
    alts.find((e) => e.dataset.v !== qd.gabarito).click(); clicar('[data-acao="responder"]'); clicar('[data-acao="prox"]');
  }
  clicar('[data-acao="ir"][data-v="estatistica"]');
  const pos = linhasPrio().findIndex((tr) => tr.querySelector('strong').textContent === alvoNome);
  ok('assunto errado 3 vezes sobe na lista', pos >= 0 && pos < 9, 'posição ' + (pos + 1));
  ok('mostra o seu acerto no assunto', pos >= 0 && linhasPrio()[pos].textContent.includes('0%') && linhasPrio()[pos].textContent.includes('em 3'));
  mudar('[data-campo="euf"]', 'CE');
  ok('com uma prova, avisa que são pistas', d.querySelector('.cab .s').textContent.includes('pistas, não conclusões'));
  clicar('[data-acao="et"]', 'Advogado Cagece');
  ok('trilha sem prova conferida mostra aviso', d.body.textContent.includes('Ainda não há prova conferida nesta trilha'));
  local_limpar();
  // Questões
  clicar('[data-acao="ir"][data-v="questoes"]');
  Object.assign(CI.E.qf, { trilha: 1, banca: 0, orgao: 0, ano: 0, disc: 0, assunto: 0, tipo: '' }); CI.E.qi = 0; CI.desenhar();
  ok('tela de questões abre', d.querySelector('h1').textContent === 'Questões e provas');
  const total = () => +d.querySelector('.cc .n').textContent.replace(/\D/g, '');
  const t0 = total();
  ok('anuladas e desatualizadas escondidas por padrão', t0 === D.questoes.filter((q) => q.situacao !== 'anulada' && !q.desatualizada).length, String(t0));
  mudar('[data-qf="banca"]', '3');
  const t1 = total(); ok('filtro de banca reduz a lista', t1 < t0 && t1 > 0, String(t1));
  mudar('[data-qf="banca"]', '0');
  ok('botão Responder trava sem alternativa', d.querySelector('[data-acao="responder"]').disabled);
  const alt = d.querySelector('[data-acao="qa"]'); const L = alt.dataset.v; alt.click();
  clicar('[data-acao="responder"]');
  const sit = d.querySelector('[role="status"]').textContent;
  ok('resposta corrigida na hora', /Você (acertou|errou)/.test(sit) && sit.includes('Gabarito definitivo'));
  ok('alternativa do gabarito marcada', !!d.querySelector('.alt.k'));
  ok('mostra como os outros responderam ou avisa que há poucas respostas', /acertaram|menos de 5 respostas/.test(d.body.textContent));
  clicar('[data-acao="qt"][data-v="1"]');
  d.querySelector('#coment').value = 'Lembrar do artigo.'; clicar('[data-acao="comentar"]');
  ok('comentário entra na lista', d.body.textContent.includes('Lembrar do artigo.') && d.body.textContent.includes('Comentários (1)'));
  clicar('[data-acao="caderno"]');
  ok('salvar em caderno avisa', d.querySelector('.aviso').textContent.includes('Revisão de véspera'));
  clicar('[data-acao="prox"]');
  ok('próxima questão volta ao estado sem resposta', !!d.querySelector('[data-acao="responder"]'));
  clicar('[data-acao="qs"][data-v="naoResolvidas"]');
  ok('filtro Não resolvidas tira as respondidas', total() === t0 - 4, String(total()));
  clicar('[data-acao="tema"][data-v="escuro"]');
  ok('tema escuro aplicado', d.querySelector('#app').classList.contains('esc'));
  ok('textos sem separadores proibidos', !/[·|]/.test(d.querySelector('main').textContent), (d.querySelector('main').textContent.match(/.{20}[·|].{20}/) || [''])[0]);
  console.log('\n' + (falhas ? falhas + ' FALHA(S)' : 'TUDO CERTO'));
  process.exit(falhas ? 1 : 0);
}

