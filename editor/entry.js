// Editor de texto do Assis Files, montado com CodeMirror 6. "npm run build" gera web/vendor/editor.js.
import {basicSetup} from 'codemirror';
import {EditorState, Compartment, EditorSelection} from '@codemirror/state';
import {EditorView, keymap} from '@codemirror/view';
import {undo, redo, undoDepth, redoDepth, indentMore, indentLess, indentWithTab, cursorCharLeft, cursorCharRight, cursorLineUp, cursorLineDown} from '@codemirror/commands';
import {indentUnit, syntaxHighlighting, StreamLanguage} from '@codemirror/language';
import {classHighlighter} from '@lezer/highlight';
import {openSearchPanel, closeSearchPanel, searchPanelOpen} from '@codemirror/search';
import {autocompletion} from '@codemirror/autocomplete';
import {linter, lintGutter, forceLinting} from '@codemirror/lint';
import {MergeView, unifiedMergeView} from '@codemirror/merge';
import {yaml} from '@codemirror/lang-yaml';
import {json} from '@codemirror/lang-json';
import {python} from '@codemirror/lang-python';
import {javascript} from '@codemirror/lang-javascript';
import {css} from '@codemirror/lang-css';
import {html} from '@codemirror/lang-html';
import {markdown} from '@codemirror/lang-markdown';
import {xml} from '@codemirror/lang-xml';
import {sql} from '@codemirror/lang-sql';
import {shell} from '@codemirror/legacy-modes/mode/shell';
import {toml} from '@codemirror/legacy-modes/mode/toml';
import {properties} from '@codemirror/legacy-modes/mode/properties';
import {dockerFile} from '@codemirror/legacy-modes/mode/dockerfile';
import {jinja2} from '@codemirror/legacy-modes/mode/jinja2';
import {nginx} from '@codemirror/legacy-modes/mode/nginx';
import {cpp} from '@codemirror/legacy-modes/mode/clike';

const old = m => () => StreamLanguage.define(m);
const LANGS = [
  ['YAML', yaml, /\.ya?ml$/i], ['JSON', json, /\.(json|jsonc|webmanifest|geojson|map)$/i], ['Python', python, /\.pyi?$/i],
  ['JavaScript', () => javascript({jsx: true, typescript: true}), /\.([cm]?js|jsx|tsx?)$/i], ['CSS', css, /\.(css|scss|less)$/i],
  ['HTML', html, /\.html?$/i], ['Markdown', markdown, /\.(md|markdown)$/i], ['XML', xml, /\.(xml|svg|xsd)$/i], ['SQL', sql, /\.sql$/i],
  ['Shell', old(shell), /(\.(sh|bash|zsh)|^\.?(bash|zsh)(rc|_profile)|^\.profile)$/i], ['TOML', old(toml), /\.toml$/i],
  ['INI', old(properties), /(\.(ini|cfg|conf|env|properties)|^\.env.*|^\.gitconfig|^\.editorconfig)$/i], ['Dockerfile', old(dockerFile), /^Dockerfile/i],
  ['Jinja', old(jinja2), /\.(jinja2?|j2)$/i], ['nginx', old(nginx), /nginx.*\.conf$/i], ['C/C++', old(cpp), /\.(c|h|cpp|hpp|ino)$/i],
];
const find = name => LANGS.findLast(l => l[2].test(name));
export const langName = name => find(name)?.[0] || '';
const lang = name => find(name)?.[1]() ?? [];

// em inglês valem os textos do próprio CodeMirror
let pt = false;
export const setLang = l => { pt = l == 'pt' };
const PT = EditorState.phrases.of({
  Find: 'Localizar', Replace: 'Substituir por', next: 'próximo', previous: 'anterior', all: 'todos', 'match case': 'diferenciar maiúsculas', 'by word': 'palavra inteira',
  regexp: 'regex', replace: 'substituir', 'replace all': 'substituir todos', close: 'fechar', 'current match': 'atual', 'replaced $ matches': '$ trocas feitas',
  'replaced match on line $': 'trocado na linha $', 'on line': 'na linha', 'Go to line': 'Ir para a linha', go: 'ir', 'Folded lines': 'Linhas recolhidas',
  'Unfolded lines': 'Linhas abertas', 'Fold line': 'Recolher', 'Unfold line': 'Abrir', to: 'até', 'folded code': 'trecho recolhido', unfold: 'abrir',
  '$ unchanged lines': '$ linhas iguais', Completions: 'Sugestões', Diagnostics: 'Problemas', 'No diagnostics': 'Nenhum problema',
});
const look = () => [syntaxHighlighting(classHighlighter), pt ? PT : []];

const pos = (doc, line, col = 1) => { const l = doc.line(Math.min(Math.max(1, line), doc.lines)); return Math.min(l.to, l.from + Math.max(0, col - 1)) };

export function create(o) {
  const wrap = new Compartment(), ro = new Compartment();
  const tabs = /^\t/m.test(o.doc.slice(0, 50000)), unit = tabs ? '\t' : /\.py$/i.test(o.name) ? '    ' : '  ';
  const locked = v => [EditorState.readOnly.of(v), EditorView.editable.of(!v)];
  const ext = [
    keymap.of([{key: 'Mod-s', preventDefault: true, run: () => (o.onSave(), true)}]),
    basicSetup, keymap.of([indentWithTab]), indentUnit.of(unit), lang(o.name), look(),
    wrap.of(o.wrap ? EditorView.lineWrapping : []), ro.of(locked(o.readOnly)),
    EditorView.contentAttributes.of({autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', 'aria-label': o.name}),
    EditorView.updateListener.of(u => {
      if (u.docChanged) o.onChange();
      if (u.docChanged || u.selectionSet) o.onCursor?.();
    }),
  ];
  if (o.complete) ext.push(autocompletion({override: [o.complete], icons: false}));
  if (o.lint) ext.push(lintGutter(), linter(async view => (await o.lint(view.state.doc.toString())).map(d => {
    const from = pos(view.state.doc, d.line, d.col), line = view.state.doc.lineAt(from);
    return {from, to: Math.max(from, line.to), severity: d.sev, message: d.msg};
  }), {delay: 900}));
  const view = new EditorView({parent: o.parent, state: EditorState.create({doc: o.doc, extensions: ext})});
  // referência do que está salvo: comparar documentos é barato e desfazer tudo volta a "sem mudanças"
  let clean = view.state.doc;
  const run = cmd => { cmd(view); view.focus() };
  return {
    view,
    text: () => view.state.doc.toString(),
    size: () => view.state.doc.length,
    dirty: () => !view.state.doc.eq(clean),
    snapshot: () => view.state.doc,
    markClean: doc => { clean = doc || view.state.doc },
    replace: (t, asClean) => { view.dispatch({changes: {from: 0, to: view.state.doc.length, insert: t}}); if (asClean) clean = view.state.doc },
    cursor: () => { const h = view.state.selection.main.head, l = view.state.doc.lineAt(h); return {line: l.number, col: h - l.from + 1, lines: view.state.doc.lines, sel: Math.abs(view.state.selection.main.to - view.state.selection.main.from)} },
    goto: (line, col = 1, focus = true) => { const p = pos(view.state.doc, line, col); view.dispatch({selection: {anchor: p}, effects: EditorView.scrollIntoView(p, {y: 'center'})}); if (focus) view.focus() },
    wrap: v => view.dispatch({effects: wrap.reconfigure(v ? EditorView.lineWrapping : [])}),
    lock: v => view.dispatch({effects: ro.reconfigure(locked(v))}),
    canUndo: () => undoDepth(view.state) > 0, canRedo: () => redoDepth(view.state) > 0,
    undo: () => run(undo), redo: () => run(redo), indent: () => run(indentMore), outdent: () => run(indentLess),
    move: d => run({left: cursorCharLeft, right: cursorCharRight, up: cursorLineUp, down: cursorLineDown}[d]),
    insert: t => { view.dispatch(view.state.changeByRange(r => ({changes: {from: r.from, to: r.to, insert: t}, range: EditorSelection.cursor(r.from + t.length)})), {userEvent: 'input'}); view.focus() },
    search: () => searchPanelOpen(view.state) ? closeSearchPanel(view) : openSearchPanel(view),
    relint: () => o.lint && forceLinting(view),
    focus: () => view.focus(),
    destroy: () => view.destroy(),
  };
}

export function diff({parent, before, after, name, split}) {
  const ext = () => [basicSetup, lang(name), look(), EditorState.readOnly.of(true), EditorView.editable.of(false), EditorView.lineWrapping];
  const collapseUnchanged = {margin: 3, minSize: 5};
  return split
    ? new MergeView({parent, a: {doc: before, extensions: ext()}, b: {doc: after, extensions: ext()}, collapseUnchanged, gutter: true})
    : new EditorView({parent, doc: after, extensions: [ext(), unifiedMergeView({original: before, mergeControls: false, collapseUnchanged, gutter: true})]});
}
