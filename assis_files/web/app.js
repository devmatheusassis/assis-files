'use strict';
// Navegação, atalhos e início.
const PAGES = {search: pSearch, git: pGit, drive: pDrive, trash: pTrash, settings: pSettings};
const autoTheme = () => matchMedia('(prefers-color-scheme:light)').matches ? 'claro' : 'grafite';
const theme = () => { document.documentElement.dataset.theme = S.settings.theme == 'auto' ? autoTheme() : S.settings.theme || 'grafite' };

function drawNav() {
  const cur = S.page || 'files';
  $('#nav').innerHTML = `<button class="brand" data-p="home" aria-label="${L('Início do Assis Files', 'Assis Files home')}"><img src="icon.svg" width="34" height="34" alt=""></button>` + [['files', 'folder', L('Arquivos', 'Files')], ['search', 'search', L('Buscar', 'Search')], ['git', 'git', L('Versões', 'Versions')], S.hasDrive && ['drive', 'cloud', 'Drive'], ['trash', 'trash', L('Lixeira', 'Trash')], ['settings', 'gear', L('Ajustes', 'Settings')]].filter(Boolean)
    .map(([k, i, n]) => `<button data-p="${k}" class="n-${k}${k == cur ? ' on' : ''}" ${k == cur ? 'aria-current="page"' : ''}>${ic(i, 21)}<span>${n}</span></button>`).join('');
}
$('#nav').onclick = e => {
  const p = e.target.closest('[data-p]')?.dataset.p;
  if (!p) return;
  if (p == 'home') return go({dir: ''});
  if (p == 'files') return go(S.page && S.tab ? {file: S.tab} : {dir: S.dir});
  go({page: p});
};

const nav = {at: history.state?.i || 0, top: history.state?.i || 0};  // posição no histórico, para os botões voltar e avançar
/** Muda de tela: {dir}, {file, at} ou {page}. Fica no histórico do navegador, para o botão voltar funcionar. */
async function go(o, quiet) {
  const st = {dir: o.dir ?? (o.file ? S.dir || dirOf(o.file) : S.dir), file: o.file || (o.page ? S.tab : null), page: o.page || null};
  const now = history.state;
  if (!quiet && now && (now.dir != st.dir || now.file != st.file || now.page != st.page)) { nav.top = ++nav.at; history.pushState({...st, i: nav.at}, '') } else history.replaceState({...st, i: nav.at}, '');
  await show(st, o);
}
async function show(st, o = {}) {
  const changed = st.dir != S.dir;
  S.dir = st.dir; S.tab = st.file; S.page = st.page;
  if (changed) { unpick(); S.filter = ''; local.set('dir', S.dir) }
  drawer(false);
  drawNav();
  $('#v-files').hidden = !!S.page; $('#v-page').hidden = !S.page;
  document.body.classList.toggle('editing', !S.page && !!S.tab);
  if (S.page) { V.scrollTop = 0; V.onclick = null; return PAGES[S.page](o) }
  $('#browse').hidden = !!S.tab; $('#docs').hidden = !S.tab;
  drawTabs();
  if (S.tab) { narrow.matches ? drawTree() : reveal(S.tab); return showDoc(S.tab, o.at) }
  drawBrowse(); drawTree();
  if (S.dir && !narrow.matches) reveal(S.dir);
  if (S.dir) {
    const d = S.dir;
    try { await load(d, !changed || !D.has(d)) } catch (e) { toast(e.message, true); return go({dir: dirOf(d)}, true) }
    if (S.dir == d && !S.tab && !S.page) { drawBrowse(); drawTree() }
  }
}
addEventListener('popstate', e => {
  const l = $('#layer').lastElementChild;
  if (l?.close) { nav.top = nav.at; history.pushState({dir: S.dir, file: S.tab, page: S.page, i: nav.at}, ''); return l.close() }
  nav.at = e.state?.i || 0;
  if (e.state) show(e.state.file && !S.tabs.some(t => t.path == e.state.file) ? {...e.state, file: null} : e.state);
});

addEventListener('keydown', e => {
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), typing = e.target.closest('input,textarea,select,.cm-editor');
  if ($('#layer').children.length) return;
  if (mod && k == 's') { if (!e.defaultPrevented && S.tab && !S.page) save(tab()); return e.preventDefault() }
  if (mod && k == 'p') { e.preventDefault(); Q.content = false; return go({page: 'search'}) }
  if (mod && e.shiftKey && k == 'f') { e.preventDefault(); Q.content = true; return go({page: 'search'}) }
  if (mod && k == 'l') { const a = $$('.addr:not(.on)').find(x => x.offsetParent); if (a) { e.preventDefault(); typePath(a) } return }
  if (e.altKey && e.key == 'ArrowUp' && !typing && !S.page && (S.tab || S.dir)) { e.preventDefault(); return go({dir: S.tab ? dirOf(S.tab) : dirOf(S.dir)}) }
  if (typing || S.page || S.tab || !S.dir) return;
  const l = chosen();
  if (mod && k == 'a') { e.preventDefault(); actions.all() }
  else if (mod && k == 'v' && S.clip) { e.preventDefault(); paste() }
  else if (e.key == 'Escape' && (l.length || S.picking)) actions.none();
  else if (e.key == 'Backspace' && S.dir) { e.preventDefault(); go({dir: dirOf(S.dir)}) }
  else if (!l.length) return;
  else if (mod && k == 'c') { e.preventDefault(); clip(l, false) }
  else if (mod && k == 'x') { e.preventDefault(); clip(l, true) }
  else if (e.key == 'Delete') remove(l);
  else if (e.key == 'F2' && l.length == 1) rename(l[0]);
  else if (e.key == 'Enter' && l.length == 1 && !e.target.closest('button')) go(l[0].dir ? {dir: l[0].path} : {file: l[0].path});
});
addEventListener('beforeunload', e => { if (S.tabs.some(t => t.dirty)) e.preventDefault() });
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.tab && !S.page && tab()) stale(tab()) });
matchMedia('(prefers-color-scheme:light)').addEventListener('change', theme);
narrow.addEventListener('change', () => { applyLook(); drawNav(); drawTree(); if (!S.page && !S.tab) drawBrowse() });
const touch = () => document.body.classList.toggle('touch', coarse.matches);
coarse.addEventListener('change', touch);
// no celular, o teclado aberto esconde a navegação para sobrar espaço
// só volta depois do toque: se a tela mudasse no meio dele, o clique se perderia
const writing = e => coarse.matches && !!e?.closest?.('.cm-editor');
document.addEventListener('focusin', e => { if (writing(e.target)) document.body.classList.add('typing') });
document.addEventListener('focusout', () => setTimeout(() => { if (!writing(document.activeElement)) document.body.classList.remove('typing') }, 300));
// fechar o teclado pelo botão do aparelho não tira o foco do editor
let tall = innerHeight;
addEventListener('resize', () => { const d = innerHeight - tall; if (Math.abs(d) > 120) document.body.classList.toggle('typing', d < 0 && writing(document.activeElement)); tall = innerHeight });

(async () => {
  setLang(LANG); touch(); applyLook(); applyFont();
  try {
    const d = await api('state');
    Object.assign(S, {settings: d.settings, favs: d.favs, roots: d.roots, version: d.version, hasDrive: d.drive, packs: d.packs, chunk: d.chunk});
  } catch (e) {
    document.body.innerHTML = `<div class="empty" style="margin:auto">${ic('bad', 38)}<b>${L('Não foi possível abrir', 'Couldn’t open')}</b>${esc(e.message)}<div><button class="b pri">${L('Tentar de novo', 'Try again')}</button></div></div>`;
    $('button').onclick = () => location.reload();
    return;
  }
  setLang(S.settings.lang); theme();
  S.tabs = local.get('tabs', []).filter(p => typeof p == 'string').map(path => ({path}));
  const dir = local.get('dir', '');
  for (const p of open) if (!S.roots.some(r => r.path == p.split('/')[0])) open.delete(p);
  Promise.all([...open].map(p => load(p).catch(() => {}))).then(drawTree);
  await go({dir: S.roots.some(r => r.path == dir.split('/')[0]) ? dir : ''}, true);
  if (local.get('page') == 'settings') { local.set('page', null); go({page: 'settings'}) }
  if (!local.get('sidebar_asked', false)) {
    SYS = await api('system').catch(() => ({sidebar: null}));
    local.set('sidebar_asked', true);
    if (SYS.sidebar === false && await ask(L('Pôr na barra lateral?', 'Add to the sidebar?'), `<p>${L('O Assis Files pode ficar no menu à esquerda do Home Assistant, para abrir com um toque. Só administradores veem.', 'Assis Files can sit in the menu on the left of Home Assistant, one tap away. Only administrators see it.')}</p>`, L('Mostrar na barra lateral', 'Show in sidebar'))) { const r = await attempt(() => api('system', {sidebar: true})); if (r) { SYS = r; toast(L('Na barra lateral', 'Added to the sidebar')) } }
  }
})();
