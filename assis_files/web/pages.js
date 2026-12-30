'use strict';
// Páginas: busca, controle de versão, Google Drive, lixeira e ajustes.
const V = $('#v-page');
const page = html => { V.innerHTML = `<div class="wrap">${html}</div>`; return V };
const act = map => { V.onclick = e => { const b = e.target.closest('[data-a]'); if (b) map[b.dataset.a]?.(b, b.dataset.i) } };
const sw = (k, on, l) => `<button class="sw" role="switch" aria-checked="${!!on}" data-a="${k}" aria-label="${esc(l)}"></button>`;
const set = (t, s, c) => `<div class="set"><div class="tx"><b>${t}</b>${s ? `<small>${s}</small>` : ''}</div>${c}</div>`;

// ---------- busca ----------
const Q = {q: '', content: true, path: 'homeassistant', case: false, r: null};
function pSearch(o) {
  if (o.scope) Q.path = o.scope;
  const scopes = [...new Set([Q.path, ...(S.dir ? [S.dir] : []), ...S.roots.map(r => r.path)])];
  page(`<div class="top"><h1>Buscar</h1></div><form class="sf"><input type="search" placeholder="${Q.content ? 'Texto dentro dos arquivos' : 'Nome, ou *.yaml'}" aria-label="Procurar" value="${esc(Q.q)}" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="search"><button class="b pri">${ic('search', 18)}<span>Buscar</span></button></form>
    <div class="seg"><button data-a="c" class="${Q.content ? 'on' : ''}">No conteúdo</button><button data-a="n" class="${Q.content ? '' : 'on'}">No nome</button></div>
    <div class="sc"><label>Em <select aria-label="Pasta">${scopes.map(p => `<option value="${esc(p)}" ${p == Q.path ? 'selected' : ''}>${esc(disk(p))}</option>`).join('')}</select></label><button class="chip${Q.case ? ' on' : ''}" data-a="case" aria-pressed="${Q.case}">Diferenciar maiúsculas</button></div><div id="res"></div>`);
  const inp = $('input', V);
  if (!coarse.matches) inp.focus();
  $('form', V).onsubmit = e => { e.preventDefault(); Q.q = inp.value; inp.blur(); search() };
  $('select', V).onchange = e => { Q.path = e.target.value; Q.q = inp.value; if (Q.q) search() };
  const mode = v => () => { Q.content = v; Q.q = inp.value; Q.r = null; pSearch({}); if (Q.q) search() };
  act({c: mode(true), n: mode(false), case: () => { Q.case = !Q.case; Q.q = inp.value; pSearch({}); if (Q.q) search() }, open: (b, i) => { const [f, l] = i.split(':'), x = Q.r.items[f]; x.dir ? go({dir: x.path}) : go({file: x.path, at: l ? [x.lines[l].n, x.lines[l].col] : null}) }});
  results();
}
async function search() {
  $('#res').innerHTML = '<div class="empty">Procurando…</div>';
  Q.r = await attempt(() => api('search', {path: Q.path, q: Q.q, content: Q.content, case: Q.case, hidden: S.settings.hidden}));
  if (S.page == 'search') results();
}
function results() {
  const r = Q.r, e = $('#res');
  if (!r) { e.innerHTML = ''; return }
  const mark = t => { const i = Q.case ? t.indexOf(Q.q) : t.toLowerCase().indexOf(Q.q.toLowerCase()); return i < 0 ? esc(t) : esc(t.slice(0, i)) + `<mark>${esc(t.slice(i, i + Q.q.length))}</mark>` + esc(t.slice(i + Q.q.length)) };
  const n = r.items.length;
  e.innerHTML = n ? `<p class="note">${Q.content ? `${plural(r.hits, 'resultado', 'resultados')} em ${plural(n, 'arquivo', 'arquivos')}` : plural(n, 'item', 'itens')}${r.partial ? '. Há mais: refine a busca.' : ''}</p>` + r.items.map((x, i) => `<div class="hit"><button data-a="open" data-i="${i}"><span class="fi c-${x.cat}">${ic(x.cat, 18)}</span><span><b>${Q.content ? esc(base(x.path)) : mark(base(x.path))}</b><small>${esc(disk(dirOf(x.path)))}</small></span></button>${(x.lines || []).map((l, k) => `<button class="ln" data-a="open" data-i="${i}:${k}"><i>${l.n}</i><code>${mark(l.text)}</code></button>`).join('')}</div>`).join('')
    : empty('search', 'Nada encontrado', S.settings.hidden ? '' : 'Itens ocultos ficam de fora. Para incluir, mostre os ocultos na árvore de pastas.');
}

// ---------- Git ----------
const G = {repo: null, on: new Set(), msg: ''};
const stTag = s => `<span class="tag ${{novo: 'g', apagado: 'l3', conflito: 'l3'}[s] || 'l2'}">${s}</span>`;
async function pGit(o = {}) {
  page('<div class="top"><h1>Controle de versão</h1></div><div class="empty">Lendo…</div>');
  const want = o.repo || G.repo || S.dir || 'homeassistant';
  const {repos} = await attempt(() => api('git/repos', {path: want})) || {repos: []};
  if (S.page != 'git') return;
  G.repo = repos.filter(r => want == r || want.startsWith(r + '/')).sort((a, b) => b.length - a.length)[0] || (o.repo ? null : repos[0]);
  if (!G.repo) return gitStart(o.repo || 'homeassistant', repos);
  const d = await attempt(() => api('git/status', {repo: G.repo}));
  if (!d || S.page != 'git') return;
  G.d = d; G.on = new Set(d.changes.filter(c => !(c.warn?.level > 2 || c.warn?.label == 'Senhas')).map(c => c.path));
  drawGit(repos);
}
function gitStart(path, repos) {
  page(`<div class="top"><h1>Controle de versão</h1></div>${empty('git', label(path) + ' ainda não tem controle de versão', 'Com o Git, você grava pontos da configuração com uma descrição, vê o que mudou e volta quando quiser. Tudo fica no seu servidor.', `<button class="b pri" data-a="init">Começar nesta pasta</button>`)}
    ${path == 'homeassistant' ? `<div class="wb info">${ic('shield')}<div>Senhas (<code>secrets.yaml</code>), dados internos, bancos e registros ficam de fora. Isso é definido no arquivo <code>.gitignore</code>.</div></div>` : ''}${repos.length ? `<h2 class="sec">Pastas com controle de versão</h2><div class="list">${repos.map(r => `<button class="item" data-a="repo" data-i="${esc(r)}"><span class="tx"><b>${esc(label(r))}</b><small>${esc(disk(r))}</small></span></button>`).join('')}</div>` : ''}`);
  act({init: async () => { if (await attempt(() => api('git/init', {path}))) { G.repo = path; pGit(); refresh() } }, repo: (b, i) => pGit({repo: i})});
}
function drawGit(repos) {
  const d = G.d, n = d.changes.length;
  const files = d.changes.map((c, i) => `<div class="item chg"><button class="ck${G.on.has(c.path) ? ' on' : ''}" role="checkbox" aria-checked="${G.on.has(c.path)}" data-a="tick" data-i="${i}" aria-label="Incluir ${esc(c.path)}">${ic('check', 14)}</button><button class="tx" data-a="diff" data-i="${i}"><b>${esc(base(c.path.replace(/\/$/, '')))}</b><small>${stTag(c.st)}${c.warn?.level > 1 ? `<span class="tag l${c.warn.level}">${esc(c.warn.label)}</span>` : ''}${esc(dirOf(c.path.replace(/\/$/, '')) || '')}</small></button></div>`).join('');
  page(`<div class="top"><h1>Controle de versão</h1><button class="ib" data-a="sync" aria-label="Atualizar">${ic('sync')}</button></div>
    ${repos.length > 1 ? `<label class="fl"><span>Pasta</span><select>${repos.map(r => `<option ${r == G.repo ? 'selected' : ''} value="${esc(r)}">${esc(disk(r))}</option>`).join('')}</select></label>` : `<p class="note">${esc(disk(G.repo))}${d.branch ? ` · ramo ${esc(d.branch)}` : ''}</p>`}
    ${n ? `<h2 class="sec">${plural(d.total, 'mudança', 'mudanças')} desde a última gravação</h2><div class="list">${files}</div><textarea class="f" id="gm" rows="2" placeholder="O que mudou? Ex.: nova automação da varanda" aria-label="Descrição">${esc(G.msg)}</textarea><button class="b pri wide" data-a="commit">${ic('check', 18)}Gravar versão</button>`
      : `<div class="wb good">${ic('ok')}<div>Nada mudou desde a última gravação.</div></div>`}
    ${d.log.length ? `<h2 class="sec">Gravações</h2><div class="list" id="gl">${logHtml(d.log)}</div>${d.log.length == 30 ? '<button class="b wide" data-a="more">Mostrar mais</button>' : ''}` : ''}`);
  $('select', V)?.addEventListener('change', e => pGit({repo: e.target.value}));
  $('#gm')?.addEventListener('input', e => { G.msg = e.target.value });
  act({
    sync: () => pGit(), tick: (b, i) => { const p = d.changes[i].path; G.on.has(p) ? G.on.delete(p) : G.on.add(p); b.classList.toggle('on', G.on.has(p)); b.setAttribute('aria-checked', G.on.has(p)) },
    diff: async (b, i) => {
      const c = d.changes[i];
      if (c.path.endsWith('/')) return go({dir: G.repo + '/' + c.path.slice(0, -1)});
      const x = await attempt(() => api('git/diff', {repo: G.repo, path: c.path}));
      if (!x) return;
      const v = await diffSheet(c.path, base(c.path), x.before, x.after, [...(c.st == 'novo' ? [] : [['undo', 'Desfazer mudança', 'dan']]), ...(c.st == 'apagado' ? [] : [['open', 'Abrir', 'pri']])]);
      if (v == 'open') go({file: G.repo + '/' + c.path});
      if (v == 'undo' && await ask('Desfazer a mudança?', `<p><b>${esc(c.path)}</b> volta ao que estava na última gravação. A versão atual fica no histórico do arquivo.</p>`, 'Desfazer', true) && await attempt(() => api('git/restore', {repo: G.repo, path: c.path}))) { reopened(G.repo + '/' + c.path); pGit(); refresh() }
    },
    commit: async () => {
      const paths = d.changes.map(c => c.path).filter(p => G.on.has(p));
      const risky = d.changes.filter(c => G.on.has(c.path) && (c.warn?.level > 2 || c.warn?.label == 'Senhas'));
      if (risky.length && !await ask('Incluir dados sensíveis?', cautions(risky.map(c => ({...c.warn, name: c.path}))) + '<p>O histórico do Git guarda este conteúdo para sempre.</p>', 'Incluir', true)) return;
      if (await attempt(() => api('git/commit', {repo: G.repo, paths, msg: G.msg}))) { G.msg = ''; toast('Versão gravada'); pGit() }
    },
    more: async b => { const m = await attempt(() => api('git/log', {repo: G.repo, skip: d.log.length})); if (!m) return; d.log.push(...m.log); $('#gl').innerHTML = logHtml(d.log); if (m.log.length < 30) b.remove() },
    show: async (b, i) => {
      const c = d.log[i], f = await attempt(() => api('git/show', {repo: G.repo, commit: c.id}));
      if (!f) return;
      const s = sheet(c.msg, `<p class="note">${when(c.time)} · ${esc(c.user)} · <code>${c.id.slice(0, 7)}</code></p><div class="list">${f.files.map((x, k) => `<button class="item" data-k="${k}"><span class="tx"><b>${esc(base(x.path))}</b><small>${stTag(x.st)}${esc(dirOf(x.path))}</small></span>${ic('right', 18)}</button>`).join('')}</div>`);
      $$('[data-k]', s).forEach(e => e.onclick = async () => {
        const x = f.files[e.dataset.k], y = await attempt(() => api('git/diff', {repo: G.repo, path: x.path, commit: c.id}));
        if (y && await diffSheet(x.path, base(x.path), y.before, y.after, x.st == 'apagado' ? [] : [[null, 'Voltar'], [true, 'Restaurar esta versão', 'pri']]) && await ask('Restaurar?', `<p><b>${esc(x.path)}</b> volta a ser como nesta gravação. A versão atual fica no histórico do arquivo.</p>`, 'Restaurar') && await attempt(() => api('git/restore', {repo: G.repo, path: x.path, commit: c.id}))) { s.close(); reopened(G.repo + '/' + x.path); toast('Restaurado'); pGit(); refresh() }
      });
    },
  });
}
const logHtml = l => l.map((c, i) => `<button class="item" data-a="show" data-i="${i}"><span class="av">${ic('git', 18)}</span><span class="tx"><b>${esc(c.msg)}</b><small>${when(c.time)} · ${esc(c.user)}</small></span>${ic('right', 18)}</button>`).join('');
const reopened = p => { const t = S.tabs.find(t => t.path == p); if (t?.ed) reload(t) };

// ---------- Google Drive ----------
const R = {stack: [], acc: null};
async function pDrive() {
  page('<div class="top"><h1>Google Drive</h1></div><div class="empty">Lendo…</div>');
  const here = R.stack.at(-1);
  let d;
  try { d = await api('drive', {acc: R.acc, folder: here?.id}) }
  catch (e) { if (S.page != 'drive') return; page(`<div class="top"><h1>Google Drive</h1></div>${empty('cloud', 'O Google Drive não abriu', e.message, '<button class="b" data-a="sync">Tentar de novo</button>')}`); return act({sync: () => { R.stack = []; pDrive() }}) }
  if (S.page != 'drive') return;
  if (!d.found) { page(`<div class="top"><h1>Google Drive</h1></div>${empty('cloud', 'Falta a integração Google Drive', 'Adicione a integração Google Drive no Home Assistant e volte aqui. O Assis Files usa a mesma conta.', '<a class="b pri" target="_blank" rel="noopener" href="https://my.home-assistant.io/redirect/config_flow_start/?domain=google_drive">Adicionar a integração</a>')}`); return act({}) }
  if (!d.on) {
    page(`<div class="top"><h1>Google Drive</h1></div>${empty('cloud', 'Usar o Google Drive aqui?', 'O Home Assistant já está conectado a uma conta. O Assis Files pode usar a mesma autorização para enviar e trazer arquivos.', '<button class="b pri" data-a="on">Ligar</button>')}<div class="wb info">${ic('info')}<div>O Google só mostra os arquivos enviados pelo próprio Home Assistant e pelo Assis Files. O resto do seu Drive não aparece aqui.</div></div>`);
    return act({on: async () => { const s = await attempt(() => api('settings', {drive: true})); if (s) { S.settings = s; pDrive() } }});
  }
  R.acc = d.acc; R.d = d;
  const items = d.items.filter(i => !i.native).sort((a, b) => b.dir - a.dir || cmp(a.name, b.name));
  page(`<div class="top"><h1>Google Drive</h1><button class="ib" data-a="sync" aria-label="Atualizar">${ic('sync')}</button></div>
    ${d.accounts.length > 1 ? `<label class="fl"><span>Conta</span><select>${d.accounts.map(a => `<option value="${esc(a.id)}" ${a.id == d.acc ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>` : ''}
    <div class="crumbs"><button data-a="up" data-i="0">${ic('cloud', 18)}&nbsp;${esc(d.accounts.find(a => a.id == d.acc).name)}</button>${R.stack.map((f, i) => `<i>${ic('right', 13)}</i><button data-a="up" data-i="${i + 1}">${esc(f.name)}</button>`).join('')}</div>
    ${items.length ? `<div class="list">${items.map((x, i) => `<div class="item"><button class="tx rw" data-a="${x.dir ? 'in' : 'opt'}" data-i="${i}"><span class="fi c-${x.cat}">${ic(x.cat, 22)}</span><span class="nm"><b>${esc(x.name)}</b><small>${x.ha ? '<span class="tag l1">Do Home Assistant</span>' : ''}${x.dir ? 'Pasta' : size(x.size)}${x.time ? ' · ' + when(Date.parse(x.time) / 1000) : ''}</small></span></button><button class="ib" data-a="opt" data-i="${i}" aria-label="Opções de ${esc(x.name)}">${ic('dots', 18)}</button></div>`).join('')}</div>` : empty('cloud', 'Nada aqui ainda', 'Para enviar, abra uma pasta em Arquivos e escolha “Enviar ao Google Drive” nas opções do item.')}
    <p class="note">${d.quota ? `${size(d.quota.used)}${d.quota.total ? ' de ' + size(d.quota.total) : ''} em uso. ` : ''}Aqui aparecem só os arquivos enviados pelo Home Assistant e pelo Assis Files.</p>`);
  $('select', V)?.addEventListener('change', e => { R.acc = e.target.value; R.stack = []; pDrive() });
  const del = async x => { if (await ask('Excluir do Google Drive?', `<p><b>${esc(x.name)}</b> vai para a lixeira do Google Drive.</p>`, 'Excluir', true) && await attempt(() => api('drive/trash', {acc: d.acc, id: x.id}))) { toast('Excluído do Drive'); pDrive() } };
  act({
    sync: () => pDrive(), up: (b, i) => { R.stack = R.stack.slice(0, +i); pDrive() }, in: (b, i) => { R.stack.push({id: items[i].id, name: items[i].name}); pDrive() },
    opt: (b, i) => { const x = items[i]; menu([x.dir && {i: 'folder', t: 'Abrir', go: () => { R.stack.push({id: x.id, name: x.name}); pDrive() }}, !x.dir && {i: 'down', t: 'Trazer para o Home Assistant', s: 'Escolha a pasta', go: () => fromDrive(x)}, !x.ha && {i: 'trash', t: 'Excluir do Drive', dan: true, go: () => del(x)}, x.dir && x.ha && {i: 'info', t: 'Sobre esta pasta', go: () => sheet('Pasta de backups', '<p>O Home Assistant guarda os backups automáticos aqui. Para apagar, use a tela de backups dele.</p>')}], b, x.name) },
  });
}
/** Escolhe uma pasta do Home Assistant. */
function pickDir(title, start, yes) {
  return new Promise(res => {
    let dir = start, v = null;
    const s = sheet(title, '<div class="pd"></div>', `<button class="b grow" data-n>Cancelar</button><button class="b pri grow" data-y>${esc(yes)}</button>`, {onclose: () => res(v)});
    const draw = async () => {
      const l = dir ? sorted(visible(await load(dir).catch(() => []))).filter(i => i.dir) : S.roots.map(r => ({name: r.path}));
      const parts = dir ? dir.split('/') : [];
      $('.pd', s).innerHTML = `<div class="crumbs"><button data-p="">${ic('home', 18)}</button>${parts.map((n, i) => `<i>${ic('right', 13)}</i><button data-p="${esc(parts.slice(0, i + 1).join('/'))}">${esc(n)}</button>`).join('')}</div><div class="list">${l.map(i => `<button class="item" data-p="${esc(dir ? dir + '/' + i.name : i.name)}"><span class="fi c-pasta">${ic('folder', 20)}</span><span class="tx"><b>${esc(i.name)}</b></span></button>`).join('') || '<p class="note">Sem pastas aqui dentro.</p>'}</div>`;
      $('[data-y]', s).disabled = !dir;
      $$('[data-p]', s).forEach(b => b.onclick = () => { dir = b.dataset.p; draw() });
    };
    $('[data-n]', s).onclick = s.close; $('[data-y]', s).onclick = () => { v = dir; s.close() };
    draw();
  });
}
async function fromDrive(x, dest, mode = 'ask') {
  dest ||= await pickDir('Trazer para qual pasta?', S.dir || 'share', 'Trazer para cá');
  if (!dest) return;
  try { const d = await api('drive/get', {acc: R.acc, id: x.id, dest, mode}); D.delete(dest); toast('Salvo em ' + disk(d.path)) }
  catch (e) { if (e.need == 'conflict') { const m = await clash(e); if (m) return fromDrive(x, dest, m) } else toast(e.message, e.need != 'cancelled') }
}
async function toDrive(l) {
  if (!S.settings.drive) return go({page: 'drive'});
  if (l.some(i => i.level > 1) && !await ask('Enviar ao Google Drive?', `<p>${names(l)}</p>${cautions(l)}<p>O conteúdo vai sair do seu servidor.</p>`, 'Enviar', true)) return;
  unpick(); drawBrowse();
  if (await attempt(() => api('drive/send', {acc: R.acc, paths: l.map(i => i.path)}))) toast('Enviado para a pasta Assis Files, no Google Drive');
}

// ---------- lixeira ----------
async function pTrash() {
  page('<div class="top"><h1>Lixeira</h1></div>');
  const d = await attempt(() => api('trash'));
  if (!d || S.page != 'trash') return;
  page(`<div class="top"><h1>Lixeira</h1>${d.items.length ? '<button class="b dan" data-a="all">Esvaziar</button>' : ''}</div><p class="note">Os itens somem sozinhos depois de ${plural(d.days, 'dia', 'dias')}.${d.items.length ? ` Ocupando ${size(d.items.reduce((a, i) => a + i.size, 0))}.` : ''}</p>
    ${d.items.length ? `<div class="list">${d.items.map((x, i) => `<div class="item"><span class="fi c-${x.cat}">${ic(x.cat, 22)}</span><span class="tx"><b>${esc(x.name)}</b><small>${esc(disk(dirOf(x.path)))} · ${when(x.time)}${x.user ? ' · ' + esc(x.user) : ''} · ${size(x.size)}</small></span><button class="b s" data-a="back" data-i="${i}">Recuperar</button><button class="ib dan" data-a="del" data-i="${i}" aria-label="Apagar ${esc(x.name)} de vez">${ic('trash', 18)}</button></div>`).join('')}</div>` : empty('trash', 'A lixeira está vazia')}`);
  act({
    back: async (b, i) => { const r = await attempt(() => api('trash/restore', {id: d.items[i].id})); if (r) { toast('Recuperado em ' + disk(r.path)); pTrash(); refresh() } },
    del: async (b, i) => { if (await ask('Apagar de vez?', `<p><b>${esc(d.items[i].name)}</b> não poderá ser recuperado.</p>`, 'Apagar de vez', true) && await attempt(() => api('trash/purge', {id: d.items[i].id}))) pTrash() },
    all: async () => { if (await ask('Esvaziar a lixeira?', `<p>${plural(d.items.length, 'item será apagado', 'itens serão apagados')} de vez.</p>`, 'Esvaziar', true) && await attempt(() => api('trash/purge', {all: true}))) pTrash() },
  });
}

// ---------- ajustes ----------
let SYS = null;
const step = (k, t, s, v) => set(t, s, `<button class="ib" data-a="step" data-i="${k} -1" aria-label="${t}: diminuir">−</button><b class="val">${v}</b><button class="ib" data-a="step" data-i="${k} 1" aria-label="${t}: aumentar">+</button>`);
async function pSettings() {
  const s = S.settings, sel = (k, l, o) => `<select data-k="${k}" aria-label="${esc(l)}">${o.map(([v, t]) => `<option value="${v}" ${s[k] == v ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
  page(`<div class="top"><h1>Ajustes</h1></div>
    <h2 class="sec">Home Assistant</h2><div>${set('Mostrar na barra lateral', 'Assis Files no menu à esquerda do Home Assistant', SYS?.sidebar == null ? '<small>indisponível</small>' : sw('side_', SYS.sidebar, 'Mostrar na barra lateral'))}${set('Verificar a configuração', 'Confere os arquivos YAML antes de reiniciar', '<button class="b s" data-a="check">Verificar</button>')}</div>
    <h2 class="sec">Ao salvar</h2><div>${set('Backup antes de salvar', 'Guarda a versão anterior no histórico do arquivo', sw('backup', s.backup, 'Backup antes de salvar'))}${set('Também copiar para a mesma pasta', 'Cria um arquivo .bak com data ao lado do original', sw('side', s.side, 'Cópia na mesma pasta'))}${set('Conferir mudanças antes', 'Mostra o que mudou e pede para confirmar', sw('review', s.review, 'Conferir mudanças antes'))}</div>
    <h2 class="sec">Histórico e lixeira</h2><div>${set('Versões por arquivo', '', sel('keep', 'Versões por arquivo', [[10, '10'], [50, '50'], [200, '200']]))}${set('Guardar versões por', '', sel('days', 'Guardar versões por', [[30, '30 dias'], [90, '90 dias'], [365, '1 ano'], [0, 'Sempre']]))}${set('Manter na lixeira por', '', sel('trash_days', 'Manter na lixeira por', [[1, '1 dia'], [7, '7 dias'], [30, '30 dias'], [90, '90 dias']]))}${set('Apagar todo o histórico', 'Não mexe nos arquivos nem no Git', '<button class="b s dan" data-a="clear">Apagar</button>')}</div>
    <h2 class="sec">Aparência</h2><div class="themes">${[['auto', 'Automático'], ['grafite', 'Grafite'], ['preto', 'Preto'], ['floresta', 'Floresta'], ['claro', 'Claro']].map(([k, n]) => `<button data-a="theme" data-i="${k}" data-theme="${k == 'auto' ? autoTheme() : k}" class="${s.theme == k ? 'on' : ''}" aria-pressed="${s.theme == k}"><span class="tok-propertyName">luz</span>: <span class="tok-string">"sala"</span><b>${n}</b></button>`).join('')}</div>
    <h2 class="sec">Tamanho, só neste aparelho</h2><div>${step('ui', 'Tela toda', 'Letras, botões, ícones e espaços', look('ui') + '%')}${step('text', 'Letras', 'Só os textos da tela', look('text') + '%')}${step('font', 'Letra do editor', '', fontSize() + ' px')}${set('Lista compacta', 'Mais itens na tela', sw('dense', dense(), 'Lista compacta'))}${set('Voltar ao tamanho padrão', '', '<button class="b s" data-a="reset">Restaurar</button>')}</div>
    <h2 class="sec">Exibição</h2><div>${set('Quebrar linhas longas', 'Só neste aparelho', sw('wrap', wrapOn(), 'Quebrar linhas longas'))}${set('Mostrar itens ocultos', 'Nomes que começam com ponto', sw('hidden', s.hidden, 'Mostrar itens ocultos'))}</div>
    <h2 class="sec">Google Drive</h2><div>${S.hasDrive ? set('Usar o Google Drive', 'Com a conta da integração do Home Assistant', sw('drive', s.drive, 'Usar o Google Drive')) : set('Integração não encontrada', 'Adicione a integração Google Drive no Home Assistant para usar aqui', '<a class="b s" target="_blank" rel="noopener" href="https://my.home-assistant.io/redirect/config_flow_start/?domain=google_drive">Adicionar</a>')}</div>
    <h2 class="sec">Mais</h2><div>${set('Atividade', 'Quem mudou o quê', '<button class="b s" data-a="log">Ver</button>')}${set('Lixeira', '', '<button class="b s" data-a="trash">Abrir</button>')}</div>
    <p class="note ct">Assis Files ${esc(S.version)} · <a target="_blank" rel="noopener" href="https://github.com/devmatheusassis/assis-files">GitHub</a><br>Desenvolvido por <a target="_blank" rel="noopener" href="https://www.linkedin.com/in/matheusdeassis">Matheus Henrique de Assis</a></p>`);
  const put = async o => { const r = await attempt(() => api('settings', o)); if (r) S.settings = r; again() }, flip = k => () => put({[k]: !S.settings[k]});
  const again = () => { const y = V.scrollTop; pSettings(); V.scrollTop = y };
  $$('select', V).forEach(e => e.onchange = () => put({[e.dataset.k]: +e.value}));
  act({
    side_: async () => { const r = await attempt(() => api('system', {sidebar: !SYS.sidebar})); if (r) { SYS = r; toast(r.sidebar ? 'Na barra lateral' : 'Fora da barra lateral') } again() }, check: checkHA, backup: () => toggleBackup().then(again), side: flip('side'), review: flip('review'),
    hidden: async () => { await put({hidden: !S.settings.hidden}); drawTree(); drawBrowse() }, drive: flip('drive'), wrap: () => { local.set('wrap', !wrapOn()); S.tabs.forEach(t => t.ed?.wrap(wrapOn())); again() },
    theme: async (b, i) => { await put({theme: i}); theme() }, 
    step: (b, i) => { const [k, d] = i.split(' '); if (k == 'font') setFont(+d); else { const [min, max] = LOOK[k]; local.set(k, Math.min(max, Math.max(min, look(k) + 5 * d))); applyLook() } again(); $(`[data-i="${i}"]`, V).focus({preventScroll: true}) },
    dense: () => { local.set('dense', !dense()); applyLook(); again() }, reset: () => { for (const k of ['ui', 'text', 'font', 'dense']) local.set(k, null); applyLook(); applyFont(); again(); toast('Tamanho padrão') }, trash: () => go({page: 'trash'}),
    clear: async () => { if (await ask('Apagar todo o histórico?', '<p>As versões guardadas de todos os arquivos serão apagadas. Os arquivos ficam como estão.</p>', 'Apagar', true) && await attempt(() => api('versions/clear'))) toast('Histórico apagado') },
    log: async () => { const d = await attempt(() => api('log')); if (d) sheet('Atividade', d.items.length ? `<div class="list">${d.items.map(x => `<div class="item"><span class="tx"><b class="wr">${esc(x.user || 'Alguém')} ${esc(x.act)}</b><small class="wr">${esc(x.path)} · ${when(x.time)}</small></span></div>`).join('')}</div>` : empty('clock', 'Nada por aqui ainda')) },
  });
  if (!SYS) { SYS = await api('system').catch(() => ({sidebar: null})); if (S.page == 'settings') again() }
}
