'use strict';
const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const local = {get: (k, d) => { try { return JSON.parse(localStorage.getItem('af_' + k)) ?? d } catch { return d } }, set: (k, v) => { try { v == null ? localStorage.removeItem('af_' + k) : localStorage.setItem('af_' + k, JSON.stringify(v)) } catch {} }};
// idioma: L('texto em português', 'text in English')
let LANG = local.get('lang', 'en');
const L = (pt, en) => LANG == 'pt' ? pt : en;
const LOCALE = () => L('pt-BR', /^en/.test(navigator.language) ? navigator.language : 'en-GB');
function setLang(v) {
  LANG = v == 'pt' ? 'pt' : 'en'; local.set('lang', LANG); document.documentElement.lang = L('pt-BR', 'en'); CM.setLang(LANG);
  for (const [k, t] of [['#nav', L('Seções', 'Sections')], ['#tree', L('Árvore de pastas', 'Folder tree')], ['#tabs', L('Arquivos abertos', 'Open files')]]) $(k)?.setAttribute('aria-label', t);
}
const narrow = matchMedia('(max-width:860px)'), coarse = matchMedia('(pointer:coarse)');

// tamanhos: valem só neste aparelho
const LOOK = {ui: [70, 130, () => narrow.matches ? 90 : 85], text: [80, 140, () => 100]};
const look = k => local.get(k, LOOK[k][2]()), dense = () => local.get('dense', true);
function applyLook() {
  const r = document.documentElement.style;
  r.setProperty('--z', look('ui') / 100); r.setProperty('--t', look('text') / 100);
  document.body.classList.toggle('compact', dense());
}

const P = {
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>', file: '<path d="M13 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9zM13 3v6h6"/>',
  config: '<path d="M13 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9zM13 3v6h6M8.5 13h1M12 13h3.5M8.5 17h1M12 17h3.5"/>', codigo: '<path d="m8 7-5 5 5 5M16 7l5 5-5 5M13.5 5l-3 14"/>',
  imagem: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m4 18 5.5-5 3.5 3 3-2.5 4 3.5"/>', audio: '<circle cx="7" cy="17" r="3"/><circle cx="17" cy="15" r="3"/><path d="M10 17V6l10-2v11"/>',
  video: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M10 9v6l5-3z"/>', pdf: '<path d="M13 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9zM13 3v6h6M9 17v-4h1.5a1.5 1.5 0 0 1 0 3H9"/>',
  pacote: '<path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8M3 4h18v4H3zM10 12h4"/>', banco: '<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  chave: '<circle cx="8" cy="15" r="4"/><path d="m11 12 8-8M16 7l3 3M14 9l2 2"/>', search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>', git: '<circle cx="6" cy="5.5" r="2.5"/><circle cx="6" cy="18.5" r="2.5"/><circle cx="18" cy="8.5" r="2.5"/><path d="M6 8v8M18 11c0 4-6 3-10.5 5.5"/>',
  cloud: '<path d="M7 19a4.5 4.5 0 0 1-.5-9A6 6 0 0 1 18 9.5 4.8 4.8 0 0 1 17.5 19z"/>', trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>', gear: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="3"/><circle cx="8" cy="17" r="3"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>', plus: '<path d="M12 5v14M5 12h14"/>', ok: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>', check: '<path d="m5 12.5 4.5 4.5L19 7"/>', bad: '<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6M15 9l-6 6"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>', alert: '<path d="M12 4 2.5 20h19zM12 10v4M12 17h.01"/>', dots: '<path d="M12 5h.01M12 12h.01M12 19h.01" stroke-width="3"/>', star: '<path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z"/>',
  up: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>', down: '<path d="M12 4v12M7 11l5 5 5-5M4 20h16"/>', copy: '<rect x="8" y="8" width="13" height="13" rx="2.5"/><path d="M16 8V5.5A2.5 2.5 0 0 0 13.5 3h-8A2.5 2.5 0 0 0 3 5.5v8A2.5 2.5 0 0 0 5.5 16H8"/>',
  cut: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M8.5 8 20 18M8.5 16 20 6"/>', paste: '<rect x="5" y="4" width="14" height="17" rx="2.5"/><path d="M9 4V3h6v1M9 11h6M9 15h4"/>', edit: '<path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4"/>', lock: '<rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  shield: '<path d="M12 3 5 6v5c0 5 3 8.5 7 10 4-1.5 7-5 7-10V6zM9 12l2 2 4-4"/>', undo: '<path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3"/>', redo: '<path d="m15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3"/>', save: '<path d="M5 3h11l5 5v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM7 3v5h8V3M7 21v-7h10v7"/>',
  tree: '<path d="M4 4v13a2 2 0 0 0 2 2h4M4 9h6"/><rect x="10" y="6" width="10" height="6" rx="1.5"/><rect x="10" y="16" width="10" height="6" rx="1.5"/>', eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>', sort: '<path d="M7 5v14M4 16l3 3 3-3M13 7h8M13 12h6M13 17h4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', home: '<path d="M3 11 12 4l9 7M6 9.5V20h12V9.5"/>', right: '<path d="m9 6 6 6-6 6"/>', left: '<path d="m15 6-6 6 6 6"/>', uparrow: '<path d="m6 15 6-6 6 6"/>', downarrow: '<path d="m6 9 6 6 6-6"/>', sync: '<path d="M20 11a8 8 0 0 0-14-4L3 10M3 4v6h6M4 13a8 8 0 0 0 14 4l3-3M21 20v-6h-6"/>',
  wrap: '<path d="M4 6h16M4 12h13a3 3 0 0 1 0 6h-4M15 16l-2.5 2L15 20.5M4 18h4"/>', indent: '<path d="M4 5h16M11 12h9M4 19h16M4 9l3 3-3 3"/>', outdent: '<path d="M4 5h16M11 12h9M4 19h16M7 9l-3 3 3 3"/>', diff: '<path d="M8 4v8M4 8h8M12 20h8M20 4 4 20"/>', select: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8 12 3 3 5-6"/>',
  back: '<path d="M20 12H4M11 5l-7 7 7 7"/>', forward: '<path d="M4 12h16M13 5l7 7-7 7"/>', upto: '<path d="M12 20V4M5 11l7-7 7 7"/>',
  sidebar: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M9 4v16"/>', link: '<path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1"/>',
};
P.texto = P.config; P.arquivo = P.file; P.pasta = P.folder;
const ic = (n, s = 20) => `<svg style="width:${s / 16}rem;height:${s / 16}rem" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n] || P.file}</svg>`;

// ---------- formatos ----------
const size = n => n < 1000 ? n + ' B' : n < 1e6 ? (n / 1e3).toFixed(n < 1e4 ? 1 : 0).replace('.', L(',', '.')) + ' KB' : n < 1e9 ? (n / 1e6).toFixed(n < 1e7 ? 1 : 0).replace('.', L(',', '.')) + ' MB' : (n / 1e9).toFixed(1).replace('.', L(',', '.')) + ' GB';
const hour = t => new Date(t * 1000).toLocaleTimeString(LOCALE(), {hour: '2-digit', minute: '2-digit'});
function when(t) {
  const d = new Date(t * 1000), n = new Date(), k = x => new Date(x.getFullYear(), x.getMonth(), x.getDate());
  const diff = Math.round((k(n) - k(d)) / 864e5);
  return diff == 0 ? L('hoje, ', 'today, ') + hour(t) : diff == 1 ? L('ontem, ', 'yesterday, ') + hour(t) : d.toLocaleDateString(LOCALE(), {day: '2-digit', month: '2-digit', year: 'numeric'});
}
const plural = (n, a, b) => n + ' ' + (n == 1 ? a : b);
const base = p => p.slice(p.lastIndexOf('/') + 1), dirOf = p => p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '';
const b64 = v => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(v)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

// ---------- servidor ----------
const fault = (msg, body = {}) => Object.assign(new Error(msg), {body, need: body.need});
async function send(method, url, body, json = true) {
  let r;
  try { r = await fetch('api/' + url, {method, headers: {'X-Assis': '1', ...(json ? {'Content-Type': 'application/json'} : {})}, body: json ? JSON.stringify(body || {}) : body}) }
  catch { throw fault(L('Sem conexão com o Home Assistant.', 'No connection to Home Assistant.'), {need: 'offline'}) }
  const d = await r.json().catch(() => null);
  if (!r.ok || !d) throw fault(d?.error || (r.status == 401 || r.status == 403 ? L('O acesso expirou. Abra a página de novo.', 'Your session expired. Open the page again.') : L(`O Assis Files não respondeu (erro ${r.status}).`, `Assis Files didn’t respond (error ${r.status}).`)), d || {});
  return d;
}
/** Chama o servidor. Se a tarefa demorar, mostra o andamento com a opção de cancelar. */
async function api(path, body) {
  let d = await send('POST', path, body);
  if (!d.job) return d;
  const id = d.job; let stop = false, fails = 0;
  const t = tray(d.label, () => { stop = true });
  try {
    for (;;) {
      t.set(d.pos, d.total, d.label);
      try { d = await send('POST', 'job', {id, stop}); fails = 0 }
      catch (e) { if (e.need != 'offline' || ++fails > 20) throw e; await new Promise(r => setTimeout(r, 2000)); continue }
      if (d.job != id) return d;
    }
  } finally { t.end() }
}
/** Executa mostrando o erro, se houver. Devolve undefined quando falha. */
async function attempt(fn) { try { return await fn() } catch (e) { if (e.need != 'cancelled') toast(e.message, true); else toast(L('Cancelado', 'Cancelled')) } }

function tray(label, onstop) {
  const e = document.createElement('div');
  e.className = 'job';
  e.innerHTML = `<div class="tx"><b></b><small></small><i><u></u></i></div>${onstop ? `<button class="ib" aria-label="${L('Cancelar', 'Cancel')}">${ic('x', 18)}</button>` : ''}`;
  if (onstop) $('button', e).onclick = b => { onstop(); $('small', e).textContent = L('Cancelando…', 'Cancelling…'); b.currentTarget.disabled = true };
  $('#tray').append(e);
  const set = (pos, total, l = label) => {
    $('b', e).textContent = l;
    $('small', e).textContent = total ? `${size(pos)} ${L('de', 'of')} ${size(total)}` : pos ? size(pos) : L('Aguarde…', 'Please wait…');
    $('u', e).style.width = total ? Math.min(100, pos / total * 100) + '%' : '30%';
    e.classList.toggle('wait', !total);
  };
  set(0, 0);
  return {set, end: () => e.remove()};
}

// ---------- folhas, menus, avisos ----------
let toastT;
function toast(t, bad) { const e = $('#toast'); e.textContent = t; e.className = 'on' + (bad ? ' bad' : ''); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), bad ? 5000 : 2600) }

function sheet(title, body, foot = '', o = {}) {
  const back = document.createElement('div'), before = document.activeElement;
  back.className = 'back';
  back.innerHTML = `<div class="sheet ${o.cls || ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}"><header><h2>${esc(title)}</h2><button class="ib" data-x aria-label="${L('Fechar', 'Close')}">${ic('x')}</button></header><div class="body">${body}</div>${foot && `<footer>${foot}</footer>`}</div>`;
  const close = () => { if (!back.isConnected) return; back.remove(); removeEventListener('keydown', key, true); o.onclose?.(); if (!coarse.matches) before?.focus?.() };
  const key = e => {
    if ($('#layer').lastElementChild != back) return;
    if (e.key == 'Escape') { e.stopPropagation(); close() }
    if (e.key == 'Tab') {
      const f = $$('button:not(:disabled),input,textarea,select,[tabindex="0"]', back).filter(x => x.offsetParent), i = f.indexOf(document.activeElement);
      if (e.shiftKey ? i <= 0 : i == f.length - 1) { e.preventDefault(); f.at(e.shiftKey ? -1 : 0)?.focus() }
    }
  };
  back.addEventListener('pointerdown', e => { if (e.target == back) { e.preventDefault(); close() } });
  $('[data-x]', back).onclick = close;
  addEventListener('keydown', key, true);
  $('#layer').append(back);
  (o.focus ? $(o.focus, back) : $('[data-x]', back))?.focus({preventScroll: true});
  back.close = close;
  return back;
}
/** Pergunta com vários caminhos. buttons: [[valor, texto, classe]]. Devolve o valor ou null. */
function choose(title, html, buttons) {
  return new Promise(res => {
    let v = null;
    const s = sheet(title, html, buttons.map(([k, t, c], i) => `<button class="b grow ${c || ''}" data-i="${i}">${esc(t)}</button>`).join(''), {onclose: () => res(v), focus: `[data-i="${buttons.length - 1}"]`});
    $$('footer button', s).forEach(b => b.onclick = () => { v = buttons[b.dataset.i][0]; s.close() });
  });
}
const ask = (title, html, yes, danger) => choose(title, html, [[null, L('Cancelar', 'Cancel')], [true, yes, danger ? 'dan' : 'pri']]);

/** Pede um texto. "go" recebe o valor e pode lançar erro, que aparece na própria folha. */
function askText(title, label, value, yes, go, o = {}) {
  const s = sheet(title, `<form><label class="fl"><span>${esc(label)}</span><input type="text" value="${esc(value)}" autocapitalize="off" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="done"></label><p class="note" data-h></p><p class="err"></p></form>`,
    `<button class="b grow" data-n>${L('Cancelar', 'Cancel')}</button><button class="b pri grow" data-y>${esc(yes)}</button>`, {focus: 'input'});
  const inp = $('input', s), hint = () => { $('[data-h]', s).innerHTML = o.hint?.(inp.value.trim()) || '' };
  const dot = o.stem ? value.lastIndexOf('.') : -1;
  inp.setSelectionRange(0, dot > 0 ? dot : value.length);
  inp.oninput = hint; hint();
  const run = async () => {
    const b = $('[data-y]', s); b.disabled = true;
    try { await go(inp.value.trim()); s.close() } catch (e) { $('.err', s).textContent = e.message; b.disabled = false; inp.focus() }
  };
  $('form', s).onsubmit = e => { e.preventDefault(); run() };
  $('[data-n]', s).onclick = s.close; $('[data-y]', s).onclick = run;
}

/** Menu de ações: folha no celular, caixa ao lado do ponteiro no computador. items: [{i, t, s, go, dan, on} | null] */
function menu(items, at, title = '') {
  items = items.filter((x, i, a) => x !== undefined && x !== false && !(x === null && (!i || a[i - 1] === null)));
  const html = items.map((x, i) => x ? `<button role="menuitem" class="mi ${x.dan ? 'dan' : ''}" data-i="${i}">${ic(x.i)}<span>${esc(x.t)}${x.s ? `<small>${esc(x.s)}</small>` : ''}</span>${x.on ? ic('check', 18) : ''}</button>` : '<hr>').join('');
  if (narrow.matches) {
    const s = sheet(title || L('Opções', 'Options'), `<div class="menu" role="menu">${html}</div>`, '', {cls: 'ms'});
    $$('.mi', s).forEach(b => b.onclick = () => { s.close(); items[b.dataset.i].go() });
    return;
  }
  const m = document.createElement('div'), before = document.activeElement;
  m.className = 'menu pop'; m.setAttribute('role', 'menu'); m.innerHTML = html;
  $('#layer').append(m);
  const r = at.getBoundingClientRect ? at.getBoundingClientRect() : {left: at.x, right: at.x, bottom: at.y, top: at.y};
  const x = at.getBoundingClientRect && r.left + m.offsetWidth > innerWidth - 8 ? r.right - m.offsetWidth : r.left;
  m.style.left = Math.max(8, Math.min(x, innerWidth - m.offsetWidth - 8)) + 'px';
  m.style.top = (r.bottom + 4 + m.offsetHeight > innerHeight - 8 ? Math.max(8, r.top - m.offsetHeight - 4) : r.bottom + 4) + 'px';
  const off = () => { m.remove(); removeEventListener('pointerdown', out, true); removeEventListener('keydown', key, true); removeEventListener('blur', off) };
  const out = e => { if (!m.contains(e.target)) off() };
  const key = e => {
    const f = $$('.mi', m), i = f.indexOf(document.activeElement);
    if (e.key == 'Escape' || e.key == 'Tab') { e.preventDefault(); e.stopPropagation(); off(); before?.focus?.() }
    if (e.key == 'ArrowDown' || e.key == 'ArrowUp') { e.preventDefault(); e.stopPropagation(); f.at((i + (e.key == 'ArrowDown' ? 1 : -1)) % f.length)?.focus() }
  };
  addEventListener('pointerdown', out, true); addEventListener('keydown', key, true); addEventListener('blur', off);
  $$('.mi', m).forEach(b => b.onclick = () => { off(); items[b.dataset.i].go() });
  $('.mi', m)?.focus({preventScroll: true});
}
async function copyText(t, msg = L('Copiado', 'Copied')) {
  try { await navigator.clipboard.writeText(t) }
  catch {
    const a = document.createElement('textarea'), f = document.activeElement;
    a.value = t; a.style.cssText = 'position:fixed;opacity:0;top:0'; ($('#layer').lastElementChild || document.body).append(a); a.select();
    const ok = document.execCommand('copy'); a.remove(); f?.focus?.({preventScroll: true});
    if (!ok) return toast(L('O navegador não deixou copiar', 'The browser blocked copying'), true);
  }
  toast(msg);
}
const LV = {1: ['info', 'info'], 2: ['warn', 'alert'], 3: ['danger', 'alert']};
const warnBox = (w, extra = '') => w ? `<div class="wb ${LV[w.level][0]}">${ic(LV[w.level][1])}<div><b>${esc(w.label)}</b> ${esc(w.msg)}${extra}</div></div>` : '';
const empty = (i, t, s = '', b = '') => `<div class="empty">${ic(i, 38)}<b>${esc(t)}</b>${esc(s)}${b && `<div>${b}</div>`}</div>`;
