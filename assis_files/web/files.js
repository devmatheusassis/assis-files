'use strict';
// Pastas: árvore, lista, seleção e tudo o que se faz com os itens.
const S = {settings: {}, favs: [], roots: [], dir: '', tab: null, tabs: [], page: null, sel: new Set(), clip: null, picking: false, last: null, filter: ''};
const D = new Map();                               // pasta -> itens já lidos
const open = new Set(local.get('open', []));       // pastas abertas na árvore
const label = base;
const disk = p => '/' + p;
const pathOf = i => S.dir + '/' + i.name;
const visible = l => S.settings.hidden ? l : l.filter(i => i.name[0] != '.');
const sorting = () => local.get('sort', ['name', 1]);
const cmp = new Intl.Collator('pt-BR', {numeric: true, sensitivity: 'base'}).compare;
function sorted(l, [k, d] = sorting()) {
  return [...l].sort((a, b) => b.dir - a.dir || d * (k == 'name' ? 0 : a[k] - b[k]) || (k == 'name' ? d : 1) * cmp(a.name, b.name));
}

async function load(p, force) {
  if (!force && D.has(p)) return D.get(p);
  try { const d = await api('list', {path: p}); D.set(p, d.items); return d.items }
  catch (e) { D.delete(p); if (open.delete(p)) local.set('open', [...open]); throw e }
}
/** Relê a pasta atual e as abertas na árvore. */
async function refresh() {
  const all = new Set([...open].filter(p => D.has(p) && [...parents(p)].every(x => open.has(x))));
  if (S.dir) all.add(S.dir);
  for (const p of D.keys()) if (!all.has(p)) D.delete(p);
  await Promise.all([...all].map(p => load(p, true).catch(() => {})));
  const have = new Set((D.get(S.dir) || []).map(i => i.name));
  for (const n of S.sel) if (!have.has(n)) S.sel.delete(n);
  drawTree();
  if (S.dir && !D.has(S.dir)) return go({dir: dirOf(S.dir)});
  drawBrowse();
}
function* parents(p) { while ((p = dirOf(p))) yield p }

// ---------- árvore ----------
function drawTree() {
  const cur = S.tab || S.dir, row = (p, i, depth) => {
    const o = i.dir && open.has(p);
    let h = `<button class="tr${p == cur ? ' on' : ''}${i.name[0] == '.' ? ' dim' : ''}" role="treeitem" ${i.dir ? `aria-expanded="${o}"` : ''} data-p="${esc(p)}" ${i.dir ? 'data-d' : ''} style="--d:${depth}" title="${esc(i.name)}"><span class="ar">${i.dir ? ic(o ? 'downarrow' : 'right', 14) : ''}</span><span class="fi c-${i.cat}">${ic(i.cat, 17)}</span><span class="nm">${esc(depth ? i.name : i.title)}</span>${i.level > 1 ? `<span class="lv l${i.level}" title="${esc(i.label)}"></span>` : ''}</button>`;
    if (o) h += D.has(p) ? sorted(visible(D.get(p)), ['name', 1]).map(x => row(p + '/' + x.name, x, depth + 1)).join('') : `<div class="tr dim" style="--d:${depth + 1}">Lendo…</div>`;
    return h;
  };
  const t = $('#tree'), y = $('.scroll', t)?.scrollTop;
  t.innerHTML = `<div class="th"><b>Pastas</b><button class="ib" data-a="hidden" aria-pressed="${S.settings.hidden}" title="Mostrar itens ocultos" aria-label="Mostrar itens ocultos">${ic('eye', 18)}</button><button class="ib" data-a="sync" title="Atualizar" aria-label="Atualizar">${ic('sync', 18)}</button><button class="ib m" data-a="close" aria-label="Fechar">${ic('x', 20)}</button></div>
    <div class="scroll" role="tree"><button class="tr${!cur ? ' on' : ''}" data-p="" data-d style="--d:0"><span class="ar"></span><span class="fi">${ic('home', 17)}</span><span class="nm">Início</span></button>${S.roots.map(r => row(r.path, {name: r.path, title: r.path, dir: true, cat: 'pasta'}, 0)).join('')}</div>`;
  $('.scroll', t).scrollTop = y || 0;
}
async function expand(p, on = !open.has(p)) {
  on ? open.add(p) : open.delete(p);
  local.set('open', [...open]);
  drawTree();
  if (on && !D.has(p)) { await attempt(() => load(p)); drawTree() }
}
const drawer = on => { document.body.classList.toggle('drawer', on); if (on) reveal(S.tab || S.dir) };
/** Abre a árvore até o item. */
async function reveal(p) {
  for (const x of [...[...parents(p)].reverse(), ...(p == S.dir && p ? [p] : [])]) { open.add(x); if (!D.has(x)) await load(x).catch(() => {}) }
  local.set('open', [...open]);
  drawTree();
  $('#tree .on')?.scrollIntoView({block: 'nearest'});
}
$('#tree').onclick = e => {
  const a = e.target.closest('[data-a]')?.dataset.a, b = e.target.closest('.tr[data-p]');
  if (a == 'hidden') return setHidden(!S.settings.hidden);
  if (a == 'sync') return refresh().then(() => toast('Atualizado'));
  if (a == 'close') return drawer(false);
  if (!b) return;
  const p = b.dataset.p;
  if (b.dataset.d === undefined) { drawer(false); return go({file: p}) }
  if (e.target.closest('.ar') && p) return expand(p);
  if (p && (p == S.dir && !S.tab)) return expand(p);
  go({dir: p});
};
$('#tree').oncontextmenu = e => {
  const b = e.target.closest('.tr[data-p]');
  if (!b || !b.dataset.p) return;
  e.preventDefault();
  const p = b.dataset.p, i = (D.get(dirOf(p)) || []).find(x => x.name == base(p)) || {name: p, dir: true, cat: 'pasta', root: true};
  itemMenu([{...i, path: p}], {x: e.clientX, y: e.clientY});
};
async function setHidden(v) { S.settings = await api('settings', {hidden: v}); drawTree(); drawBrowse(); toast(v ? 'Mostrando itens ocultos' : 'Itens ocultos escondidos') }

// ---------- lista ----------
const PAGE = 400;
let shown = PAGE, rows = [];
const bar0 = () => `<button class="ib m" data-a="tree" aria-label="Árvore de pastas">${ic('tree')}</button><button class="ib" data-a="back" title="Voltar" aria-label="Voltar" ${nav.at ? '' : 'disabled'}>${ic('back', 18)}</button><button class="ib fw" data-a="forward" title="Avançar" aria-label="Avançar" ${nav.at < nav.top ? '' : 'disabled'}>${ic('forward', 18)}</button><button class="ib up" data-a="up" title="Subir uma pasta" aria-label="Subir uma pasta" ${S.dir ? '' : 'disabled'}>${ic('upto', 18)}</button>${address(S.dir)}`;

// ---------- barra de endereço ----------
/** Caminho clicável: cada pasta abre, cada seta lista as pastas de dentro e o espaço livre deixa digitar. */
function address(p, cls = '') {
  const dir = p == S.dir && !cls ? p : dirOf(p), parts = dir ? dir.split('/') : [];
  const arrow = d => `<button class="cv" data-sub="${esc(d)}" aria-label="Pastas em ${esc(disk(d))}">${ic('right', 13)}</button>`;
  return `<div class="addr ${cls}" data-at="${esc(p)}"><div class="crumbs"><button data-go="" title="Início" aria-label="Início">${ic('home', 16)}</button>${arrow('')}${parts.map((n, i) => { const d = parts.slice(0, i + 1).join('/'); return `<button data-go="${esc(d)}"${i == parts.length - 1 ? ' class="now"' : ''}>${esc(n)}</button>${arrow(d)}` }).join('')}</div><button class="ib ed" data-edit title="Digitar o caminho" aria-label="Digitar o caminho">${ic('edit', 14)}</button></div>`;
}
const inside = async p => p ? await load(p) : S.roots.map(r => ({name: r.path, dir: true, cat: 'pasta'}));
const parts = t => { const l = t.trim().replace(/\\/g, '/').split('/').filter(x => x && x != '.'); if (l[0] == 'config' && !S.roots.some(r => r.path == 'config')) l[0] = 'homeassistant'; return l };
/** Acha o item de um caminho digitado, sem ligar para maiúsculas. */
async function locate(text) {
  let i = {path: '', dir: true};
  for (const n of parts(text)) {
    if (!i.dir) throw fault(`${disk(i.path)} é um arquivo, não uma pasta.`);
    const find = l => l.find(x => x.name == n) || l.find(x => x.name.toLowerCase() == n.toLowerCase());
    let x = find(await inside(i.path));
    if (!x && i.path) x = find(await load(i.path, true));
    if (!x) throw fault(`Não encontrei “${n}” em ${disk(i.path)}`);
    i = {path: i.path ? i.path + '/' + x.name : x.name, dir: x.dir};
  }
  return i;
}
function typePath(a) {
  const at = a.dataset.at, cls = a.classList.contains('ep') ? 'ep' : '';
  a.classList.add('on');
  a.innerHTML = `<input type="text" value="${esc(disk(at))}" aria-label="Caminho" autocapitalize="off" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="go"><div class="sug" hidden></div>`;
  const inp = $('input', a), box = $('.sug', a);
  let l = [], cur = -1, turn = 0, gone = false;
  const end = () => { if (gone) return; gone = true; if (!a.isConnected) return; a.outerHTML = address(at, cls); B.html = null; if (!S.tab && !S.page) drawBrowse() };
  const run = async t => {
    try { const i = await locate(t); end(); go(i.dir ? {dir: i.path} : {file: i.path}) } catch (e) { toast(e.message, true) }
  };
  const draw = () => {
    box.hidden = !l.length;
    box.innerHTML = l.map((i, n) => `<button tabindex="-1" class="${n == cur ? 'on' : ''}" data-i="${n}"><span class="fi c-${i.cat}">${ic(i.cat, 16)}</span><span class="nm">${esc(i.name)}</span></button>`).join('');
    $('.on', box)?.scrollIntoView({block: 'nearest'});
  };
  const hint = async () => {
    const me = ++turn, v = inp.value.replace(/\\/g, '/'), k = v.lastIndexOf('/'), up = parts(v.slice(0, k + 1)).join('/'), q = v.slice(k + 1).toLowerCase();
    const all = await inside(up).catch(() => []);
    if (me != turn || gone) return;
    l = sorted(q[0] == '.' ? all : visible(all), ['name', 1]).filter(i => i.name.toLowerCase().startsWith(q)).slice(0, 60).map(i => ({...i, path: (up ? up + '/' : '') + i.name}));
    cur = -1; draw();
  };
  const take = i => { if (!i.dir) return run(i.path); inp.value = disk(i.path) + '/'; hint() };
  inp.oninput = hint;
  inp.onkeydown = e => {
    if (e.key == 'Escape') { e.stopPropagation(); end() }
    else if (e.key == 'Enter') { e.preventDefault(); run(cur >= 0 ? l[cur].path : inp.value) }
    else if (e.key == 'Tab' && l.length) { e.preventDefault(); take(l[Math.max(cur, 0)]) }
    else if ((e.key == 'ArrowDown' || e.key == 'ArrowUp') && l.length) { e.preventDefault(); cur = (cur + (e.key == 'ArrowDown' ? 1 : cur < 0 ? 0 : -1) + l.length) % l.length; draw() }
  };
  box.onpointerdown = e => { if (e.pointerType == 'mouse') e.preventDefault() };
  box.onmousedown = e => e.preventDefault();
  box.onclick = e => { const b = e.target.closest('[data-i]'); if (b) { take(l[b.dataset.i]); inp.focus() } };
  inp.onblur = () => setTimeout(() => { if (document.activeElement != inp) end() }, 150);
  inp.focus(); inp.select();
}
document.addEventListener('click', async e => {
  const a = e.target.closest?.('.addr'), b = e.target.closest?.('button');
  if (!a || a.classList.contains('on')) return;
  if (b?.dataset.go !== undefined) return go({dir: b.dataset.go});
  if (b?.dataset.sub === undefined) return typePath(a);
  const p = b.dataset.sub, l = await attempt(() => inside(p));
  if (!l) return;
  const d = sorted(visible(l), ['name', 1]).filter(i => i.dir);
  d.length ? menu(d.map(i => ({i: 'folder', t: i.name, on: (S.dir + '/').startsWith((p ? p + '/' : '') + i.name + '/'), go: () => go({dir: (p ? p + '/' : '') + i.name})})), b, disk(p)) : toast('Sem pastas aqui dentro');
});

// ---------- lista da pasta ----------
function drawBrowse() {
  const b = $('#browse');
  if (S.dir == b.dataset.dir && $('.addr.on', b)) return;  // digitando um caminho
  if (!S.dir) return drawHome(b);
  const list = D.get(S.dir);
  if (!list) { b.html = null; b.innerHTML = `<div class="bar">${bar0()}</div><div class="empty">Lendo a pasta…</div>`; return }
  const hidden = list.length - visible(list).length, [k, d] = sorting(), f = S.filter.toLowerCase();
  rows = sorted(visible(list)).filter(i => !f || i.name.toLowerCase().includes(f));
  const n = S.sel.size, y = $('.rows', b)?.scrollTop || 0, keep = b.dataset.dir == S.dir;
  if (!keep) shown = PAGE;
  b.dataset.dir = S.dir;
  b.className = S.picking || n ? 'picking' : '';
  const bar = n || S.picking ? `<div class="bar sel"><button class="ib" data-a="none" aria-label="Sair da seleção">${ic('x')}</button><b>${n}<span> ${n == 1 ? 'selecionado' : 'selecionados'}</span></b><span class="sp"></span>
      <button class="ib t" data-a="all" title="Selecionar tudo">${ic('select')}<span>Tudo</span></button>${n ? `<button class="ib t" data-a="copy" title="Copiar">${ic('copy')}<span>Copiar</span></button><button class="ib t" data-a="cut" title="Mover">${ic('cut')}<span>Mover</span></button><button class="ib t" data-a="get" title="Baixar">${ic('down')}<span>Baixar</span></button><button class="ib t dan" data-a="del" title="Excluir">${ic('trash')}<span>Excluir</span></button><button class="ib" data-a="more" aria-label="Mais opções">${ic('dots')}</button>` : ''}</div>`
    : `<div class="bar">${bar0()}<label class="flt">${ic('search', 16)}<input type="search" placeholder="Filtrar" aria-label="Filtrar esta pasta" value="${esc(S.filter)}"></label>
      <button class="ib" data-a="sort" title="Ordenar" aria-label="Ordenar">${ic('sort')}</button><button class="ib" data-a="dir" aria-label="Opções da pasta">${ic('dots')}</button><button class="b pri new" data-a="new">${ic('plus', 18)}<span>Novo</span></button></div>`;
  const html = `${bar}
    <div class="rows" tabindex="-1">${rows.length ? `<div class="hd"><button data-s="name">Nome${k == 'name' ? ic(d > 0 ? 'uparrow' : 'downarrow', 13) : ''}</button><button data-s="size">Tamanho${k == 'size' ? ic(d > 0 ? 'uparrow' : 'downarrow', 13) : ''}</button><button data-s="time">Modificado${k == 'time' ? ic(d > 0 ? 'uparrow' : 'downarrow', 13) : ''}</button></div>${rows.slice(0, shown).map(rowHtml).join('')}${rows.length > shown ? `<button class="b more" data-a="page">Mostrar mais ${rows.length - shown}</button>` : ''}`
      : empty(f ? 'search' : 'folder', f ? 'Nada com esse nome aqui' : 'Pasta vazia', f ? '' : 'Crie um arquivo ou envie do seu aparelho.', f ? '' : `<button class="b pri" data-a="new">${ic('plus', 18)}Novo</button>`)}
      ${hidden && !f ? `<button class="hid" data-a="hidden">${ic('eye', 16)}${plural(hidden, 'item oculto', 'itens ocultos')}. Mostrar</button>` : ''}</div>
    ${S.clip ? `<div class="paste">${ic(S.clip.move ? 'cut' : 'copy', 18)}<span>${plural(S.clip.paths.length, 'item', 'itens')} para ${S.clip.move ? 'mover' : 'copiar'}</span><button class="b" data-a="noclip">Cancelar</button><button class="b pri" data-a="paste">${ic('paste', 18)}Colar aqui</button></div>` : ''}`;
  if (keep && b.html == html) return;  // nada mudou: redesenhar atrapalharia um toque em andamento
  b.innerHTML = b.html = html;
  $('.crumbs', b)?.scrollTo(1e6, 0);
  if (keep) $('.rows', b).scrollTop = y;
}
function rowHtml(i, n) {
  const on = S.sel.has(i.name);
  return `<div class="row${on ? ' on' : ''}${i.name[0] == '.' ? ' dim' : ''}" data-n="${n}"><span class="ck" role="checkbox" aria-checked="${on}" aria-label="Selecionar ${esc(i.name)}">${ic('check', 14)}</span>
    <button class="go"><span class="fi c-${i.cat}">${ic(i.cat, 22)}${i.link ? `<em>${ic('link', 10)}</em>` : ''}</span><span class="nm"><b>${esc(i.name)}</b><small>${i.label ? `<span class="tag l${i.level}">${esc(i.label)}</span>` : ''}<span class="mt">${i.dir ? '' : size(i.size) + ' · '}${when(i.time)}</span></small></span></button>
    <span class="c1">${i.dir ? '' : size(i.size)}</span><span class="c2">${when(i.time)}</span><button class="ib mo" aria-label="Opções de ${esc(i.name)}">${ic('dots', 18)}</button></div>`;
}
async function drawHome(b) {
  b.className = 'home'; b.dataset.dir = ''; b.html = null;
  const recent = local.get('recent', []).filter(p => !S.favs.includes(p)).slice(0, 6);
  const card = (p, fav) => `<div class="qk"><button class="go" data-open="${esc(p)}"><span class="fi">${ic(fav ? 'star' : 'clock', 18)}</span><span class="nm"><b>${esc(label(p))}</b><small>${esc(disk(dirOf(p)))}</small></span></button>${fav ? `<button class="ib" data-unfav="${esc(p)}" aria-label="Tirar ${esc(label(p))} dos favoritos">${ic('x', 16)}</button>` : ''}</div>`;
  const line = (go, icon, cat, n, t) => `<div class="row"><button class="go" ${go}><span class="fi ${cat}">${ic(icon, 22)}</span><span class="nm"><b>${esc(n)}</b><small>${esc(t)}</small></span></button></div>`;
  b.innerHTML = `<div class="bar">${bar0()}</div><div class="rows in"><div class="roots">${S.roots.map(r => line(`data-go="${r.path}"`, 'folder', 'c-pasta', r.path, r.note)).join('')}${line('data-a="trash"', 'trash', '', 'Lixeira', 'Itens excluídos')}</div>
    ${S.favs.length ? `<h2 class="sec">Favoritos</h2><div class="qs">${S.favs.map(p => card(p, true)).join('')}</div>` : ''}
    ${recent.length ? `<h2 class="sec">Recentes</h2><div class="qs">${recent.map(p => card(p)).join('')}</div>` : ''}<div id="space"></div></div>`;
  const d = await api('disk').catch(() => null);
  if (d && $('#space')) $('#space').innerHTML = `<div class="space"><span>Espaço livre</span><b>${size(d.free)} de ${size(d.total)}</b><i><u class="${d.free / d.total < .1 ? 'low' : ''}" style="width:${100 - d.free / d.total * 100}%"></u></i></div>`;
}

const chosen = () => (D.get(S.dir) || []).filter(i => S.sel.has(i.name)).map(i => ({...i, path: pathOf(i)}));
function pick(n, how) {
  const i = rows[n];
  if (how == 'range' && S.last != null) for (let k = Math.min(n, S.last); k <= Math.max(n, S.last); k++) S.sel.add(rows[k].name);
  else S.sel.has(i.name) ? S.sel.delete(i.name) : S.sel.add(i.name);
  S.last = n;
  if (!S.sel.size) S.picking = false;
  drawBrowse();
}
const unpick = () => { S.sel.clear(); S.picking = false; S.last = null };

const B = $('#browse');
let held = false, holdT;
B.addEventListener('pointerdown', e => {
  held = false; clearTimeout(holdT);
  const r = e.target.closest('.row[data-n]');
  if (e.pointerType == 'mouse' || !r) return;
  const x = e.clientX, y = e.clientY, stop = () => { clearTimeout(holdT); B.removeEventListener('pointermove', mv) };
  const mv = m => { if (Math.hypot(m.clientX - x, m.clientY - y) > 10) stop() };
  B.addEventListener('pointermove', mv);
  for (const t of ['pointerup', 'pointercancel']) B.addEventListener(t, stop, {once: true});
  holdT = setTimeout(() => { held = true; navigator.vibrate?.(15); S.picking = true; pick(+r.dataset.n) }, 450);
});
B.addEventListener('contextmenu', e => {
  const r = e.target.closest('.row');
  if (e.pointerType == 'touch' || held) return e.preventDefault();
  if (e.target.closest('input') || !S.dir) return;
  e.preventDefault();
  if (!r) return dirMenu({x: e.clientX, y: e.clientY});
  const i = rows[r.dataset.n];
  itemMenu(S.sel.has(i.name) ? chosen() : [{...i, path: pathOf(i)}], {x: e.clientX, y: e.clientY});
});
B.addEventListener('input', e => { if (e.target.type == 'search') { S.filter = e.target.value; const p = e.target.selectionStart; drawBrowse(); const n = $('.flt input', B); n.focus(); n.setSelectionRange(p, p) } });
B.addEventListener('click', e => {
  if (held) { held = false; return }
  const t = e.target, q = s => t.closest(s), r = q('.row[data-n]'), a = q('[data-a]')?.dataset.a;
  if (q('.addr')) return;
  if (q('[data-unfav]')) return favorite(q('[data-unfav]').dataset.unfav, false);
  if (q('[data-go]')) return go({dir: q('[data-go]').dataset.go});
  if (q('[data-open]')) return openAny(q('[data-open]').dataset.open);
  if (q('[data-s]')) { const [k, d] = sorting(), n = q('[data-s]').dataset.s; local.set('sort', [n, k == n ? -d : n == 'name' ? 1 : -1]); return drawBrowse() }
  if (a) return actions[a]?.(q('[data-a]'));
  if (!r) return;
  const n = +r.dataset.n, i = rows[n];
  if (q('.mo')) return itemMenu([{...i, path: pathOf(i)}], q('.mo'));
  if (q('.ck') || S.picking || S.sel.size || e.ctrlKey || e.metaKey || e.shiftKey) return pick(n, e.shiftKey ? 'range' : '');
  i.dir ? go({dir: pathOf(i)}) : go({file: pathOf(i)});
});
const actions = {
  tree: () => drawer(true), none: () => { unpick(); drawBrowse() }, all: () => { rows.forEach(i => S.sel.add(i.name)); drawBrowse() }, copy: () => clip(chosen(), false), cut: () => clip(chosen(), true), get: () => download(chosen().map(i => i.path)),
  del: () => remove(chosen()), more: at => itemMenu(chosen(), at), new: at => newMenu(at), dir: at => dirMenu(at), hidden: () => setHidden(true), page: () => { shown += PAGE; drawBrowse() }, paste: () => paste(), noclip: () => { S.clip = null; drawBrowse() },
  back: () => history.back(), forward: () => history.forward(), up: () => go({dir: dirOf(S.dir)}), trash: () => go({page: 'trash'}),
  sort: at => { const [k, d] = sorting(); menu([['name', 1, 'Nome, de A a Z'], ['name', -1, 'Nome, de Z a A'], ['time', -1, 'Mais recentes primeiro'], ['time', 1, 'Mais antigos primeiro'], ['size', -1, 'Maiores primeiro'], ['size', 1, 'Menores primeiro']].map(([a, b, t]) => ({i: 'sort', t, on: a == k && b == d, go: () => { local.set('sort', [a, b]); drawBrowse() }})), at, 'Ordenar') },
};
async function openAny(p) {
  const i = await attempt(() => locate(p));
  if (i) go(i.dir ? {dir: i.path} : {file: i.path});
}

// ---------- menus ----------
function newMenu(at) {
  menu([{i: 'file', t: 'Novo arquivo', go: () => create(false)}, {i: 'folder', t: 'Nova pasta', go: () => create(true)}, null,
    {i: 'up', t: 'Enviar arquivos', s: 'Do seu aparelho', go: () => $('#pick').click()}, 'webkitdirectory' in $('#pickdir') && !coarse.matches && {i: 'up', t: 'Enviar uma pasta', go: () => $('#pickdir').click()},
    S.hasDrive && {i: 'cloud', t: 'Trazer do Google Drive', go: () => go({page: 'drive'})}], at, 'Novo');
}
function dirMenu(at) {
  const root = !S.dir.includes('/');
  menu([S.clip && {i: 'paste', t: 'Colar aqui', go: paste}, {i: 'select', t: 'Selecionar itens', go: () => { S.picking = true; drawBrowse() }}, {i: 'sync', t: 'Atualizar', go: refresh}, null,
    {i: 'search', t: 'Procurar nesta pasta', go: () => go({page: 'search', scope: S.dir})}, {i: 'eye', t: 'Mostrar itens ocultos', on: S.settings.hidden, go: () => setHidden(!S.settings.hidden)}, {i: 'git', t: 'Controle de versão', go: () => go({page: 'git', repo: S.dir})}, null,
    {i: 'star', t: S.favs.includes(S.dir) ? 'Tirar dos favoritos' : 'Pôr nos favoritos', go: () => favorite(S.dir, !S.favs.includes(S.dir))}, {i: 'down', t: 'Baixar tudo (.zip)', go: () => root ? download((D.get(S.dir) || []).map(pathOf)) : download([S.dir])}, {i: 'copy', t: 'Copiar o caminho', go: () => copyText(disk(S.dir))}], at, label(S.dir));
}
function itemMenu(l, at) {
  if (!l.length) return;
  const one = l.length == 1 && l[0], p = one?.path, ps = l.map(i => i.path);
  if (one?.root) return menu([{i: 'folder', t: 'Abrir', go: () => go({dir: p})}, {i: 'star', t: S.favs.includes(p) ? 'Tirar dos favoritos' : 'Pôr nos favoritos', go: () => favorite(p, !S.favs.includes(p))}, {i: 'copy', t: 'Copiar o caminho', go: () => copyText(disk(p))}, {i: 'info', t: 'Informações', go: () => details(p)}], at, p);
  menu([
    one && {i: one.dir ? 'folder' : 'edit', t: 'Abrir', go: () => go(one.dir ? {dir: p} : {file: p})},
    one && !one.dir && {i: 'clock', t: 'Histórico', s: 'Versões guardadas', go: () => history_(p)},
    {i: 'down', t: 'Baixar', s: one && !one.dir ? '' : 'Em um arquivo .zip', go: () => download(ps)}, null,
    one && {i: 'edit', t: 'Renomear', go: () => rename(one)}, {i: 'copy', t: 'Copiar', go: () => clip(l, false)}, {i: 'cut', t: 'Mover', go: () => clip(l, true)}, one && {i: 'plus', t: 'Duplicar', go: () => transfer(ps, dirOf(p), false)}, null,
    one && !one.dir && S.packs.some(e => one.name.toLowerCase().endsWith(e)) && {i: 'pacote', t: 'Extrair aqui', go: () => attempt(async () => { const d = await api('unzip', {path: p}); await refresh(); toast('Extraído em ' + base(d.path)) })},
    {i: 'pacote', t: 'Compactar', go: () => pack(l)}, S.hasDrive && {i: 'cloud', t: 'Enviar ao Google Drive', go: () => toDrive(l)}, null,
    one && {i: 'star', t: S.favs.includes(p) ? 'Tirar dos favoritos' : 'Pôr nos favoritos', go: () => favorite(p, !S.favs.includes(p))}, one && {i: 'copy', t: 'Copiar o caminho', go: () => copyText(disk(p))}, one && {i: 'info', t: 'Informações', go: () => details(p)}, null,
    {i: 'trash', t: 'Excluir', dan: true, go: () => remove(l)},
  ], at, one ? one.name : plural(l.length, 'item', 'itens'));
}

// ---------- operações ----------
const cautions = (l, min = 2) => { const seen = {}; l.filter(i => i.level >= min).forEach(i => (seen[i.label] ||= {level: i.level, label: i.label, msg: i.msg, names: []}).names.push(i.name)); return Object.values(seen).map(w => warnBox(w, l.length > 1 ? `<small>${esc(w.names.slice(0, 5).join(', '))}${w.names.length > 5 ? '…' : ''}</small>` : '')).join('') };
const names = l => l.length == 1 ? `<b>${esc(l[0].name)}</b>` : `<b>${l.length} itens</b>: ${esc(l.slice(0, 4).map(i => i.name).join(', '))}${l.length > 4 ? '…' : ''}`;

function create(folder) {
  const dir = S.dir;
  askText(folder ? 'Nova pasta' : 'Novo arquivo', folder ? 'Nome da pasta' : 'Nome, com a extensão', folder ? '' : 'novo.yaml', 'Criar', async name => {
    const d = await api('create', {dir, name, folder});
    await refresh();
    folder ? toast('Pasta criada') : go({file: d.path});
  }, {stem: true, hint: folder ? null : v => v ? `Será aberto como <b>${esc(CM.langName(v))}</b>.` : ''});
}
function rename(i) {
  const doc = S.tabs.find(t => t.path == i.path || t.path.startsWith(i.path + '/'));
  if (doc?.ed?.dirty()) return toast('Salve o arquivo antes de renomear', true);
  const s = askText('Renomear', 'Novo nome', i.name, 'Renomear', async name => {
    if (name == i.name) return;
    const d = await api('rename', {path: i.path, name});
    moved(i.path, d.path);
    await refresh();
    toast('Renomeado');
  }, {stem: !i.dir, hint: v => v && !i.dir && v.split('.').pop() != i.name.split('.').pop() ? 'A extensão mudou. Quem usa este arquivo pode deixar de reconhecê-lo.' : ''});
  if (i.level > 1) $('.sheet:last-child .body, .body', $('#layer').lastElementChild).insertAdjacentHTML('afterbegin', cautions([i]));
  return s;
}
/** Ajusta abas, favoritos e recentes quando um caminho muda. */
function moved(a, b) {
  const f = p => p == a || p.startsWith(a + '/') ? b + p.slice(a.length) : p;
  S.favs = S.favs.map(f); local.set('recent', local.get('recent', []).map(f));
  for (const t of S.tabs) if (f(t.path) != t.path) renamedTab(t, f(t.path));
  if (S.dir != f(S.dir)) S.dir = f(S.dir);
  drawTabs();
}
async function clip(l, move) {
  if (move && l.some(i => i.level > 1) && !await ask('Mover com cuidado', `<p>${names(l)}</p>${cautions(l)}<p>Quem usa estes itens pode deixar de encontrá-los.</p>`, 'Mover mesmo assim')) return;
  S.clip = {paths: l.map(i => i.path), move};
  unpick();
  if (S.tab) go({dir: S.dir});
  drawBrowse();
  toast('Agora abra a pasta de destino');
}
async function paste() { const c = S.clip; if (!c || !S.dir) return; if (await transfer(c.paths, S.dir, c.move)) { S.clip = null; drawBrowse() } }
/** Quando já existe algo com o mesmo nome. Devolve o modo escolhido ou null. */
const clash = (e, many) => choose('Já existe', `<p>${esc(e.message)}</p>${e.body.names?.length > 1 ? `<p class="note">${esc(e.body.names.slice(0, 8).join(', '))}${e.body.names.length > 8 ? '…' : ''}</p>` : ''}<p class="note">Ao substituir, o que estava lá fica guardado no histórico ou na lixeira.</p>`, [...(many ? [['skip', 'Pular']] : [[null, 'Cancelar']]), ['replace', 'Substituir'], ['keep', 'Manter os dois', 'pri']]);
async function transfer(paths, dest, move, mode = 'ask') {
  try {
    const d = await api('transfer', {paths, dest, move, mode});
    if (move && d.paths.length == paths.length) paths.slice().sort().forEach((p, i) => moved(p, d.paths[i]));
    await refresh();
    toast(move ? 'Movido' : 'Copiado');
    return true;
  } catch (e) {
    if (e.need == 'conflict') { const m = await clash(e); return m ? transfer(paths, dest, move, m) : false }
    toast(e.message, e.need != 'cancelled'); refresh();
  }
}
async function remove(l) {
  if (!l.length) return;
  const dirs = l.filter(i => i.dir).length;
  if (!await ask(l.length == 1 ? (dirs ? 'Excluir a pasta?' : 'Excluir o arquivo?') : 'Excluir os itens?', `<p>${names(l)}</p>${cautions(l)}<p class="note">${dirs ? 'Tudo o que há dentro da pasta vai junto. ' : ''}Dá para recuperar pela Lixeira por ${plural(S.settings.trash_days, 'dia', 'dias')}.</p>`, 'Excluir', true)) return;
  const paths = l.map(i => i.path);
  try { await api('delete', {paths}) }
  catch (e) {
    if (e.need != 'permanent') { toast(e.message, e.need != 'cancelled'); return refresh() }
    if (!await ask('Excluir de vez?', `<p>${names(l)}</p>${warnBox({level: 3, label: 'Sem volta', msg: e.message + ' Se continuar, não será possível recuperar.'})}`, 'Excluir de vez', true)) return;
    if (await attempt(() => api('delete', {paths, permanent: true})) === undefined) return refresh();
  }
  for (const t of [...S.tabs]) if (paths.some(p => t.path == p || t.path.startsWith(p + '/'))) dropTab(t);
  if (paths.some(p => S.dir == p || S.dir.startsWith(p + '/'))) S.dir = dirOf(paths[0]);
  S.favs = S.favs.filter(f => !paths.includes(f));
  unpick();
  await refresh();
  toast('Excluído');
}
const pack = l => askText('Compactar', 'Nome do pacote', (l.length == 1 ? l[0].name : 'arquivos') + '.zip', 'Compactar', async name => { const d = await api('zip', {dir: dirOf(l[0].path), paths: l.map(i => i.path), name}); unpick(); await refresh(); toast('Criado: ' + base(d.path)) }, {stem: true});
async function download(paths) {
  if (!paths.length) return toast('A pasta está vazia');
  const t = await attempt(() => api('ticket', {paths}));
  if (!t) return;
  const a = document.createElement('a');
  a.href = 'api/baixar/' + t.id; a.download = '';
  document.body.append(a); a.click(); a.remove();
  unpick(); drawBrowse();
}
async function favorite(p, on) { const d = await attempt(() => api('fav', {path: p, on})); if (d) { S.favs = d.favs; drawBrowse(); toast(on ? 'Nos favoritos' : 'Fora dos favoritos') } }
async function details(p) {
  const d = await attempt(() => api('info', {paths: [p]}));
  if (!d) return;
  const r = (k, v) => v ? `<div><span>${k}</span><b>${v}</b></div>` : '';
  const s = sheet(label(p), `${warnBox(d.warn)}<div class="kv">${r('Tipo', d.dir ? 'Pasta' : esc(CM.langName(p)) == 'Texto' ? 'Arquivo' : esc(CM.langName(p)))}${r('Tamanho', size(d.size))}${d.dir ? r('Dentro', plural(d.files, 'arquivo', 'arquivos') + ', ' + plural(d.dirs - 1, 'pasta', 'pastas')) : ''}${r('Modificado', when(d.time))}${r('Permissões', d.mode)}${r('Atalho para', esc(d.link || ''))}${d.dir ? '' : r('Versões guardadas', String(d.versions))}${r('Caminho', `<code>${esc(disk(p))}</code>`)}</div>`,
    `<button class="b grow" data-c>${ic('copy', 18)}Copiar o caminho</button>`);
  $('[data-c]', s).onclick = () => copyText(disk(p));
}

// ---------- envio ----------
let sending = false;
async function upload(files, dir = S.dir) {
  if (!dir) return toast('Abra a pasta de destino primeiro', true);
  if (sending) return toast('Espere o envio atual terminar', true);
  files = files.filter(f => !/(^|\/)(\.DS_Store|Thumbs\.db)$/.test(f.name));
  if (!files.length) return;
  sending = true;
  const total = files.reduce((a, f) => a + f.file.size, 0), notes = new Map();
  let stop = false, done = 0, sent = 0, all = null;
  const t = tray('Enviando', () => { stop = true });
  try {
    for (const {file, name} of files) {
      let mode = all || 'ask', id;
      for (;;) {
        try { id = (await api('upload', {dir, name, size: file.size, mode})).id; break }
        catch (e) {
          if (e.need != 'conflict') throw e;
          mode = await clash(e, true) || 'skip';
          if (files.length > 1 && !all && await choose('E os próximos?', '<p>Fazer o mesmo com os outros repetidos deste envio?</p>', [[false, 'Perguntar sempre'], [true, 'Fazer com todos', 'pri']])) all = mode;
        }
        if (mode == 'skip') break;
      }
      if (!id) { done += file.size; continue }
      let pos = 0, fails = 0;
      try {
        while (pos < file.size) {
          if (stop) throw fault('Envio cancelado', {need: 'cancelled'});
          t.set(done + pos, total, files.length > 1 ? `Enviando ${sent + 1} de ${files.length}: ${base(name)}` : `Enviando ${base(name)}`);
          try { pos = (await send('PUT', `upload/${id}/${pos}`, file.slice(pos, pos + S.chunk), false)).have; fails = 0 }
          catch (e) {
            if (e.body.have != null) pos = e.body.have;
            else if (e.need != 'offline') throw e;
            if (++fails > 6) throw e;
            await new Promise(r => setTimeout(r, 1000 * fails));
          }
        }
        const d = await api('upload/end', {id});
        if (d.warn?.level > 1) notes.set(d.warn.label, d.warn);
      } catch (e) { send('POST', 'upload/end', {id, cancel: true}).catch(() => {}); throw e }
      done += file.size; sent++;
    }
    toast(sent ? plural(sent, 'arquivo enviado', 'arquivos enviados') : 'Nada foi enviado');
    if (notes.size) sheet('Arquivos que pedem cuidado', [...notes.values()].map(w => warnBox(w)).join(''));
  } catch (e) { toast(e.message, e.need != 'cancelled') }
  finally { sending = false; t.end(); refresh() }
}
for (const id of ['pick', 'pickdir']) $('#' + id).onchange = e => { const l = [...e.target.files].map(file => ({file, name: file.webkitRelativePath || file.name})); e.target.value = ''; upload(l) };

// arrastar do computador
let over = 0;
const hasFiles = e => [...(e.dataTransfer?.types || [])].includes('Files');
addEventListener('dragenter', e => { if (hasFiles(e)) { e.preventDefault(); over++; $('#drop').hidden = false; $('#drop div').innerHTML = ic('up', 40) + (S.dir ? 'Solte para enviar a <b>' + esc(label(S.dir)) + '</b>' : 'Abra uma pasta para enviar') } });
addEventListener('dragover', e => { if (hasFiles(e)) e.preventDefault() });
addEventListener('dragleave', e => { if (hasFiles(e) && --over <= 0) { over = 0; $('#drop').hidden = true } });
addEventListener('drop', async e => {
  if (!hasFiles(e)) return;
  e.preventDefault(); over = 0; $('#drop').hidden = true;
  const out = [], tops = [...e.dataTransfer.items].map(i => i.webkitGetAsEntry?.()).filter(Boolean), plain = [...e.dataTransfer.files];
  const read = async (x, pre) => {
    if (x.isFile) return out.push({file: await new Promise((a, b) => x.file(a, b)), name: pre + x.name});
    const rd = x.createReader(); let l;
    while ((l = await new Promise((a, b) => rd.readEntries(a, b))).length) for (const y of l) await read(y, pre + x.name + '/');
  };
  if (tops.length) for (const x of tops) await read(x, ''); else plain.forEach(file => out.push({file, name: file.name}));
  upload(out);
});
