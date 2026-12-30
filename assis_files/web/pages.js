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
  page(`<div class="top"><h1>${L('Buscar', 'Search')}</h1></div><form class="sf"><input type="search" placeholder="${Q.content ? L('Texto dentro dos arquivos', 'Text inside files') : L('Nome, ou *.yaml', 'Name, or *.yaml')}" aria-label="${L('Procurar', 'Search')}" value="${esc(Q.q)}" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="search"><button class="b pri">${ic('search', 18)}<span>${L('Buscar', 'Search')}</span></button></form>
    <div class="seg"><button data-a="c" class="${Q.content ? 'on' : ''}">${L('No conteúdo', 'In contents')}</button><button data-a="n" class="${Q.content ? '' : 'on'}">${L('No nome', 'In names')}</button></div>
    <div class="sc"><label>${L('Em ', 'In ')}<select aria-label="${L('Pasta', 'Folder')}">${scopes.map(p => `<option value="${esc(p)}" ${p == Q.path ? 'selected' : ''}>${esc(disk(p))}</option>`).join('')}</select></label><button class="chip${Q.case ? ' on' : ''}" data-a="case" aria-pressed="${Q.case}">${L('Diferenciar maiúsculas', 'Match case')}</button></div><div id="res"></div>`);
  const inp = $('input', V);
  if (!coarse.matches) inp.focus();
  $('form', V).onsubmit = e => { e.preventDefault(); Q.q = inp.value; inp.blur(); search() };
  $('select', V).onchange = e => { Q.path = e.target.value; Q.q = inp.value; if (Q.q) search() };
  const mode = v => () => { Q.content = v; Q.q = inp.value; Q.r = null; pSearch({}); if (Q.q) search() };
  act({c: mode(true), n: mode(false), case: () => { Q.case = !Q.case; Q.q = inp.value; pSearch({}); if (Q.q) search() }, open: (b, i) => { const [f, l] = i.split(':'), x = Q.r.items[f]; x.dir ? go({dir: x.path}) : go({file: x.path, at: l ? [x.lines[l].n, x.lines[l].col] : null}) }});
  results();
}
async function search() {
  $('#res').innerHTML = `<div class="empty">${L('Procurando…', 'Searching…')}</div>`;
  Q.r = await attempt(() => api('search', {path: Q.path, q: Q.q, content: Q.content, case: Q.case, hidden: S.settings.hidden}));
  if (S.page == 'search') results();
}
function results() {
  const r = Q.r, e = $('#res');
  if (!r) { e.innerHTML = ''; return }
  const mark = t => { const i = Q.case ? t.indexOf(Q.q) : t.toLowerCase().indexOf(Q.q.toLowerCase()); return i < 0 ? esc(t) : esc(t.slice(0, i)) + `<mark>${esc(t.slice(i, i + Q.q.length))}</mark>` + esc(t.slice(i + Q.q.length)) };
  const n = r.items.length;
  e.innerHTML = n ? `<p class="note">${Q.content ? `${plural(r.hits, L('resultado', 'result'), L('resultados', 'results'))} ${L('em', 'in')} ${plural(n, L('arquivo', 'file'), L('arquivos', 'files'))}` : plural(n, 'item', L('itens', 'items'))}${r.partial ? L('. Há mais: refine a busca.', '. There are more: narrow your search.') : ''}</p>` + r.items.map((x, i) => `<div class="hit"><button data-a="open" data-i="${i}"><span class="fi c-${x.cat}">${ic(x.cat, 18)}</span><span><b>${Q.content ? esc(base(x.path)) : mark(base(x.path))}</b><small>${esc(disk(dirOf(x.path)))}</small></span></button>${(x.lines || []).map((l, k) => `<button class="ln" data-a="open" data-i="${i}:${k}"><i>${l.n}</i><code>${mark(l.text)}</code></button>`).join('')}</div>`).join('')
    : empty('search', L('Nada encontrado', 'Nothing found'), S.settings.hidden ? '' : L('Itens ocultos ficam de fora. Para incluir, mostre os ocultos na árvore de pastas.', 'Hidden items are left out. To include them, show hidden items in the folder tree.'));
}

// ---------- Git ----------
const G = {repo: null, on: new Set(), msg: ''};
const stTag = s => `<span class="tag ${{novo: 'g', apagado: 'l3', conflito: 'l3'}[s] || 'l2'}">${STATE()[s] || s}</span>`;
const STATE = () => ({novo: L('novo', 'new'), apagado: L('apagado', 'deleted'), conflito: L('conflito', 'conflict'), mudou: L('mudou', 'changed'), renomeado: L('renomeado', 'renamed')});
async function pGit(o = {}) {
  page(`<div class="top"><h1>${L('Controle de versão', 'Version control')}</h1></div><div class="empty">${L('Lendo…', 'Loading…')}</div>`);
  const want = o.repo || G.repo || S.dir || 'homeassistant';
  const {repos} = await attempt(() => api('git/repos', {path: want})) || {repos: []};
  if (S.page != 'git') return;
  G.repo = repos.filter(r => want == r || want.startsWith(r + '/')).sort((a, b) => b.length - a.length)[0] || (o.repo ? null : repos[0]);
  if (!G.repo) return gitStart(o.repo || 'homeassistant', repos);
  const d = await attempt(() => api('git/status', {repo: G.repo}));
  if (!d || S.page != 'git') return;
  G.d = d; G.on = new Set(d.changes.filter(c => !(c.warn?.level > 2 || c.warn?.secret)).map(c => c.path));
  drawGit(repos);
}
function gitStart(path, repos) {
  page(`<div class="top"><h1>${L('Controle de versão', 'Version control')}</h1></div>${empty('git', label(path) + L(' ainda não tem controle de versão', ' has no version control yet'), L('Com o Git, você grava pontos da configuração com uma descrição, vê o que mudou e volta quando quiser. Tudo fica no seu servidor.', 'With Git, you save snapshots of your configuration with a description, see what changed and go back whenever you want. Everything stays on your server.'), `<button class="b pri" data-a="init">${L('Começar nesta pasta', 'Start in this folder')}</button>`)}
    ${path == 'homeassistant' ? `<div class="wb info">${ic('shield')}<div>${L('Senhas (', 'Passwords (')}<code>secrets.yaml</code>${L('), dados internos, bancos e registros ficam de fora. Isso é definido no arquivo ', '), internal data, databases and logs are left out. This is set in the file ')}<code>.gitignore</code>.</div></div>` : ''}${repos.length ? `<h2 class="sec">${L('Pastas com controle de versão', 'Folders with version control')}</h2><div class="list">${repos.map(r => `<button class="item" data-a="repo" data-i="${esc(r)}"><span class="tx"><b>${esc(label(r))}</b><small>${esc(disk(r))}</small></span></button>`).join('')}</div>` : ''}`);
  act({init: async () => { if (await attempt(() => api('git/init', {path}))) { G.repo = path; pGit(); refresh() } }, repo: (b, i) => pGit({repo: i})});
}
function drawGit(repos) {
  const d = G.d, n = d.changes.length;
  const files = d.changes.map((c, i) => `<div class="item chg"><button class="ck${G.on.has(c.path) ? ' on' : ''}" role="checkbox" aria-checked="${G.on.has(c.path)}" data-a="tick" data-i="${i}" aria-label="${L('Incluir ', 'Include ')}${esc(c.path)}">${ic('check', 14)}</button><button class="tx" data-a="diff" data-i="${i}"><b>${esc(base(c.path.replace(/\/$/, '')))}</b><small>${stTag(c.st)}${c.warn?.level > 1 ? `<span class="tag l${c.warn.level}">${esc(c.warn.label)}</span>` : ''}${esc(dirOf(c.path.replace(/\/$/, '')) || '')}</small></button></div>`).join('');
  page(`<div class="top"><h1>${L('Controle de versão', 'Version control')}</h1><button class="ib" data-a="sync" aria-label="${L('Atualizar', 'Refresh')}">${ic('sync')}</button></div>
    ${repos.length > 1 ? `<label class="fl"><span>${L('Pasta', 'Folder')}</span><select>${repos.map(r => `<option ${r == G.repo ? 'selected' : ''} value="${esc(r)}">${esc(disk(r))}</option>`).join('')}</select></label>` : `<p class="note">${esc(disk(G.repo))}${d.branch ? ` · ${L('ramo', 'branch')} ${esc(d.branch)}` : ''}</p>`}
    ${n ? `<h2 class="sec">${plural(d.total, L('mudança', 'change'), L('mudanças', 'changes'))}${L(' desde a última gravação', ' since the last commit')}</h2><div class="list">${files}</div><textarea class="f" id="gm" rows="2" placeholder="${L('O que mudou? Ex.: nova automação da varanda', 'What changed? E.g. new porch automation')}" aria-label="${L('Descrição', 'Description')}">${esc(G.msg)}</textarea><button class="b pri wide" data-a="commit">${ic('check', 18)}${L('Gravar versão', 'Commit')}</button>`
      : `<div class="wb good">${ic('ok')}<div>${L('Nada mudou desde a última gravação.', 'Nothing changed since the last commit.')}</div></div>`}
    ${d.log.length ? `<h2 class="sec">${L('Gravações', 'Commits')}</h2><div class="list" id="gl">${logHtml(d.log)}</div>${d.log.length == 30 ? `<button class="b wide" data-a="more">${L('Mostrar mais', 'Show more')}</button>` : ''}` : ''}`);
  $('select', V)?.addEventListener('change', e => pGit({repo: e.target.value}));
  $('#gm')?.addEventListener('input', e => { G.msg = e.target.value });
  act({
    sync: () => pGit(), tick: (b, i) => { const p = d.changes[i].path; G.on.has(p) ? G.on.delete(p) : G.on.add(p); b.classList.toggle('on', G.on.has(p)); b.setAttribute('aria-checked', G.on.has(p)) },
    diff: async (b, i) => {
      const c = d.changes[i];
      if (c.path.endsWith('/')) return go({dir: G.repo + '/' + c.path.slice(0, -1)});
      const x = await attempt(() => api('git/diff', {repo: G.repo, path: c.path}));
      if (!x) return;
      const v = await diffSheet(c.path, base(c.path), x.before, x.after, [...(c.st == 'novo' ? [] : [['undo', L('Desfazer mudança', 'Undo change'), 'dan']]), ...(c.st == 'apagado' ? [] : [['open', L('Abrir', 'Open'), 'pri']])]);
      if (v == 'open') go({file: G.repo + '/' + c.path});
      if (v == 'undo' && await ask(L('Desfazer a mudança?', 'Undo the change?'), `<p><b>${esc(c.path)}</b>${L(' volta ao que estava na última gravação. A versão atual fica no histórico do arquivo.', ' goes back to the last commit. The current version is kept in the file history.')}</p>`, L('Desfazer', 'Undo'), true) && await attempt(() => api('git/restore', {repo: G.repo, path: c.path}))) { reopened(G.repo + '/' + c.path); pGit(); refresh() }
    },
    commit: async () => {
      const paths = d.changes.map(c => c.path).filter(p => G.on.has(p));
      const risky = d.changes.filter(c => G.on.has(c.path) && (c.warn?.level > 2 || c.warn?.secret));
      if (risky.length && !await ask(L('Incluir dados sensíveis?', 'Include sensitive data?'), cautions(risky.map(c => ({...c.warn, name: c.path}))) + `<p>${L('O histórico do Git guarda este conteúdo para sempre.', 'Git history keeps this content forever.')}</p>`, L('Incluir', 'Include'), true)) return;
      if (await attempt(() => api('git/commit', {repo: G.repo, paths, msg: G.msg}))) { G.msg = ''; toast(L('Versão gravada', 'Committed')); pGit() }
    },
    more: async b => { const m = await attempt(() => api('git/log', {repo: G.repo, skip: d.log.length})); if (!m) return; d.log.push(...m.log); $('#gl').innerHTML = logHtml(d.log); if (m.log.length < 30) b.remove() },
    show: async (b, i) => {
      const c = d.log[i], f = await attempt(() => api('git/show', {repo: G.repo, commit: c.id}));
      if (!f) return;
      const s = sheet(c.msg, `<p class="note">${when(c.time)} · ${esc(c.user)} · <code>${c.id.slice(0, 7)}</code></p><div class="list">${f.files.map((x, k) => `<button class="item" data-k="${k}"><span class="tx"><b>${esc(base(x.path))}</b><small>${stTag(x.st)}${esc(dirOf(x.path))}</small></span>${ic('right', 18)}</button>`).join('')}</div>`);
      $$('[data-k]', s).forEach(e => e.onclick = async () => {
        const x = f.files[e.dataset.k], y = await attempt(() => api('git/diff', {repo: G.repo, path: x.path, commit: c.id}));
        if (y && await diffSheet(x.path, base(x.path), y.before, y.after, x.st == 'apagado' ? [] : [[null, L('Voltar', 'Back')], [true, L('Restaurar esta versão', 'Restore this version'), 'pri']]) && await ask(L('Restaurar?', 'Restore?'), `<p><b>${esc(x.path)}</b>${L(' volta a ser como nesta gravação. A versão atual fica no histórico do arquivo.', ' goes back to how it was in this commit. The current version is kept in the file history.')}</p>`, L('Restaurar', 'Restore')) && await attempt(() => api('git/restore', {repo: G.repo, path: x.path, commit: c.id}))) { s.close(); reopened(G.repo + '/' + x.path); toast(L('Restaurado', 'Restored')); pGit(); refresh() }
      });
    },
  });
}
const logHtml = l => l.map((c, i) => `<button class="item" data-a="show" data-i="${i}"><span class="av">${ic('git', 18)}</span><span class="tx"><b>${esc(c.msg)}</b><small>${when(c.time)} · ${esc(c.user)}</small></span>${ic('right', 18)}</button>`).join('');
const reopened = p => { const t = S.tabs.find(t => t.path == p); if (t?.ed) reload(t) };

// ---------- Google Drive ----------
const R = {stack: [], acc: null};
async function pDrive() {
  page(`<div class="top"><h1>Google Drive</h1></div><div class="empty">${L('Lendo…', 'Loading…')}</div>`);
  const here = R.stack.at(-1);
  let d;
  try { d = await api('drive', {acc: R.acc, folder: here?.id}) }
  catch (e) { if (S.page != 'drive') return; page(`<div class="top"><h1>Google Drive</h1></div>${empty('cloud', L('O Google Drive não abriu', 'Google Drive didn’t open'), e.message, `<button class="b" data-a="sync">${L('Tentar de novo', 'Try again')}</button>`)}`); return act({sync: () => { R.stack = []; pDrive() }}) }
  if (S.page != 'drive') return;
  if (!d.found) { page(`<div class="top"><h1>Google Drive</h1></div>${empty('cloud', L('Falta a integração Google Drive', 'The Google Drive integration is missing'), L('Adicione a integração Google Drive no Home Assistant e volte aqui. O Assis Files usa a mesma conta.', 'Add the Google Drive integration in Home Assistant and come back. Assis Files uses the same account.'), `<a class="b pri" target="_blank" rel="noopener" href="https://my.home-assistant.io/redirect/config_flow_start/?domain=google_drive">${L('Adicionar a integração', 'Add the integration')}</a>`)}`); return act({}) }
  if (!d.on) {
    page(`<div class="top"><h1>Google Drive</h1></div>${empty('cloud', L('Usar o Google Drive aqui?', 'Use Google Drive here?'), L('O Home Assistant já está conectado a uma conta. O Assis Files pode usar a mesma autorização para enviar e trazer arquivos.', 'Home Assistant is already connected to an account. Assis Files can use the same authorization to send and get files.'), `<button class="b pri" data-a="on">${L('Ligar', 'Turn on')}</button>`)}<div class="wb info">${ic('info')}<div>${L('O Google só mostra os arquivos enviados pelo próprio Home Assistant e pelo Assis Files. O resto do seu Drive não aparece aqui.', 'Google only shows files sent by Home Assistant itself and by Assis Files. The rest of your Drive doesn’t appear here.')}</div></div>`);
    return act({on: async () => { const s = await attempt(() => api('settings', {drive: true})); if (s) { S.settings = s; pDrive() } }});
  }
  R.acc = d.acc; R.d = d;
  const items = d.items.filter(i => !i.native).sort((a, b) => b.dir - a.dir || cmp(a.name, b.name));
  page(`<div class="top"><h1>Google Drive</h1><button class="ib" data-a="sync" aria-label="${L('Atualizar', 'Refresh')}">${ic('sync')}</button></div>
    ${d.accounts.length > 1 ? `<label class="fl"><span>${L('Conta', 'Account')}</span><select>${d.accounts.map(a => `<option value="${esc(a.id)}" ${a.id == d.acc ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>` : ''}
    <div class="crumbs"><button data-a="up" data-i="0">${ic('cloud', 18)}&nbsp;${esc(d.accounts.find(a => a.id == d.acc).name)}</button>${R.stack.map((f, i) => `<i>${ic('right', 13)}</i><button data-a="up" data-i="${i + 1}">${esc(f.name)}</button>`).join('')}</div>
    ${items.length ? `<div class="list">${items.map((x, i) => `<div class="item"><button class="tx rw" data-a="${x.dir ? 'in' : 'opt'}" data-i="${i}"><span class="fi c-${x.cat}">${ic(x.cat, 22)}</span><span class="nm"><b>${esc(x.name)}</b><small>${x.ha ? `<span class="tag l1">${L('Do Home Assistant', 'From Home Assistant')}</span>` : ''}${x.dir ? L('Pasta', 'Folder') : size(x.size)}${x.time ? ' · ' + when(Date.parse(x.time) / 1000) : ''}</small></span></button><button class="ib" data-a="opt" data-i="${i}" aria-label="${L('Opções de ', 'Options for ')}${esc(x.name)}">${ic('dots', 18)}</button></div>`).join('')}</div>` : empty('cloud', L('Nada aqui ainda', 'Nothing here yet'), L('Para enviar, abra uma pasta em Arquivos e escolha “Enviar ao Google Drive” nas opções do item.', 'To send something, open a folder in Files and choose “Send to Google Drive” in the item’s options.'))}
    <p class="note">${d.quota ? `${size(d.quota.used)}${d.quota.total ? ` ${L('de', 'of')} ` + size(d.quota.total) : ''} ${L('em uso', 'in use')}. ` : ''}${L('Aqui aparecem só os arquivos enviados pelo Home Assistant e pelo Assis Files.', 'Only files sent by Home Assistant and Assis Files appear here.')}</p>`);
  $('select', V)?.addEventListener('change', e => { R.acc = e.target.value; R.stack = []; pDrive() });
  const del = async x => { if (await ask(L('Excluir do Google Drive?', 'Delete from Google Drive?'), `<p><b>${esc(x.name)}</b>${L(' vai para a lixeira do Google Drive.', ' goes to the Google Drive trash.')}</p>`, L('Excluir', 'Delete'), true) && await attempt(() => api('drive/trash', {acc: d.acc, id: x.id}))) { toast(L('Excluído do Drive', 'Deleted from Drive')); pDrive() } };
  act({
    sync: () => pDrive(), up: (b, i) => { R.stack = R.stack.slice(0, +i); pDrive() }, in: (b, i) => { R.stack.push({id: items[i].id, name: items[i].name}); pDrive() },
    opt: (b, i) => { const x = items[i]; menu([x.dir && {i: 'folder', t: L('Abrir', 'Open'), go: () => { R.stack.push({id: x.id, name: x.name}); pDrive() }}, !x.dir && {i: 'down', t: L('Trazer para o Home Assistant', 'Copy to Home Assistant'), s: L('Escolha a pasta', 'Choose the folder'), go: () => fromDrive(x)}, !x.ha && {i: 'trash', t: L('Excluir do Drive', 'Delete from Drive'), dan: true, go: () => del(x)}, x.dir && x.ha && {i: 'info', t: L('Sobre esta pasta', 'About this folder'), go: () => sheet(L('Pasta de backups', 'Backups folder'), `<p>${L('O Home Assistant guarda os backups automáticos aqui. Para apagar, use a tela de backups dele.', 'Home Assistant keeps its automatic backups here. To delete them, use its backups page.')}</p>`)}], b, x.name) },
  });
}
/** Escolhe uma pasta do Home Assistant. */
function pickDir(title, start, yes) {
  return new Promise(res => {
    let dir = start, v = null;
    const s = sheet(title, '<div class="pd"></div>', `<button class="b grow" data-n>${L('Cancelar', 'Cancel')}</button><button class="b pri grow" data-y>${esc(yes)}</button>`, {onclose: () => res(v)});
    const draw = async () => {
      const l = dir ? sorted(visible(await load(dir).catch(() => []))).filter(i => i.dir) : S.roots.map(r => ({name: r.path}));
      const parts = dir ? dir.split('/') : [];
      $('.pd', s).innerHTML = `<div class="crumbs"><button data-p="">${ic('home', 18)}</button>${parts.map((n, i) => `<i>${ic('right', 13)}</i><button data-p="${esc(parts.slice(0, i + 1).join('/'))}">${esc(n)}</button>`).join('')}</div><div class="list">${l.map(i => `<button class="item" data-p="${esc(dir ? dir + '/' + i.name : i.name)}"><span class="fi c-pasta">${ic('folder', 20)}</span><span class="tx"><b>${esc(i.name)}</b></span></button>`).join('') || `<p class="note">${L('Sem pastas aqui dentro.', 'No folders in here.')}</p>`}</div>`;
      $('[data-y]', s).disabled = !dir;
      $$('[data-p]', s).forEach(b => b.onclick = () => { dir = b.dataset.p; draw() });
    };
    $('[data-n]', s).onclick = s.close; $('[data-y]', s).onclick = () => { v = dir; s.close() };
    draw();
  });
}
async function fromDrive(x, dest, mode = 'ask') {
  dest ||= await pickDir(L('Trazer para qual pasta?', 'Copy to which folder?'), S.dir || 'share', L('Trazer para cá', 'Copy here'));
  if (!dest) return;
  try { const d = await api('drive/get', {acc: R.acc, id: x.id, dest, mode}); D.delete(dest); toast(L('Salvo em ', 'Saved to ') + disk(d.path)) }
  catch (e) { if (e.need == 'conflict') { const m = await clash(e); if (m) return fromDrive(x, dest, m) } else toast(e.message, e.need != 'cancelled') }
}
async function toDrive(l) {
  if (!S.settings.drive) return go({page: 'drive'});
  if (l.some(i => i.level > 1) && !await ask(L('Enviar ao Google Drive?', 'Send to Google Drive?'), `<p>${names(l)}</p>${cautions(l)}<p>${L('O conteúdo vai sair do seu servidor.', 'The content will leave your server.')}</p>`, L('Enviar', 'Send'), true)) return;
  unpick(); drawBrowse();
  if (await attempt(() => api('drive/send', {acc: R.acc, paths: l.map(i => i.path)}))) toast(L('Enviado para a pasta Assis Files, no Google Drive', 'Sent to the Assis Files folder in Google Drive'));
}

// ---------- lixeira ----------
async function pTrash() {
  page(`<div class="top"><h1>${L('Lixeira', 'Trash')}</h1></div>`);
  const d = await attempt(() => api('trash'));
  if (!d || S.page != 'trash') return;
  page(`<div class="top"><h1>${L('Lixeira', 'Trash')}</h1>${d.items.length ? `<button class="b dan" data-a="all">${L('Esvaziar', 'Empty')}</button>` : ''}</div><p class="note">${L('Os itens somem sozinhos depois de ', 'Items are removed automatically after ')}${plural(d.days, L('dia', 'day'), L('dias', 'days'))}.${d.items.length ? ` ${L('Ocupando', 'Using')} ${size(d.items.reduce((a, i) => a + i.size, 0))}.` : ''}</p>
    ${d.items.length ? `<div class="list">${d.items.map((x, i) => `<div class="item"><span class="fi c-${x.cat}">${ic(x.cat, 22)}</span><span class="tx"><b>${esc(x.name)}</b><small>${esc(disk(dirOf(x.path)))} · ${when(x.time)}${x.user ? ' · ' + esc(x.user) : ''} · ${size(x.size)}</small></span><button class="b s" data-a="back" data-i="${i}">${L('Recuperar', 'Recover')}</button><button class="ib dan" data-a="del" data-i="${i}" aria-label="${L('Apagar ', 'Delete ')}${esc(x.name)} de vez">${ic('trash', 18)}</button></div>`).join('')}</div>` : empty('trash', L('A lixeira está vazia', 'The trash is empty'))}`);
  act({
    back: async (b, i) => { const r = await attempt(() => api('trash/restore', {id: d.items[i].id})); if (r) { toast(L('Recuperado em ', 'Recovered to ') + disk(r.path)); pTrash(); refresh() } },
    del: async (b, i) => { if (await ask(L('Apagar de vez?', 'Delete permanently?'), `<p><b>${esc(d.items[i].name)}</b>${L(' não poderá ser recuperado.', ' can’t be recovered.')}</p>`, L('Apagar de vez', 'Delete permanently'), true) && await attempt(() => api('trash/purge', {id: d.items[i].id}))) pTrash() },
    all: async () => { if (await ask(L('Esvaziar a lixeira?', 'Empty the trash?'), `<p>${plural(d.items.length, L('item será apagado', 'item will be deleted'), L('itens serão apagados', 'items will be deleted'))}${L(' de vez.', ' permanently.')}</p>`, L('Esvaziar', 'Empty'), true) && await attempt(() => api('trash/purge', {all: true}))) pTrash() },
  });
}

// ---------- ajustes ----------
let SYS = null;
const step = (k, t, s, v) => set(t, s, `<button class="ib" data-a="step" data-i="${k} -1" aria-label="${t}: ${L('diminuir', 'smaller')}">−</button><b class="val">${v}</b><button class="ib" data-a="step" data-i="${k} 1" aria-label="${t}: ${L('aumentar', 'larger')}">+</button>`);
async function pSettings() {
  const s = S.settings, sel = (k, l, o) => `<select data-k="${k}" aria-label="${esc(l)}">${o.map(([v, t]) => `<option value="${v}" ${s[k] == v ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
  page(`<div class="top"><h1>${L('Ajustes', 'Settings')}</h1></div>
    <div>${set(L('Idioma', 'Language'), 'Language · Idioma', `<select data-lang aria-label="Language">${[['en', 'English'], ['pt', 'Português (Brasil)']].map(([v, t]) => `<option value="${v}" ${LANG == v ? 'selected' : ''}>${t}</option>`).join('')}</select>`)}</div>
    <h2 class="sec">Home Assistant</h2><div>${set(L('Mostrar na barra lateral', 'Show in sidebar'), L('Assis Files no menu à esquerda do Home Assistant', 'Assis Files in the menu on the left of Home Assistant'), SYS?.sidebar == null ? `<small>${L('indisponível', 'unavailable')}</small>` : sw('side_', SYS.sidebar, L('Mostrar na barra lateral', 'Show in sidebar')))}${set(L('Verificar a configuração', 'Check configuration'), L('Confere os arquivos YAML antes de reiniciar', 'Checks the YAML files before a restart'), `<button class="b s" data-a="check">${L('Verificar', 'Check')}</button>`)}</div>
    <h2 class="sec">${L('Segurança', 'Security')}</h2><div>${set(L('Proteção contra acesso total', 'Full access protection'), L('Só a pasta homeassistant fica acessível, e o que ele precisa para funcionar não pode ser excluído', 'Only the homeassistant folder is accessible, and what it needs to work can’t be deleted'), sw('protect', s.protect, L('Proteção contra acesso total', 'Full access protection')))}</div>
    <h2 class="sec">${L('Ao salvar', 'When saving')}</h2><div>${set(L('Backup antes de salvar', 'Back up before saving'), L('Guarda a versão anterior no histórico do arquivo', 'Keeps the previous version in the file history'), sw('backup', s.backup, L('Backup antes de salvar', 'Back up before saving')))}${set(L('Também copiar para a mesma pasta', 'Also copy to the same folder'), L('Cria um arquivo .bak com data ao lado do original', 'Creates a dated .bak file next to the original'), sw('side', s.side, L('Cópia na mesma pasta', 'Copy in the same folder')))}${set(L('Conferir mudanças antes', 'Review changes first'), L('Mostra o que mudou e pede para confirmar', 'Shows what changed and asks you to confirm'), sw('review', s.review, L('Conferir mudanças antes', 'Review changes first')))}</div>
    <h2 class="sec">${L('Histórico e lixeira', 'History and trash')}</h2><div>${set(L('Versões por arquivo', 'Versions per file'), '', sel('keep', L('Versões por arquivo', 'Versions per file'), [[10, '10'], [50, '50'], [200, '200']]))}${set(L('Guardar versões por', 'Keep versions for'), '', sel('days', L('Guardar versões por', 'Keep versions for'), [[30, L('30 dias', '30 days')], [90, L('90 dias', '90 days')], [365, L('1 ano', '1 year')], [0, L('Sempre', 'Forever')]]))}${set(L('Manter na lixeira por', 'Keep in trash for'), '', sel('trash_days', L('Manter na lixeira por', 'Keep in trash for'), [[1, L('1 dia', '1 day')], [7, L('7 dias', '7 days')], [30, L('30 dias', '30 days')], [90, L('90 dias', '90 days')]]))}${set(L('Apagar todo o histórico', 'Delete all history'), L('Não mexe nos arquivos nem no Git', 'Doesn’t touch your files or Git'), `<button class="b s dan" data-a="clear">${L('Apagar', 'Delete')}</button>`)}</div>
    <h2 class="sec">${L('Aparência', 'Appearance')}</h2><div class="themes">${[['auto', L('Automático', 'Automatic')], ['grafite', L('Grafite', 'Graphite')], ['preto', L('Preto', 'Black')], ['floresta', L('Floresta', 'Forest')], ['claro', L('Claro', 'Light')]].map(([k, n]) => `<button data-a="theme" data-i="${k}" data-theme="${k == 'auto' ? autoTheme() : k}" class="${s.theme == k ? 'on' : ''}" aria-pressed="${s.theme == k}"><span class="tok-propertyName">luz</span>: <span class="tok-string">"sala"</span><b>${n}</b></button>`).join('')}</div>
    <h2 class="sec">${L('Tamanho, só neste aparelho', 'Size, only on this device')}</h2><div>${step('ui', L('Tela toda', 'Whole screen'), L('Letras, botões, ícones e espaços', 'Text, buttons, icons and spacing'), look('ui') + '%')}${step('text', L('Letras', 'Text'), L('Só os textos da tela', 'Only the text on screen'), look('text') + '%')}${step('font', L('Letra do editor', 'Editor text'), '', fontSize() + ' px')}${set(L('Lista compacta', 'Compact list'), L('Mais itens na tela', 'More items on screen'), sw('dense', dense(), L('Lista compacta', 'Compact list')))}${set(L('Voltar ao tamanho padrão', 'Back to default size'), '', `<button class="b s" data-a="reset">${L('Restaurar', 'Reset')}</button>`)}</div>
    <h2 class="sec">${L('Exibição', 'Display')}</h2><div>${set(L('Quebrar linhas longas', 'Wrap long lines'), L('Só neste aparelho', 'Only on this device'), sw('wrap', wrapOn(), L('Quebrar linhas longas', 'Wrap long lines')))}${set(L('Mostrar itens ocultos', 'Show hidden items'), L('Nomes que começam com ponto', 'Names starting with a dot'), sw('hidden', s.hidden, L('Mostrar itens ocultos', 'Show hidden items')))}</div>
    <h2 class="sec">Google Drive</h2><div>${S.hasDrive ? set(L('Usar o Google Drive', 'Use Google Drive'), L('Com a conta da integração do Home Assistant', 'With the account from the Home Assistant integration'), sw('drive', s.drive, L('Usar o Google Drive', 'Use Google Drive'))) : set(L('Integração não encontrada', 'Integration not found'), L('Adicione a integração Google Drive no Home Assistant para usar aqui', 'Add the Google Drive integration in Home Assistant to use it here'), `<a class="b s" target="_blank" rel="noopener" href="https://my.home-assistant.io/redirect/config_flow_start/?domain=google_drive">${L('Adicionar', 'Add')}</a>`)}</div>
    <h2 class="sec">${L('Mais', 'More')}</h2><div>${set(L('Atividade', 'Activity'), L('Quem mudou o quê', 'Who changed what'), `<button class="b s" data-a="log">${L('Ver', 'View')}</button>`)}${set(L('Lixeira', 'Trash'), '', `<button class="b s" data-a="trash">${L('Abrir', 'Open')}</button>`)}</div>
    <p class="note ct">Assis Files ${esc(S.version)} · <a target="_blank" rel="noopener" href="https://github.com/devmatheusassis/assis-files">GitHub</a><br>${L('Desenvolvido por ', 'Developed by ')}<a target="_blank" rel="noopener" href="https://www.linkedin.com/in/matheusdeassis">Matheus Henrique de Assis</a></p>`);
  const put = async o => { const r = await attempt(() => api('settings', o)); if (r) S.settings = r; again() }, flip = k => () => put({[k]: !S.settings[k]});
  const again = () => { const y = V.scrollTop; pSettings(); V.scrollTop = y };
  $$('select[data-k]', V).forEach(e => e.onchange = () => put({[e.dataset.k]: +e.value}));
  // mudanças que valem para a tela toda: grava e abre a página de novo
  const busy = () => S.tabs.some(t => t.dirty) && (toast(L('Salve ou feche os arquivos abertos antes', 'Save or close the open files first'), true), true);
  const restart = async o => { const r = await attempt(() => api('settings', o)); if (!r) return again(); local.set('lang', r.lang); local.set('page', 'settings'); location.reload() };
  $('[data-lang]', V).onchange = e => busy() ? again() : restart({lang: e.target.value});
  act({
    side_: async () => { const r = await attempt(() => api('system', {sidebar: !SYS.sidebar})); if (r) { SYS = r; toast(r.sidebar ? L('Na barra lateral', 'Added to the sidebar') : L('Fora da barra lateral', 'Removed from the sidebar')) } again() }, check: checkHA, backup: () => toggleBackup().then(again), side: flip('side'), review: flip('review'),
    protect: async () => {
      if (busy()) return;
      if (!s.protect) return restart({protect: true});
      if (await ask(L('Desligar a proteção?', 'Turn off protection?'), `${warnBox({level: 3, label: L('Cuidado.', 'Careful.'), msg: L('O Assis Files passa a abrir também apps, dados dos apps, backups, certificados, mídia e a pasta compartilhada.', 'Assis Files will also open apps, app data, backups, certificates, media and the shared folder.')})}<p>${L('Arquivos que o Home Assistant precisa para funcionar poderão ser excluídos, movidos e renomeados. Um erro pode impedir que ele inicie. Vale para todos que usam o app.', 'Files Home Assistant needs to work can then be deleted, moved and renamed. A mistake can stop it from starting. This applies to everyone who uses the app.')}</p>`, L('Desligar', 'Turn off'), true)) restart({protect: false, confirm: true});
    },
    hidden: async () => { await put({hidden: !S.settings.hidden}); drawTree(); drawBrowse() }, drive: flip('drive'), wrap: () => { local.set('wrap', !wrapOn()); S.tabs.forEach(t => t.ed?.wrap(wrapOn())); again() },
    theme: async (b, i) => { await put({theme: i}); theme() }, 
    step: (b, i) => { const [k, d] = i.split(' '); if (k == 'font') setFont(+d); else { const [min, max] = LOOK[k]; local.set(k, Math.min(max, Math.max(min, look(k) + 5 * d))); applyLook() } again(); $(`[data-i="${i}"]`, V).focus({preventScroll: true}) },
    dense: () => { local.set('dense', !dense()); applyLook(); again() }, reset: () => { for (const k of ['ui', 'text', 'font', 'dense']) local.set(k, null); applyLook(); applyFont(); again(); toast(L('Tamanho padrão', 'Default size')) }, trash: () => go({page: 'trash'}),
    clear: async () => { if (await ask(L('Apagar todo o histórico?', 'Delete all history?'), `<p>${L('As versões guardadas de todos os arquivos serão apagadas. Os arquivos ficam como estão.', 'The saved versions of every file will be deleted. The files stay as they are.')}</p>`, L('Apagar', 'Delete'), true) && await attempt(() => api('versions/clear'))) toast(L('Histórico apagado', 'History deleted')) },
    log: async () => { const d = await attempt(() => api('log')); if (d) sheet(L('Atividade', 'Activity'), d.items.length ? `<div class="list">${d.items.map(x => `<div class="item"><span class="tx"><b class="wr">${esc(x.user || L('Alguém', 'Someone'))} ${esc(x.act)}</b><small class="wr">${esc(x.path)} · ${when(x.time)}</small></span></div>`).join('')}</div>` : empty('clock', L('Nada por aqui ainda', 'Nothing here yet'))) },
  });
  if (!SYS) { SYS = await api('system').catch(() => ({sidebar: null})); if (S.page == 'settings') again() }
}
