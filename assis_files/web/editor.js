'use strict';
// Arquivos abertos: abas, editor, salvar, comparar e histórico.
const fontSize = () => local.get('font', narrow.matches ? 14 : 13.5);
const wrapOn = () => local.get('wrap', narrow.matches);
const tab = () => S.tabs.find(t => t.path == S.tab);
const saveTabs = () => local.set('tabs', S.tabs.map(t => t.path));
const private_ = t => t.warn && ['Senhas', 'Chave privada', 'Interno do HA'].includes(t.warn.label);
const isYaml = p => /\.ya?ml$/i.test(p), inHA = p => p.startsWith('homeassistant/') && isYaml(p) && !/^homeassistant\/(esphome|custom_components|www)\//.test(p);

function drawTabs() {
  const e = $('#tabs');
  e.hidden = !S.tabs.length;
  e.innerHTML = `<div class="tab dir${S.tab ? '' : ' on'}"><button class="go" role="tab" aria-selected="${!S.tab}" data-dir>${ic(S.dir ? 'folder' : 'home', 17)}<span>${esc(S.dir ? label(S.dir) : 'Início')}</span></button></div>` +
    S.tabs.map(t => `<div class="tab${t.path == S.tab ? ' on' : ''}" data-t="${esc(t.path)}" title="${esc(disk(t.path))}"><button class="go" role="tab" aria-selected="${t.path == S.tab}"><span class="fi c-${t.cat || 'arquivo'}">${ic(t.cat || 'file', 16)}</span><span>${esc(base(t.path))}</span></button><button class="x${t.dirty ? ' dirty' : ''}" aria-label="Fechar ${esc(base(t.path))}${t.dirty ? ' (não salvo)' : ''}">${ic('x', 15)}</button></div>`).join('');
  $('.tab.on', e)?.scrollIntoView({block: 'nearest', inline: 'nearest'});
}
$('#tabs').onclick = e => {
  const t = e.target.closest('[data-t]');
  if (e.target.closest('[data-dir]')) return go({dir: S.dir});
  if (t) e.target.closest('.x') ? closeTab(S.tabs.find(x => x.path == t.dataset.t)) : go({file: t.dataset.t});
};
$('#tabs').onauxclick = e => { const t = e.target.closest('[data-t]'); if (t && e.button == 1) closeTab(S.tabs.find(x => x.path == t.dataset.t)) };

function dropTab(t) {
  const i = S.tabs.indexOf(t);
  if (i < 0) return;
  t.ed?.destroy(); t.el?.remove(); S.tabs.splice(i, 1); clearTimeout(t.dt); saveTabs();
  if (S.tab == t.path) { const n = S.tabs[i] || S.tabs[i - 1]; go(n ? {file: n.path} : {dir: S.dir || dirOf(t.path)}, true) } else drawTabs();
}
async function closeTab(t) {
  if (t.ed?.dirty()) {
    const c = await choose('Fechar sem salvar?', `<p><b>${esc(base(t.path))}</b> tem mudanças que não foram salvas.</p>`, [['drop', 'Descartar', 'dan'], ['save', 'Salvar', 'pri']]);
    if (!c || (c == 'save' && !await save(t))) return;
  }
  local.set('d:' + t.path, null);
  dropTab(t);
}
function renamedTab(t, p) {
  // a linguagem e os avisos dependem do nome: reabre já no caminho novo
  const on = S.tab == t.path;
  t.ed?.destroy(); t.el?.remove();
  Object.assign(t, {path: p, el: null, ed: null, dirty: false, ready: null});
  if (on) { S.tab = p; showDoc(p) }
  saveTabs();
}

async function showDoc(p, at) {
  let t = S.tabs.find(x => x.path == p);
  if (!t) { t = {path: p}; S.tabs.push(t); saveTabs() }
  local.set('recent', [p, ...local.get('recent', []).filter(x => x != p)].slice(0, 12));
  $$('#docs>.doc').forEach(d => d.hidden = d != t.el);
  if (!t.el) { t.el = document.createElement('div'); t.el.className = 'doc'; $('#docs').append(t.el) }
  t.el.hidden = false;
  drawTabs();
  if (!t.ready) { t.ready = openDoc(t); t.fresh = true } else if (!t.fresh) stale(t);
  await t.ready;
  t.fresh = false;
  if (at && t.ed) t.ed.goto(at[0], at[1], !coarse.matches);
}
async function openDoc(t, force) {
  t.el.innerHTML = '<div class="empty">Abrindo…</div>';
  let d;
  try { d = await api('read', {path: t.path, text: force}) }
  catch (e) {
    t.el.innerHTML = empty('bad', 'Não foi possível abrir', e.message, '<button class="b" data-r>Tentar de novo</button> <button class="b" data-c>Fechar</button>');
    $('[data-r]', t.el).onclick = () => { t.ready = openDoc(t) }; $('[data-c]', t.el).onclick = () => dropTab(t);
    return;
  }
  Object.assign(t, {cat: d.cat, etag: d.etag, enc: d.enc, eol: d.eol, view: d.view, warn: d.warn, size: d.size, time: d.time, dirty: false, saved: 0, problems: []});
  t.locked = d.view == 'fim' || !!d.warn?.locked;
  drawTabs();
  t.ed?.destroy(); t.ed = null;
  if (d.view != 'texto' && d.view != 'fim') return drawPreview(t);
  t.el.innerHTML = `<div class="eb"><span class="ep">${esc(disk(dirOf(t.path)))}</span><span class="sp"></span>
      <button class="ib" data-a="undo" title="Desfazer" aria-label="Desfazer">${ic('undo')}</button><button class="ib" data-a="redo" title="Refazer" aria-label="Refazer">${ic('redo')}</button><button class="ib" data-a="search" title="Localizar e substituir" aria-label="Localizar e substituir">${ic('search')}</button>
      <button class="ib w" data-a="diff" title="Ver mudanças" aria-label="Ver mudanças">${ic('diff')}</button><button class="ib w" data-a="history" title="Histórico" aria-label="Histórico">${ic('clock')}</button><button class="ib" data-a="more" aria-label="Mais opções">${ic('dots')}</button>
      <button class="b pri" data-a="save">${ic('save', 18)}Salvar</button></div>
    <div class="notes"></div><div class="cm"></div>
    <div class="keys" role="toolbar" aria-label="Teclas do editor">${[['undo', 'undo', 'Desfazer'], ['redo', 'redo', 'Refazer'], ['outdent', 'outdent', 'Recuar'], ['indent', 'indent', 'Avançar'], ['left', 'left', 'Esquerda'], ['right', 'right', 'Direita'], ['up', 'uparrow', 'Cima'], ['down', 'downarrow', 'Baixo']].map(([k, i, n]) => `<button data-k="${k}" aria-label="${n}">${ic(i, 18)}</button>`).join('')}${(isYaml(t.path) ? ['- ', ': ', '#', '"', "'", '{{ ', ' }}', '!secret ', '[', ']', '|', '_'] : ['{', '}', '(', ')', '[', ']', '"', "'", ';', ':', '=', '<', '>', '/', '#', '_']).map(x => `<button data-s="${esc(x)}">${esc(x.trim())}</button>`).join('')}</div>
    <div class="st"></div>`;
  const lint = /\.(ya?ml|json|webmanifest|py|toml|xml|svg)$/i.test(t.path) || t.path.includes('/.storage/');
  t.ed = CM.create({
    parent: $('.cm', t.el), doc: d.text, name: base(t.path), readOnly: t.locked, wrap: wrapOn(), onSave: () => save(t), onCursor: () => drawStatus(t),
    onChange: () => { const v = t.ed.dirty(); if (v != t.dirty) { t.dirty = v; drawTabs(); drawButtons(t) } else drawButtons(t); draft(t) },
    lint: lint && d.view == 'texto' && (async text => { const r = await api('check', {path: t.path, text}).catch(() => ({problems: t.problems})); t.problems = r.problems; drawStatus(t); return r.problems }),
    complete: isYaml(t.path) && suggest,
  });
  t.doc0 = d.text.replace(/\r\n/g, '\n');
  $('.eb', t.el).onclick = e => { const b = e.target.closest('[data-a]'); if (b) docActions[b.dataset.a](t, b) };
  const keys = $('.keys', t.el);
  keys.onpointerdown = e => { if (e.target.closest('button')) e.preventDefault() };  // mantém o teclado aberto
  keys.onclick = e => { const b = e.target.closest('button'); if (!b) return; const k = b.dataset.k; k ? (t.ed[k] ? t.ed[k]() : t.ed.move(k)) : t.ed.insert(b.dataset.s) };
  const old = local.get('d:' + t.path);
  if (old && old.text != t.doc0 && d.view == 'texto') t.draft = old; else { t.draft = null; if (old) local.set('d:' + t.path, null) }
  drawNotes(t); drawButtons(t); drawStatus(t);
}
function draft(t) {
  clearTimeout(t.dt);
  t.dt = setTimeout(() => { if (private_(t) || t.ed.size() > 400000) return; local.set('d:' + t.path, t.ed.dirty() ? {text: t.ed.text(), at: Date.now() / 1000} : null) }, 700);
}
function drawButtons(t) {
  const q = a => $(`.eb [data-a=${a}]`, t.el);
  q('save').disabled = !t.dirty; q('undo').disabled = !t.ed.canUndo(); q('redo').disabled = !t.ed.canRedo(); q('diff').disabled = !t.dirty;
  t.el.classList.toggle('locked', t.locked);
}
function drawNotes(t) {
  const n = $('.notes', t.el), out = [];
  if (t.draft) out.push(`<div class="wb info">${ic('edit')}<div><b>Rascunho</b> Há mudanças de ${when(t.draft.at)} que não foram salvas.</div><button class="b s" data-n="undraft">Descartar</button><button class="b s pri" data-n="draft">Recuperar</button></div>`);
  if (t.view == 'fim') out.push(`<div class="wb info">${ic('info')}<div><b>Arquivo grande</b> Tem ${size(t.size)}. Aqui aparece só o final, para leitura.</div><button class="b s" data-n="get">Baixar</button></div>`);
  else if (t.warn && !t.hush && !t.applied) out.push(warnBox(t.warn).replace(/<\/div>$/, (t.locked ? '<button class="b s" data-n="unlock">Liberar edição</button>' : '') + `<button class="ib" data-n="hush" aria-label="Fechar aviso">${ic('x', 16)}</button></div>`));
  if (t.eol == 'misto') out.push(`<div class="wb info">${ic('info')}<div>As quebras de linha deste arquivo estão misturadas. Ao salvar, ficam todas no padrão Linux.</div></div>`);
  if (t.applied) out.push(`<div class="wb info">${ic('ok')}<div><b>Salvo.</b> Para valer, verifique a configuração e recarregue o YAML.</div><button class="b s" data-n="ha">Verificar</button><button class="ib" data-n="done" aria-label="Fechar aviso">${ic('x', 16)}</button></div>`);
  n.innerHTML = out.join('');
  n.onclick = async e => {
    const a = e.target.closest('[data-n]')?.dataset.n;
    if (a == 'hush') t.hush = true; else if (a == 'done') t.applied = false;
    else if (a == 'get') return download([t.path]);
    else if (a == 'ha') { t.applied = false; checkHA() }
    else if (a == 'draft') { t.locked = false; t.ed.lock(false); t.ed.replace(t.draft.text); t.draft = null }
    else if (a == 'undraft') { t.draft = null; local.set('d:' + t.path, null) }
    else if (a == 'unlock') { if (!await ask('Liberar a edição?', warnBox(t.warn), 'Liberar', t.warn.level > 2)) return; t.locked = false; t.hush = true; t.ed.lock(false); drawButtons(t); drawStatus(t) }
    else return;
    drawNotes(t);
  };
}
function drawStatus(t) {
  const c = t.ed?.cursor(), e = $('.st', t.el);
  if (!c || !e) return;
  const er = t.problems?.filter(p => p.sev == 'error').length || 0, wa = (t.problems?.length || 0) - er;
  e.innerHTML = `${er || wa ? `<button class="pb ${er ? 'e' : 'w'}">${ic('alert', 14)}${er ? plural(er, 'erro', 'erros') : plural(wa, 'aviso', 'avisos')}</button>` : ''}<span>Linha ${c.line}, coluna ${c.col}${c.sel ? ` (${c.sel} marcados)` : ''}</span><span class="sp"></span>${t.locked ? `<span>${ic('lock', 13)}Só leitura</span>` : ''}${t.saved ? `<span class="sv">Salvo às ${hour(t.saved)}</span>` : ''}<span class="w">${esc(CM.langName(base(t.path)))}</span><span class="w">${{'utf-8': 'UTF-8', 'utf-8-sig': 'UTF-8 BOM', 'utf-16': 'UTF-16', 'latin-1': 'Latin-1'}[t.enc] || ''}</span><span class="w">${t.eol == 'crlf' ? 'Windows (CRLF)' : 'Linux (LF)'}</span>`;
  const b = $('.pb', e);
  if (b) b.onclick = () => { const s = sheet('Problemas', `<div class="list">${t.problems.map((p, i) => `<button class="item" data-i="${i}"><span class="tx"><b>Linha ${p.line}</b><small class="wr">${esc(p.msg)}</small></span></button>`).join('')}</div>`); $$('[data-i]', s).forEach(x => x.onclick = () => { s.close(); const p = t.problems[x.dataset.i]; t.ed.goto(p.line, p.col) }) };
}
function drawPreview(t) {
  const u = `api/ver/${b64(t.path)}?v=${t.etag}`, name = base(t.path);
  const body = t.view == 'imagem' ? `<img src="${u}" alt="${esc(name)}">` : t.view == 'audio' ? `<audio controls src="${u}"></audio>` : t.view == 'video' ? `<video controls playsinline src="${u}"></video>` : t.view == 'pdf' && !coarse.matches ? `<iframe src="${u}" title="${esc(name)}"></iframe>`
    : empty(t.cat, t.view == 'pdf' ? 'PDF' : 'Este arquivo não é texto', t.view == 'pdf' ? 'Baixe para abrir no leitor do seu aparelho.' : 'Mudar aqui estragaria o conteúdo. Baixe para abrir no programa certo.');
  t.el.innerHTML = `<div class="eb"><span class="ep">${esc(disk(dirOf(t.path)))}</span><span class="sp"></span><small>${size(t.size)}</small>${/\.svg$/i.test(name) ? `<button class="b" data-a="text">${ic('codigo', 18)}Editar</button>` : ''}${S.packs.some(e => name.toLowerCase().endsWith(e)) ? `<button class="b" data-a="unzip">${ic('pacote', 18)}Extrair</button>` : ''}<button class="b pri" data-a="get">${ic('down', 18)}Baixar</button></div>
    ${warnBox(t.warn)}<div class="pv ${t.view}">${body}</div>`;
  $('.eb', t.el).onclick = e => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a == 'get') download([t.path]);
    if (a == 'text') t.ready = openDoc(t, true);
    if (a == 'unzip') attempt(async () => { const d = await api('unzip', {path: t.path}); go({dir: dirOf(t.path)}); await refresh(); toast('Extraído em ' + base(d.path)) });
  };
  $('img,video,audio', t.el)?.addEventListener('error', () => { $('.pv', t.el).innerHTML = empty(t.cat, 'O navegador não abre este formato', 'Baixe para abrir no seu aparelho.') });
}

/** Se o arquivo mudou no disco: sem edição pendente, relê; com edição, quem decide é a pessoa, ao salvar. */
async function stale(t) {
  if (!t.etag || t.dirty || t.view == 'fim') return;
  const d = await api('stat', {path: t.path}).catch(() => null);
  if (!d || d.etag == t.etag || t.dirty) return;
  if (!t.ed) { t.ready = openDoc(t); return }
  await reload(t); toast('Relido: o arquivo mudou no disco');
}
async function reload(t) {
  const d = await attempt(() => api('read', {path: t.path, text: true}));
  if (!d || d.text == null) return;
  t.doc0 = d.text.replace(/\r\n/g, '\n');
  t.ed.replace(t.doc0, true);
  Object.assign(t, {etag: d.etag, enc: d.enc, eol: d.eol, dirty: false});
  local.set('d:' + t.path, null); drawTabs(); drawButtons(t); drawStatus(t);
}

// ---------- salvar ----------
async function save(t, o = {}) {
  if (!t?.ed || t.saving || (!t.ed.dirty() && !o.force)) return true;
  if (S.settings.review && !o.reviewed && !await diffSheet('Conferir antes de salvar', base(t.path), t.doc0, t.ed.text(), [[null, 'Voltar'], [true, 'Salvar', 'pri']])) return false;
  t.saving = true;
  const snap = t.ed.snapshot(), text = snap.toString(), again = x => { t.saving = false; return save(t, {...o, reviewed: true, ...x}) };
  try {
    const d = await api('save', {path: t.path, text, etag: t.etag, enc: o.enc || t.enc, eol: t.eol, force: o.force, unchecked: o.unchecked});
    t.ed.markClean(snap);
    Object.assign(t, {etag: d.etag, size: d.size, saved: Date.now() / 1000, enc: o.enc || t.enc, eol: t.eol == 'misto' ? 'lf' : t.eol, dirty: t.ed.dirty(), doc0: text, draft: null, applied: inHA(t.path)});
    clearTimeout(t.dt); local.set('d:' + t.path, null);
    if (t.dirty) draft(t);
    drawTabs(); drawButtons(t); drawNotes(t); drawStatus(t);
    toast(d.kept ? 'Salvo, com backup da versão anterior' : 'Salvo');
    if (D.has(dirOf(t.path))) load(dirOf(t.path), true).then(drawTree).catch(() => {});
    return true;
  } catch (e) {
    if (e.need == 'invalid') {
      const c = await choose('O arquivo tem um erro', `${warnBox({level: 2, label: `Linha ${e.body.line}.`, msg: e.message.replace(/^Linha \d+: /, '')})}<p>Se salvar assim, quem usa este arquivo pode não conseguir ler.</p>`, [['go', 'Salvar assim mesmo', 'dan'], ['fix', 'Ir para o erro', 'pri']]);
      if (c == 'go') return again({unchecked: true});
      if (c == 'fix') t.ed.goto(e.body.line, e.body.col);
    } else if (e.need == 'changed') {
      const c = await choose('O arquivo mudou no disco', '<p>Outro programa ou pessoa salvou este arquivo depois que você abriu.</p>', [['load', 'Descartar o meu', 'dan'], ['over', 'Salvar o meu'], ['diff', 'Comparar', 'pri']]);
      if (c == 'over') return again({force: true});
      if (c == 'load') await reload(t);
      if (c == 'diff') {
        const now = await attempt(() => api('read', {path: t.path, text: true}));
        if (now?.text != null && await diffSheet('Do disco para o seu', base(t.path), now.text, text, [[null, 'Voltar'], [true, 'Salvar o meu', 'pri']])) return again({force: true});
      }
    } else if (e.need == 'gone') { if (await ask('O arquivo não existe mais', `<p>${esc(e.message)}</p>`, 'Criar de novo')) return again({force: true}) }
    else if (e.need == 'utf8') { if (await ask('Mudar para UTF-8?', `<p>${esc(e.message)}</p><p>O Home Assistant usa UTF-8.</p>`, 'Salvar em UTF-8')) return again({enc: 'utf-8'}) }
    else toast(e.message, true);
    return false;
  } finally { t.saving = false }
}

const docActions = {
  save: t => save(t), undo: t => t.ed.undo(), redo: t => t.ed.redo(), search: t => t.ed.search(), history: t => history_(t.path),
  diff: t => diffSheet('Mudanças não salvas', base(t.path), t.doc0, t.ed.text(), [[null, 'Voltar'], ['save', 'Salvar', 'pri']]).then(v => v && save(t, {reviewed: true})),
  more: (t, at) => menu([
    narrow.matches && t.dirty && {i: 'diff', t: 'Ver mudanças', go: () => docActions.diff(t)}, narrow.matches && {i: 'clock', t: 'Histórico', go: () => history_(t.path)},
    {i: 'shield', t: 'Backup antes de salvar', s: S.settings.backup ? 'Ligado: a versão anterior fica no histórico' : 'Desligado', on: S.settings.backup, go: toggleBackup}, null,
    {i: 'right', t: 'Ir para a linha', go: () => askText('Ir para a linha', `De 1 a ${t.ed.cursor().lines}`, String(t.ed.cursor().line), 'Ir', async v => { if (!/^\d+$/.test(v)) throw Error('Digite um número.'); setTimeout(() => t.ed.goto(+v)) })},
    {i: 'wrap', t: 'Quebrar linhas longas', on: wrapOn(), go: () => { local.set('wrap', !wrapOn()); S.tabs.forEach(x => x.ed?.wrap(wrapOn())) }},
    {i: 'plus', t: 'Aumentar a letra', go: () => setFont(1)}, {i: 'edit', t: 'Diminuir a letra', go: () => setFont(-1)}, null,
    inHA(t.path) && {i: 'ok', t: 'Verificar a configuração', s: 'Do Home Assistant', go: checkHA},
    t.dirty && {i: 'undo', t: 'Descartar mudanças', dan: true, go: async () => { if (await ask('Descartar mudanças?', '<p>O texto volta ao que está salvo.</p>', 'Descartar', true)) reload(t) }},
    {i: 'folder', t: 'Mostrar na pasta', go: () => go({dir: dirOf(t.path)})}, {i: 'down', t: 'Baixar', go: () => download([t.path])},
    {i: 'star', t: S.favs.includes(t.path) ? 'Tirar dos favoritos' : 'Pôr nos favoritos', go: () => favorite(t.path, !S.favs.includes(t.path))}, {i: 'copy', t: 'Copiar o caminho', go: () => copyText(disk(t.path))}, {i: 'x', t: 'Fechar', go: () => closeTab(t)},
  ], at, base(t.path)),
};
async function toggleBackup() {
  if (S.settings.backup && !await ask('Desligar o backup?', '<p>Sem ele, salvar por cima não terá volta. Vale para todos os arquivos.</p>', 'Desligar', true)) return;
  const s = await attempt(() => api('settings', {backup: !S.settings.backup}));
  if (s) { S.settings = s; toast(s.backup ? 'Backup ligado' : 'Backup desligado') }
}
function setFont(d) { local.set('font', Math.min(24, Math.max(10, Math.round(fontSize() + d)))); applyFont() }
const applyFont = () => { document.documentElement.style.setProperty('--fs', fontSize() + 'px'); S.tabs.forEach(t => t.ed?.view.requestMeasure()) };

// ---------- sugestões ----------
let words;
const TAGS = ['!include ', '!secret ', '!include_dir_list ', '!include_dir_named ', '!include_dir_merge_list ', '!include_dir_merge_named ', '!env_var '];
async function suggest(c) {
  const g = c.matchBefore(/![\w]*$/);
  if (g) return {from: g.from, options: TAGS.map(t => ({label: t.trim(), apply: t, type: 'keyword'})), validFor: /^!\w*$/};
  const w = c.matchBefore(/[\w.]+$/);
  if (!w || (!c.explicit && w.text.length < 2)) return null;
  words ||= api('ha/words').catch(() => { setTimeout(() => { words = null }, 60000); return null });
  const d = await words;
  if (!d) return null;
  const line = c.state.doc.lineAt(c.pos).text;
  const options = /\b(action|service):\s*\S*$/.test(line.slice(0, c.pos - c.state.doc.lineAt(c.pos).from)) ? d.actions.map(label => ({label, type: 'function'})) : d.entities.map(([label, detail]) => ({label, detail, type: 'variable'}));
  return {from: w.from, options, validFor: /^[\w.]*$/};
}

// ---------- comparar e histórico ----------
function diffSheet(title, name, before, after, buttons = []) {
  return new Promise(res => {
    let v = null;
    const s = sheet(title, before === null || after === null ? empty('file', 'Este arquivo não é texto', 'Não dá para comparar.') : before === after ? empty('ok', 'Nada mudou', 'Os dois lados são iguais.') : `<div class="leg"><span class="a">Antes</span><span class="d">Depois</span></div><div class="df"></div>`,
      buttons.map(([, t, c], i) => `<button class="b grow ${c || ''}" data-i="${i}">${esc(t)}</button>`).join(''), {cls: 'full', onclose: () => { m?.destroy(); res(v) }});
    const m = $('.df', s) && CM.diff({parent: $('.df', s), before, after, name, split: innerWidth > 1000});
    $$('footer button', s).forEach(b => b.onclick = () => { v = buttons[b.dataset.i][0]; s.close() });
  });
}
async function history_(p) {
  const d = await attempt(() => api('versions', {path: p}));
  if (!d) return;
  const l = [...d.versions.map(v => ({...v, k: 'v'})), ...d.commits.map(c => ({...c, k: 'c'}))].sort((a, b) => b.time - a.time);
  const s = sheet('Histórico de ' + base(p), `${l.length ? `<div class="list">${l.map((v, i) => `<button class="item" data-i="${i}"><span class="av">${ic(v.k == 'v' ? 'shield' : 'git', 19)}</span><span class="tx"><b>${v.k == 'v' ? when(v.time) : esc(v.msg)}</b><small>${v.k == 'v' ? `${esc(v.why)} · ${size(v.size)}` : 'Git · ' + when(v.time)}${v.user ? ' · ' + esc(v.user) : ''}</small></span>${ic('right', 18)}</button>`).join('')}</div>`
    : empty('clock', 'Nenhuma versão guardada', 'A cada edição salva, a versão anterior aparece aqui.')}`, `<button class="b grow" data-k>${ic('shield', 18)}Guardar a versão atual</button>`);
  $('[data-k]', s).onclick = async () => { if (await attempt(() => api('version/keep', {path: p}))) { s.close(); toast('Versão guardada'); history_(p) } };
  $$('[data-i]', s).forEach(b => b.onclick = () => attempt(async () => {
    const v = l[b.dataset.i], now = await api('read', {path: p, text: true}).catch(() => ({text: ''}));
    const g = v.k == 'c' && (await api('git/repos', {path: p})).repos.filter(r => p.startsWith(r + '/')).sort((a, b) => b.length - a.length)[0], rel = g && p.slice(g.length + 1);
    const old = v.k == 'v' ? (await api('version', {id: v.id})).text : (await api('git/diff', {repo: g, path: rel, commit: v.id})).after;
    const norm = x => x?.replace(/\r\n/g, '\n') ?? null;
    if (!await diffSheet(`Se restaurar: ${when(v.time)}`, base(p), norm(now.text), norm(old), [[null, 'Voltar'], [true, 'Restaurar esta versão', 'pri']])) return;
    const t = S.tabs.find(t => t.path == p);
    if (t?.ed?.dirty() && !await ask('Descartar o que não foi salvo?', '<p>O arquivo está aberto com mudanças não salvas. Restaurar vai descartá-las.</p>', 'Restaurar', true)) return;
    v.k == 'v' ? await api('version/restore', {id: v.id}) : await api('git/restore', {repo: g, path: rel, commit: v.id});
    s.close();
    if (t?.ed) await reload(t); else if (t) t.ready = openDoc(t);
    refresh(); toast('Versão restaurada. A anterior também ficou no histórico.');
  }));
}

// ---------- Home Assistant ----------
async function checkHA() {
  const d = await attempt(() => api('ha/check'));
  if (!d) return;
  if (!d.ok) return void sheet('A configuração tem erro', `${warnBox({level: 3, label: 'Não reinicie agora.', msg: 'O Home Assistant pode não voltar até isto ser corrigido.'})}<pre class="code">${esc(d.errors)}</pre>`);
  if (await ask('Configuração válida', `<div class="wb good">${ic('ok')}<div>O Home Assistant leu os arquivos sem erros.</div></div>${d.warnings ? `<pre class="code">${esc(d.warnings)}</pre>` : ''}<p class="note">Recarregar aplica automações, scripts, cenas e outros itens em YAML. Mudanças em integrações pedem reiniciar o Home Assistant.</p>`, 'Recarregar o YAML') && await attempt(() => api('ha/reload'))) toast('YAML recarregado');
}
