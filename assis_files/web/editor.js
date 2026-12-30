'use strict';
// Arquivos abertos: abas, editor, salvar, comparar e histórico.
const fontSize = () => local.get('font', 13);
const wrapOn = () => local.get('wrap', narrow.matches);
const tab = () => S.tabs.find(t => t.path == S.tab);
const saveTabs = () => local.set('tabs', S.tabs.map(t => t.path));
const private_ = t => t.warn?.secret;
const isYaml = p => /\.ya?ml$/i.test(p), inHA = p => p.startsWith('homeassistant/') && isYaml(p) && !/^homeassistant\/(esphome|custom_components|www)\//.test(p);

function drawTabs() {
  const e = $('#tabs');
  e.hidden = !S.tabs.length;
  e.innerHTML = `<div class="tab dir${S.tab ? '' : ' on'}"><button class="go" role="tab" aria-selected="${!S.tab}" data-dir>${ic(S.dir ? 'folder' : 'home', 17)}<span>${esc(S.dir ? label(S.dir) : L('Início', 'Home'))}</span></button></div>` +
    S.tabs.map(t => `<div class="tab${t.path == S.tab ? ' on' : ''}" data-t="${esc(t.path)}" title="${esc(disk(t.path))}"><button class="go" role="tab" aria-selected="${t.path == S.tab}"><span class="fi c-${t.cat || L('arquivo', 'file')}">${ic(t.cat || 'file', 16)}</span><span>${esc(base(t.path))}</span></button><button class="x${t.dirty ? ' dirty' : ''}" aria-label="${L('Fechar ', 'Close ')}${esc(base(t.path))}${t.dirty ? L(' (não salvo)', ' (not saved)') : ''}">${ic('x', 15)}</button></div>`).join('');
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
    const c = await choose(L('Fechar sem salvar?', 'Close without saving?'), `<p><b>${esc(base(t.path))}</b>${L(' tem mudanças que não foram salvas.', ' has unsaved changes.')}</p>`, [['drop', L('Descartar', 'Discard'), 'dan'], ['save', L('Salvar', 'Save'), 'pri']]);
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
  t.el.innerHTML = `<div class="empty">${L('Abrindo…', 'Opening…')}</div>`;
  let d;
  try { d = await api('read', {path: t.path, text: force}) }
  catch (e) {
    t.el.innerHTML = empty('bad', L('Não foi possível abrir', 'Couldn’t open'), e.message, `<button class="b" data-r>${L('Tentar de novo', 'Try again')}</button> <button class="b" data-c>${L('Fechar', 'Close')}</button>`);
    $('[data-r]', t.el).onclick = () => { t.ready = openDoc(t) }; $('[data-c]', t.el).onclick = () => dropTab(t);
    return;
  }
  Object.assign(t, {cat: d.cat, etag: d.etag, enc: d.enc, eol: d.eol, view: d.view, warn: d.warn, size: d.size, time: d.time, dirty: false, saved: 0, problems: []});
  t.locked = d.view == 'fim' || !!d.warn?.locked;
  drawTabs();
  t.ed?.destroy(); t.ed = null;
  if (d.view != 'texto' && d.view != 'fim') return drawPreview(t);
  t.el.innerHTML = `<div class="eb">${address(t.path, 'ep')}<span class="sp"></span>
      <button class="ib" data-a="undo" title="${L('Desfazer', 'Undo')}" aria-label="${L('Desfazer', 'Undo')}">${ic('undo')}</button><button class="ib" data-a="redo" title="${L('Refazer', 'Redo')}" aria-label="${L('Refazer', 'Redo')}">${ic('redo')}</button><button class="ib" data-a="search" title="${L('Localizar e substituir', 'Find and replace')}" aria-label="${L('Localizar e substituir', 'Find and replace')}">${ic('search')}</button>
      <button class="ib w" data-a="diff" title="${L('Ver mudanças', 'View changes')}" aria-label="${L('Ver mudanças', 'View changes')}">${ic('diff')}</button><button class="ib w" data-a="history" title="${L('Histórico', 'History')}" aria-label="${L('Histórico', 'History')}">${ic('clock')}</button><button class="ib" data-a="more" aria-label="${L('Mais opções', 'More options')}">${ic('dots')}</button>
      <button class="b pri" data-a="save">${ic('save', 18)}${L('Salvar', 'Save')}</button></div>
    <div class="notes"></div><div class="cm"></div>
    <div class="keys" role="toolbar" aria-label="${L('Teclas do editor', 'Editor keys')}">${[['undo', 'undo', L('Desfazer', 'Undo')], ['redo', 'redo', L('Refazer', 'Redo')], ['outdent', 'outdent', L('Recuar', 'Outdent')], ['indent', 'indent', L('Avançar', 'Indent')], ['left', 'left', L('Esquerda', 'Left')], ['right', 'right', L('Direita', 'Right')], ['up', 'uparrow', L('Cima', 'Up')], ['down', 'downarrow', L('Baixo', 'Down')]].map(([k, i, n]) => `<button data-k="${k}" aria-label="${n}">${ic(i, 18)}</button>`).join('')}${(isYaml(t.path) ? ['- ', ': ', '#', '"', "'", '{{ ', ' }}', '!secret ', '[', ']', '|', '_'] : ['{', '}', '(', ')', '[', ']', '"', "'", ';', ':', '=', '<', '>', '/', '#', '_']).map(x => `<button data-s="${esc(x)}">${esc(x.trim())}</button>`).join('')}</div>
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
  if (t.draft) out.push(`<div class="wb info">${ic('edit')}<div><b>${L('Rascunho', 'Draft')}</b>${L(' Há mudanças de ', ' There are changes from ')}${when(t.draft.at)}${L(' que não foram salvas.', ' that weren’t saved.')}</div><button class="b s" data-n="undraft">${L('Descartar', 'Discard')}</button><button class="b s pri" data-n="draft">${L('Recuperar', 'Recover')}</button></div>`);
  if (t.view == 'fim') out.push(`<div class="wb info">${ic('info')}<div><b>${L('Arquivo grande', 'Large file')}</b>${L(' Tem ', ' It’s ')}${size(t.size)}${L('. Aqui aparece só o final, para leitura.', '. Only the end is shown here, read-only.')}</div><button class="b s" data-n="get">${L('Baixar', 'Download')}</button></div>`);
  else if (t.warn && !t.hush && !t.applied) out.push(warnBox(t.warn).replace(/<\/div>$/, (t.locked ? `<button class="b s" data-n="unlock">${L('Liberar edição', 'Unlock editing')}</button>` : '') + `<button class="ib" data-n="hush" aria-label="${L('Fechar aviso', 'Dismiss')}">${ic('x', 16)}</button></div>`));
  if (t.eol == 'misto') out.push(`<div class="wb info">${ic('info')}<div>${L('As quebras de linha deste arquivo estão misturadas. Ao salvar, ficam todas no padrão Linux.', 'This file has mixed line endings. Saving converts them all to the Linux format.')}</div></div>`);
  if (t.applied) out.push(`<div class="wb info">${ic('ok')}<div><b>${L('Salvo.', 'Saved.')}</b>${L(' Para valer, verifique a configuração e recarregue o YAML.', ' To apply it, check the configuration and reload the YAML.')}</div><button class="b s" data-n="ha">${L('Verificar', 'Check')}</button><button class="ib" data-n="done" aria-label="${L('Fechar aviso', 'Dismiss')}">${ic('x', 16)}</button></div>`);
  n.innerHTML = out.join('');
  n.onclick = async e => {
    const a = e.target.closest('[data-n]')?.dataset.n;
    if (a == 'hush') t.hush = true; else if (a == 'done') t.applied = false;
    else if (a == 'get') return download([t.path]);
    else if (a == 'ha') { t.applied = false; checkHA() }
    else if (a == 'draft') { t.locked = false; t.ed.lock(false); t.ed.replace(t.draft.text); t.draft = null }
    else if (a == 'undraft') { t.draft = null; local.set('d:' + t.path, null) }
    else if (a == 'unlock') { if (!await ask(L('Liberar a edição?', 'Unlock editing?'), warnBox(t.warn), L('Liberar', 'Unlock'), t.warn.level > 2)) return; t.locked = false; t.hush = true; t.ed.lock(false); drawButtons(t); drawStatus(t) }
    else return;
    drawNotes(t);
  };
}
function drawStatus(t) {
  const c = t.ed?.cursor(), e = $('.st', t.el);
  if (!c || !e) return;
  const er = t.problems?.filter(p => p.sev == 'error').length || 0, wa = (t.problems?.length || 0) - er;
  e.innerHTML = `${er || wa ? `<button class="pb ${er ? 'e' : 'w'}">${ic('alert', 14)}${er ? plural(er, L('erro', 'error'), L('erros', 'errors')) : plural(wa, L('aviso', 'warning'), L('avisos', 'warnings'))}</button>` : ''}<span>${L('Linha ', 'Line ')}${c.line}${L(', coluna ', ', column ')}${c.col}${c.sel ? ` (${c.sel} ${L('marcados', 'selected')})` : ''}</span><span class="sp"></span>${t.locked ? `<span>${ic('lock', 13)}${L('Só leitura', 'Read-only')}</span>` : ''}${t.saved ? `<span class="sv">${L('Salvo às ', 'Saved at ')}${hour(t.saved)}</span>` : ''}<span class="w">${CM.langName(base(t.path)) || L('Texto', 'Text')}</span><span class="w">${{'utf-8': 'UTF-8', 'utf-8-sig': 'UTF-8 BOM', 'utf-16': 'UTF-16', 'latin-1': 'Latin-1'}[t.enc] || ''}</span><span class="w">${t.eol == 'crlf' ? 'Windows (CRLF)' : 'Linux (LF)'}</span>`;
  const b = $('.pb', e);
  if (b) b.onclick = () => { const s = sheet(L('Problemas', 'Problems'), `<div class="list">${t.problems.map((p, i) => `<button class="item" data-i="${i}"><span class="tx"><b>${L('Linha ', 'Line ')}${p.line}</b><small class="wr">${esc(p.msg)}</small></span></button>`).join('')}</div>`); $$('[data-i]', s).forEach(x => x.onclick = () => { s.close(); const p = t.problems[x.dataset.i]; t.ed.goto(p.line, p.col) }) };
}
function drawPreview(t) {
  const u = `api/ver/${b64(t.path)}?v=${t.etag}`, name = base(t.path);
  const body = t.view == 'imagem' ? `<img src="${u}" alt="${esc(name)}">` : t.view == 'audio' ? `<audio controls src="${u}"></audio>` : t.view == 'video' ? `<video controls playsinline src="${u}"></video>` : t.view == 'pdf' && !coarse.matches ? `<iframe src="${u}" title="${esc(name)}"></iframe>`
    : empty(t.cat, t.view == 'pdf' ? 'PDF' : L('Este arquivo não é texto', 'This isn’t a text file'), t.view == 'pdf' ? L('Baixe para abrir no leitor do seu aparelho.', 'Download it to open in your device’s reader.') : L('Mudar aqui estragaria o conteúdo. Baixe para abrir no programa certo.', 'Editing it here would corrupt it. Download it to open in the right program.'));
  t.el.innerHTML = `<div class="eb">${address(t.path, 'ep')}<span class="sp"></span><small>${size(t.size)}</small>${/\.svg$/i.test(name) ? `<button class="b" data-a="text">${ic('codigo', 18)}${L('Editar', 'Edit')}</button>` : ''}${S.packs.some(e => name.toLowerCase().endsWith(e)) ? `<button class="b" data-a="unzip">${ic('pacote', 18)}${L('Extrair', 'Extract')}</button>` : ''}<button class="b pri" data-a="get">${ic('down', 18)}${L('Baixar', 'Download')}</button></div>
    ${warnBox(t.warn)}<div class="pv ${t.view}">${body}</div>`;
  $('.eb', t.el).onclick = e => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a == 'get') download([t.path]);
    if (a == 'text') t.ready = openDoc(t, true);
    if (a == 'unzip') attempt(async () => { const d = await api('unzip', {path: t.path}); go({dir: dirOf(t.path)}); await refresh(); toast(L('Extraído em ', 'Extracted to ') + base(d.path)) });
  };
  $('img,video,audio', t.el)?.addEventListener('error', () => { $('.pv', t.el).innerHTML = empty(t.cat, L('O navegador não abre este formato', 'The browser can’t open this format'), L('Baixe para abrir no seu aparelho.', 'Download it to open on your device.')) });
}

/** Se o arquivo mudou no disco: sem edição pendente, relê; com edição, quem decide é a pessoa, ao salvar. */
async function stale(t) {
  if (!t.etag || t.dirty || t.view == 'fim') return;
  const d = await api('stat', {path: t.path}).catch(() => null);
  if (!d || d.etag == t.etag || t.dirty) return;
  if (!t.ed) { t.ready = openDoc(t); return }
  await reload(t); toast(L('Relido: o arquivo mudou no disco', 'Reloaded: the file changed on disk'));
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
  if (S.settings.review && !o.reviewed && !await diffSheet(L('Conferir antes de salvar', 'Review before saving'), base(t.path), t.doc0, t.ed.text(), [[null, L('Voltar', 'Back')], [true, L('Salvar', 'Save'), 'pri']])) return false;
  t.saving = true;
  const snap = t.ed.snapshot(), text = snap.toString(), again = x => { t.saving = false; return save(t, {...o, reviewed: true, ...x}) };
  try {
    const d = await api('save', {path: t.path, text, etag: t.etag, enc: o.enc || t.enc, eol: t.eol, force: o.force, unchecked: o.unchecked});
    t.ed.markClean(snap);
    Object.assign(t, {etag: d.etag, size: d.size, saved: Date.now() / 1000, enc: o.enc || t.enc, eol: t.eol == 'misto' ? 'lf' : t.eol, dirty: t.ed.dirty(), doc0: text, draft: null, applied: inHA(t.path)});
    clearTimeout(t.dt); local.set('d:' + t.path, null);
    if (t.dirty) draft(t);
    drawTabs(); drawButtons(t); drawNotes(t); drawStatus(t);
    toast(d.kept ? L('Salvo, com backup da versão anterior', 'Saved, previous version backed up') : L('Salvo', 'Saved'));
    if (D.has(dirOf(t.path))) load(dirOf(t.path), true).then(drawTree).catch(() => {});
    return true;
  } catch (e) {
    if (e.need == 'invalid') {
      const c = await choose(L('O arquivo tem um erro', 'The file has an error'), `${warnBox({level: 2, label: `${L('Linha', 'Line')} ${e.body.line}.`, msg: e.message.replace(/^(Linha|Line) \d+: /, '')})}<p>${L('Se salvar assim, quem usa este arquivo pode não conseguir ler.', 'If you save it like this, whatever uses this file may not be able to read it.')}</p>`, [['go', L('Salvar assim mesmo', 'Save anyway'), 'dan'], ['fix', L('Ir para o erro', 'Go to the error'), 'pri']]);
      if (c == 'go') return again({unchecked: true});
      if (c == 'fix') t.ed.goto(e.body.line, e.body.col);
    } else if (e.need == 'changed') {
      const c = await choose(L('O arquivo mudou no disco', 'The file changed on disk'), `<p>${L('Outro programa ou pessoa salvou este arquivo depois que você abriu.', 'Another program or person saved this file after you opened it.')}</p>`, [['load', L('Descartar o meu', 'Discard mine'), 'dan'], ['over', L('Salvar o meu', 'Save mine')], ['diff', L('Comparar', 'Compare'), 'pri']]);
      if (c == 'over') return again({force: true});
      if (c == 'load') await reload(t);
      if (c == 'diff') {
        const now = await attempt(() => api('read', {path: t.path, text: true}));
        if (now?.text != null && await diffSheet(L('Do disco para o seu', 'From disk to yours'), base(t.path), now.text, text, [[null, L('Voltar', 'Back')], [true, L('Salvar o meu', 'Save mine'), 'pri']])) return again({force: true});
      }
    } else if (e.need == 'gone') { if (await ask(L('O arquivo não existe mais', 'The file no longer exists'), `<p>${esc(e.message)}</p>`, L('Criar de novo', 'Create again'))) return again({force: true}) }
    else if (e.need == 'utf8') { if (await ask(L('Mudar para UTF-8?', 'Switch to UTF-8?'), `<p>${esc(e.message)}</p><p>${L('O Home Assistant usa UTF-8.', 'Home Assistant uses UTF-8.')}</p>`, L('Salvar em UTF-8', 'Save as UTF-8'))) return again({enc: 'utf-8'}) }
    else toast(e.message, true);
    return false;
  } finally { t.saving = false }
}

const docActions = {
  save: t => save(t), undo: t => t.ed.undo(), redo: t => t.ed.redo(), search: t => t.ed.search(), history: t => history_(t.path),
  diff: t => diffSheet(L('Mudanças não salvas', 'Unsaved changes'), base(t.path), t.doc0, t.ed.text(), [[null, L('Voltar', 'Back')], ['save', L('Salvar', 'Save'), 'pri']]).then(v => v && save(t, {reviewed: true})),
  more: (t, at) => menu([
    narrow.matches && t.dirty && {i: 'diff', t: L('Ver mudanças', 'View changes'), go: () => docActions.diff(t)}, narrow.matches && {i: 'clock', t: L('Histórico', 'History'), go: () => history_(t.path)},
    {i: 'shield', t: L('Backup antes de salvar', 'Back up before saving'), s: S.settings.backup ? L('Ligado: a versão anterior fica no histórico', 'On: the previous version is kept in the history') : L('Desligado', 'Off'), on: S.settings.backup, go: toggleBackup}, null,
    {i: 'right', t: L('Ir para a linha', 'Go to line'), go: () => askText(L('Ir para a linha', 'Go to line'), `${L('De 1 a', 'From 1 to')} ${t.ed.cursor().lines}`, String(t.ed.cursor().line), L('Ir', 'Go'), async v => { if (!/^\d+$/.test(v)) throw Error(L('Digite um número.', 'Enter a number.')); setTimeout(() => t.ed.goto(+v)) })},
    {i: 'wrap', t: L('Quebrar linhas longas', 'Wrap long lines'), on: wrapOn(), go: () => { local.set('wrap', !wrapOn()); S.tabs.forEach(x => x.ed?.wrap(wrapOn())) }},
    {i: 'plus', t: L('Aumentar a letra', 'Larger text'), go: () => setFont(1)}, {i: 'edit', t: L('Diminuir a letra', 'Smaller text'), go: () => setFont(-1)}, null,
    inHA(t.path) && {i: 'ok', t: L('Verificar a configuração', 'Check configuration'), s: L('Do Home Assistant', 'From Home Assistant'), go: checkHA},
    t.dirty && {i: 'undo', t: L('Descartar mudanças', 'Discard changes'), dan: true, go: async () => { if (await ask(L('Descartar mudanças?', 'Discard changes?'), `<p>${L('O texto volta ao que está salvo.', 'The text goes back to what is saved.')}</p>`, L('Descartar', 'Discard'), true)) reload(t) }},
    {i: 'folder', t: L('Mostrar na pasta', 'Show in folder'), go: () => go({dir: dirOf(t.path)})}, {i: 'down', t: L('Baixar', 'Download'), go: () => download([t.path])},
    {i: 'star', t: S.favs.includes(t.path) ? L('Tirar dos favoritos', 'Remove from favorites') : L('Pôr nos favoritos', 'Add to favorites'), go: () => favorite(t.path, !S.favs.includes(t.path))}, {i: 'copy', t: L('Copiar o caminho', 'Copy path'), go: () => copyText(disk(t.path))}, {i: 'x', t: L('Fechar', 'Close'), go: () => closeTab(t)},
  ], at, base(t.path)),
};
async function toggleBackup() {
  if (S.settings.backup && !await ask(L('Desligar o backup?', 'Turn off backup?'), `<p>${L('Sem ele, salvar por cima não terá volta. Vale para todos os arquivos.', 'Without it, saving over a file can’t be undone. This applies to all files.')}</p>`, L('Desligar', 'Turn off'), true)) return;
  const s = await attempt(() => api('settings', {backup: !S.settings.backup}));
  if (s) { S.settings = s; toast(s.backup ? L('Backup ligado', 'Backup on') : L('Backup desligado', 'Backup off')) }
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
    const s = sheet(title, before === null || after === null ? empty('file', L('Este arquivo não é texto', 'This isn’t a text file'), L('Não dá para comparar.', 'It can’t be compared.')) : before === after ? empty('ok', L('Nada mudou', 'Nothing changed'), L('Os dois lados são iguais.', 'Both sides are the same.')) : `<div class="leg"><span class="a">${L('Antes', 'Before')}</span><span class="d">${L('Depois', 'After')}</span></div><div class="df"></div>`,
      buttons.map(([, t, c], i) => `<button class="b grow ${c || ''}" data-i="${i}">${esc(t)}</button>`).join(''), {cls: 'full', onclose: () => { m?.destroy(); res(v) }});
    const m = $('.df', s) && CM.diff({parent: $('.df', s), before, after, name, split: innerWidth > 1000});
    $$('footer button', s).forEach(b => b.onclick = () => { v = buttons[b.dataset.i][0]; s.close() });
  });
}
async function history_(p) {
  const d = await attempt(() => api('versions', {path: p}));
  if (!d) return;
  const l = [...d.versions.map(v => ({...v, k: 'v'})), ...d.commits.map(c => ({...c, k: 'c'}))].sort((a, b) => b.time - a.time);
  const s = sheet(L('Histórico de ', 'History of ') + base(p), `${l.length ? `<div class="list">${l.map((v, i) => `<button class="item" data-i="${i}"><span class="av">${ic(v.k == 'v' ? 'shield' : 'git', 19)}</span><span class="tx"><b>${v.k == 'v' ? when(v.time) : esc(v.msg)}</b><small>${v.k == 'v' ? `${esc(v.why)} · ${size(v.size)}` : 'Git · ' + when(v.time)}${v.user ? ' · ' + esc(v.user) : ''}</small></span>${ic('right', 18)}</button>`).join('')}</div>`
    : empty('clock', L('Nenhuma versão guardada', 'No saved versions'), L('A cada edição salva, a versão anterior aparece aqui.', 'Each time you save, the previous version shows up here.'))}`, `<button class="b grow" data-k>${ic('shield', 18)}${L('Guardar a versão atual', 'Keep the current version')}</button>`);
  $('[data-k]', s).onclick = async () => { if (await attempt(() => api('version/keep', {path: p}))) { s.close(); toast(L('Versão guardada', 'Version kept')); history_(p) } };
  $$('[data-i]', s).forEach(b => b.onclick = () => attempt(async () => {
    const v = l[b.dataset.i], now = await api('read', {path: p, text: true}).catch(() => ({text: ''}));
    const g = v.k == 'c' && (await api('git/repos', {path: p})).repos.filter(r => p.startsWith(r + '/')).sort((a, b) => b.length - a.length)[0], rel = g && p.slice(g.length + 1);
    const old = v.k == 'v' ? (await api('version', {id: v.id})).text : (await api('git/diff', {repo: g, path: rel, commit: v.id})).after;
    const norm = x => x?.replace(/\r\n/g, '\n') ?? null;
    if (!await diffSheet(`${L('Se restaurar', 'If restored')}: ${when(v.time)}`, base(p), norm(now.text), norm(old), [[null, L('Voltar', 'Back')], [true, L('Restaurar esta versão', 'Restore this version'), 'pri']])) return;
    const t = S.tabs.find(t => t.path == p);
    if (t?.ed?.dirty() && !await ask(L('Descartar o que não foi salvo?', 'Discard unsaved changes?'), `<p>${L('O arquivo está aberto com mudanças não salvas. Restaurar vai descartá-las.', 'The file is open with unsaved changes. Restoring will discard them.')}</p>`, L('Restaurar', 'Restore'), true)) return;
    v.k == 'v' ? await api('version/restore', {id: v.id}) : await api('git/restore', {repo: g, path: rel, commit: v.id});
    s.close();
    if (t?.ed) await reload(t); else if (t) t.ready = openDoc(t);
    refresh(); toast(L('Versão restaurada. A anterior também ficou no histórico.', 'Version restored. The previous one is in the history too.'));
  }));
}

// ---------- Home Assistant ----------
async function checkHA() {
  const d = await attempt(() => api('ha/check'));
  if (!d) return;
  if (!d.ok) return void sheet(L('A configuração tem erro', 'The configuration has errors'), `${warnBox({level: 3, label: L('Não reinicie agora.', 'Don’t restart now.'), msg: L('O Home Assistant pode não voltar até isto ser corrigido.', 'Home Assistant may not come back until this is fixed.')})}<pre class="code">${esc(d.errors)}</pre>`);
  if (await ask(L('Configuração válida', 'Valid configuration'), `<div class="wb good">${ic('ok')}<div>${L('O Home Assistant leu os arquivos sem erros.', 'Home Assistant read the files without errors.')}</div></div>${d.warnings ? `<pre class="code">${esc(d.warnings)}</pre>` : ''}<p class="note">${L('Recarregar aplica automações, scripts, cenas e outros itens em YAML. Mudanças em integrações pedem reiniciar o Home Assistant.', 'Reloading applies automations, scripts, scenes and other YAML items. Changes to integrations need a Home Assistant restart.')}</p>`, L('Recarregar o YAML', 'Reload YAML')) && await attempt(() => api('ha/reload'))) toast(L('YAML recarregado', 'YAML reloaded'));
}
