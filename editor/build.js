const {build} = require('esbuild'), fs = require('fs'), path = require('path');
const out = path.join(__dirname, '../assis_files/web/vendor');
build({entryPoints: [path.join(__dirname, 'entry.js')], bundle: true, minify: true, format: 'iife', globalName: 'CM', target: 'es2022', legalComments: 'none', charset: 'utf8',
  outfile: path.join(out, 'editor.js'), metafile: true}).then(r => {
  const pk = [...new Set(Object.keys(r.metafile.inputs).map(f => f.match(/node_modules\/((?:@[^/]+\/)?[^/]+)/)?.[1]).filter(Boolean))].sort();
  const mit = pk.map(p => { const d = path.join(__dirname, 'node_modules', p), j = JSON.parse(fs.readFileSync(d + '/package.json'));
    if (j.license != 'MIT') throw Error(`${p}: licença ${j.license}`);
    return `${p} ${j.version}\n  ${(fs.readFileSync(d + '/LICENSE', 'utf8').match(/^Copyright.*/m) || [''])[0]}`; }).join('\n');
  const body = fs.readFileSync(path.join(__dirname, 'node_modules/codemirror/LICENSE'), 'utf8').split(/\n\n/).slice(2).join('\n\n');
  fs.writeFileSync(path.join(out, 'LICENCAS.txt'), `Componentes de terceiros incluídos em web/vendor\n\n== Editor: CodeMirror 6 e dependências (MIT) ==\n${mit}\n\n${body.trim()}\n\n${fs.readFileSync(path.join(__dirname, 'jetbrains-mono.txt'), 'utf8')}`);
});
