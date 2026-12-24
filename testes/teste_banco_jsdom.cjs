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
  const fake = { auth: { getSession: async () => ({ data: { session: { user: { id: 'eu', user_metadata: { full_name: 'Teste', concurso_apresentado: true } } } } }), signOut: async () => ({}), signInWithOAuth: async () => ({}) },
    from: (tab) => consulta(tab) };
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
  ok('o texto de referência vem recolhido antes do enunciado', !!d.querySelector('[data-acao="ref"]') && d.querySelector('[data-acao="ref"]').getAttribute('aria-expanded') === 'false');
  d.querySelector('[data-acao="ref"]').click();
  ok('tocar abre o texto de referência inteiro', d.querySelector('[data-acao="ref"]').getAttribute('aria-expanded') === 'true' && d.querySelector('main').textContent.includes('Texto base de teste'));
  d.querySelector('[data-acao="ref"]').click();
  ok('tocar de novo recolhe', d.querySelector('[data-acao="ref"]').getAttribute('aria-expanded') === 'false');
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
      abrir(true, (w2, gravados2) => {
        const d2 = w2.document;
        ok('base sem prova conferida fica no banco e abre o cronograma', w2.ConcursoInicial.MODO === 'banco' && d2.querySelector('h1').textContent === 'Cronograma de hoje' && d2.querySelector('.faixa-lab').textContent.includes('ainda não tem prova conferida'));
        d2.querySelector('[data-acao="cr-criar"]').click();
        setTimeout(() => {
          const pl = gravados2.find((g) => g[0] === 'concurso_plano'), bl = gravados2.filter((g) => g[0] === 'concurso_plano_bloco'), as = gravados2.filter((g) => g[0] === 'concurso_plano_bloco_assunto');
          ok('criar o plano grava o plano no banco', pl && pl[1].minutos_semana === 600 && pl[1].dias.join() === '1,2,3,4,5' && pl[1].hora === '19:30' && pl[1].na_agenda === false, JSON.stringify(pl && pl[1]));
          ok('a Agenda vem desligada: a tela diz que fica só no Concurso', d2.querySelector('main').textContent.includes('Só no Concurso Inicial') && !d2.querySelector('main').textContent.includes('Ligado à Agenda Inicial'));
          ok('gera blocos dos próximos 14 dias só nos dias do plano', bl.length === 10 && bl.every((g) => { const dd = new Date(g[1].data + 'T12:00:00').getDay(); return dd >= 1 && dd <= 5; }) && bl.every((g) => g[1].minutos_previstos === 120 && g[1].hora === '19:30'), String(bl.length));
          ok('cada bloco ganha dois assuntos da sua disciplina', as.length === bl.length * 2 && as.every((g) => { const b = bl.find((x) => x[1].id === g[1].bloco_id); const a = lab.assuntos.find((x) => x.id === g[1].assunto_id); return b && a && a.disciplina_id === b[1].disciplina_id; }));
          const discs = new Set(bl.map((g) => g[1].disciplina_id));
          ok('distribui entre várias disciplinas', discs.size >= 4, String(discs.size));
          const hoje = w2.ConcursoInicial.local.s.blocos.find((b) => b.data === w2.ConcursoInicial.hojeIso());
          const z = (ms) => new Promise((r) => setTimeout(r, ms));
          (async () => { if (hoje) {
            d2.querySelector('[data-acao="cr-mais"]').click(); await z(30);
            const up = gravados2.filter((g) => g[0] === 'concurso_plano_bloco:update').pop();
            ok('registrar mais 30 min grava os minutos', up && up[1].minutos_feitos === 30);
            d2.querySelector('[data-acao="cr-ass"]').click(); await z(30);
            const ua = gravados2.filter((g) => g[0] === 'concurso_plano_bloco_assunto:update').pop();
            ok('marcar assunto grava visto', ua && ua[1].visto === true);
            d2.querySelector('[data-acao="cr-fechar"]').click(); await z(30);
            const uf = gravados2.filter((g) => g[0] === 'concurso_plano_bloco:update').pop();
            ok('fechar as horas grava minutos e concluído', uf && uf[1].minutos_feitos === 120 && !!uf[1].concluido_em && d2.querySelector('main').textContent.includes('Feito.') && !d2.querySelector('main').textContent.includes('marcado na Agenda'));
            d2.querySelector('[data-acao="cr-reabrir"]').click(); await z(30);
            const ur = gravados2.filter((g) => g[0] === 'concurso_plano_bloco:update').pop();
            ok('reabrir limpa o concluído', ur && ur[1].concluido_em === null);
            d2.querySelector('[data-acao="cr-agenda-plano"]').click(); await z(30);
            const ua2 = gravados2.filter((g) => g[0] === 'concurso_plano:update').pop();
            ok('ligar a Agenda depois grava a opção e muda a tela', ua2 && ua2[1].na_agenda === true && d2.querySelector('main').textContent.includes('Ligado à Agenda Inicial') && d2.querySelector('main').textContent.includes('aberto na Agenda'));
            d2.querySelector('[data-acao="cr-agenda-plano"]').click(); await z(30);
            const ua3 = gravados2.filter((g) => g[0] === 'concurso_plano:update').pop();
            ok('desligar tira da Agenda e o cronograma continua no Concurso', ua3 && ua3[1].na_agenda === false && d2.querySelectorAll('.bloco').length >= 1);
          } else ok('hoje é dia sem bloco (fim de semana): pulei os cliques do dia', true);
          d2.querySelector('[data-acao="cr-refazer"]').click();
          setTimeout(() => {
            const del = gravados2.find((g) => g[0] === 'concurso_plano_bloco:delete');
            ok('refazer apaga só os próximos dias sem progresso e gera de novo', del && w2.ConcursoInicial.local.s.blocos.filter((b) => b.data > w2.ConcursoInicial.hojeIso()).length >= 9);
            ok('sem separadores proibidos na tela', !/[·|]/.test(d2.querySelector('main').textContent));
            console.log('\n' + (falhas ? falhas + ' FALHA(S)' : 'TUDO CERTO')); process.exit(falhas ? 1 : 0);
          }, 300); })();
        }, 300);
      });
    }, 200);
  }, 200);
});
