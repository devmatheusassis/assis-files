// Testes da tela, no computador e no celular, contra o simulador. Uso: node testes/tela.js pc|celular|ingles [pasta para os prints]
const {chromium, devices} = require('playwright'), {spawn} = require('child_process'), path = require('path'), fs = require('fs'), os = require('os');
const EN = process.argv[2] == 'ingles', PC = process.argv[2] != 'celular', PORT = EN ? 8125 : PC ? 8123 : 8124, URL = `http://localhost:${PORT}/`, OUT = process.argv[3];
let n = 0, erros = [];
const ok = (c, t) => { if (!c) throw Error('Falhou: ' + t); n++ };

(async () => {
  const sim = spawn('python3', [path.join(__dirname, 'simular.py'), PORT], {stdio: ['ignore', 'pipe', 'inherit']});
  const pasta = await new Promise((res, rej) => { sim.stdout.on('data', d => { const m = String(d).match(/pastas em (.+)\)/); if (m) res(m[1]) }); sim.on('exit', c => rej(Error('simulador saiu ' + c))) });
  const disco = p => path.join(pasta, 'ha', p), ler = p => fs.readFileSync(disco(p), 'utf8');
  const b = await chromium.launch();
  const abrir = async o => {
    const c = await b.newContext({locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', deviceScaleFactor: 2, acceptDownloads: true, ...o}), p = await c.newPage();
    p.setDefaultTimeout(8000);
    p.on('pageerror', e => erros.push(e.message)); p.on('console', m => { if (m.type() == 'error' && !/status of (4|5)\d\d/.test(m.text())) erros.push(m.text()) });
    if (!EN) await c.request.post(URL + 'api/settings', {headers: {'X-Assis': '1'}, data: {lang: 'pt', protect: false, confirm: true}});
    await p.goto(URL);
    return p;
  };
  const ate = async (f, t) => { for (let i = 0; i < 80; i++) { try { if (f()) return ok(true, t) } catch {} await new Promise(r => setTimeout(r, 100)) } ok(false, t) };
  const foto = async (p, nome) => { if (OUT) { await p.evaluate(() => document.querySelector('#toast').classList.remove('on')); await p.waitForTimeout(350); await p.screenshot({path: path.join(OUT, nome + '.png')}) } };
  try {
    let p;
    if (EN) {
    // ---------- inglês, o idioma de fábrica ----------
    // sobra de português na tela: acentos ou palavras comuns, fora do conteúdo dos arquivos e dos nomes
    const sobra = async onde => {
      const t = await p.evaluate(() => { const c = document.body.cloneNode(true); c.querySelectorAll('.cm-content,.cm-gutters,.cm-mergeView,script,pre,code,.hit,select[data-lang]').forEach(e => e.remove()); return [c.textContent, ...[...c.querySelectorAll('[aria-label],[title],[placeholder]')].flatMap(e => [e.getAttribute('aria-label'), e.title, e.placeholder])].filter(Boolean).join(' | ') });
      const m = t.replace('Matheus Henrique de Assis', '').match(/.{0,30}([ãõçáéíóúâêô]|(?<![\w/.-])(de|para|não|com|arquivos?|pastas?|salvar|abrir|nenhum|depois|antes|uma?|seu|sua)(?![\w/.-])).{0,30}/i);
      ok(!m, `português na tela em inglês (${onde}): ${m?.[0]}`);
    };
    p = await abrir({viewport: {width: 1320, height: 820}, locale: 'en-US'});
    await p.waitForSelector('text=Add to the sidebar?'); await sobra('convite'); await p.click('text=Show in sidebar'); await p.waitForSelector('#toast >> text=Added to the sidebar');
    ok(await p.evaluate(() => document.documentElement.lang) == 'en', 'idioma da página'); await sobra('início');
    await p.click('.roots >> text=homeassistant'); await p.waitForSelector('.row >> text=secrets.yaml'); await sobra('lista'); await foto(p, 'pc-lista');
    await p.click('.bar [data-a=new]'); await sobra('menu novo'); await p.keyboard.press('Escape'); await p.click('.bar [data-a=sort]'); await sobra('menu ordenar'); await p.keyboard.press('Escape');
    await p.click('.row:has-text("secrets.yaml")', {button: 'right'}); await sobra('menu do item'); await p.click('.pop >> text=Details'); await p.waitForSelector('.kv'); await sobra('informações'); await p.keyboard.press('Escape');
    await p.click('.row:has-text("home-assistant.log")', {button: 'right'}); await p.click('.pop >> text=Delete'); await p.waitForSelector('text=Delete the file?'); await sobra('excluir'); await p.click('footer >> text=Cancel');
    await p.click('.row >> text=configuration.yaml'); await p.waitForSelector('.wb >> text=Essential'); await sobra('editor');
    await p.click('.eb [data-a=more]'); await sobra('menu do editor'); await p.keyboard.press('Escape');
    await p.click('.cm-content'); await p.keyboard.press('Control+f'); await p.waitForSelector('.cm-search >> text=next'); await sobra('localizar'); await p.keyboard.press('Escape');
    await p.keyboard.press('Control+End'); await p.keyboard.type('\ntest:\nentity_id: light.va'); await p.waitForSelector('.cm-tooltip-autocomplete >> text=light.varanda'); await p.waitForTimeout(200); await foto(p, 'pc-editor'); await p.keyboard.press('Enter');
    await p.keyboard.press('Control+s'); await p.waitForSelector('#toast >> text=previous version backed up'); await sobra('salvo');
    await p.keyboard.press('Control+End'); await p.keyboard.press('Enter'); await p.keyboard.type(' bad: 1'); await p.waitForSelector('.pb.e'); await p.click('[data-a=save]'); await p.waitForSelector('text=The file has an error'); await sobra('erro de YAML'); await foto(p, 'pc-erro'); await p.click('text=Go to the error');
    await p.click('[data-a=diff]'); await p.waitForSelector('.cm-mergeView'); await sobra('comparar'); await foto(p, 'pc-comparar'); await p.click('footer >> text=Back');
    // com mudanças pendentes, o idioma não troca: recarregar perderia a edição
    await p.click('.n-settings'); await p.waitForSelector('[data-lang]'); await sobra('ajustes'); await p.selectOption('[data-lang]', 'pt'); await p.waitForSelector('#toast.bad >> text=Save or close'); ok(await p.inputValue('[data-lang]') == 'en', 'não troca com edição pendente');
    await p.click('.n-files'); await p.click('.eb [data-a=more]'); await p.click('text=Discard changes'); await p.click('footer >> text=Discard'); await p.waitForFunction(() => !document.querySelector('.dirty'));
    await p.click('.eb [data-a=history]'); await p.waitForSelector('.sheet .item >> text=before saving'); await sobra('histórico'); await p.keyboard.press('Escape');
    await p.click('.eb [data-a=more]'); await p.click('.mi >> text=Check configuration'); await p.waitForSelector('text=Valid configuration'); await sobra('verificar'); await p.click('footer >> text=Cancel');
    await p.click('.n-trash'); await p.waitForSelector('text=The trash is empty'); await sobra('lixeira'); await p.click('.n-search'); await p.waitForSelector('.sf input'); await sobra('busca');
    await p.click('.n-git'); await p.click('text=Start in this folder'); await p.waitForSelector('#gm'); await sobra('git'); await p.fill('#gm', 'First version'); await p.click('text=/^\\s*Commit\\s*$/'); await p.waitForSelector('text=Nothing changed');
    fs.appendFileSync(disco('homeassistant/automations.yaml'), '- id: "2"\n  alias: New\n'); await p.click('.top [data-a=sync]'); await p.waitForSelector('.chg >> text=changed'); await foto(p, 'pc-git');
    await p.click('.n-drive'); await p.waitForSelector('text=Use Google Drive here?'); await sobra('drive desligado'); await p.click('button >> text="Turn on"'); await p.waitForSelector('.item >> text=Home Assistant'); await sobra('drive');
    await p.click('.n-settings'); await p.click('[data-a=log]'); await p.waitForSelector('.sheet .item >> text=edited'); await sobra('atividade'); await p.keyboard.press('Escape');
    // proteção contra acesso total
    await p.click('.n-files'); await p.click('.tab.dir'); await p.click('#tree [data-p=""]'); await p.waitForSelector('text=hidden by protection'); ok(await p.locator('.roots [data-go]').count() == 1, 'só homeassistant'); await sobra('início protegido'); await foto(p, 'pc-protegido');
    await p.click('[data-edit]'); await p.fill('.addr input', '/ssl'); await p.keyboard.press('Enter'); await p.waitForSelector('#toast.bad >> text=protection is on'); await p.keyboard.press('Escape');
    await p.click('.roots >> text=homeassistant'); await p.waitForSelector('.row >> text=secrets.yaml');
    for (const x of ['Delete', 'Move', 'Rename']) { await p.click('.row:has-text("secrets.yaml")', {button: 'right'}); await p.click(`.pop >> text=${x}`); await p.waitForSelector('.sheet >> text=Home Assistant needs this'); if (x == 'Delete') { await sobra('protegido'); await foto(p, 'pc-recusa') } await p.click('text=Got it') }
    ok(fs.existsSync(disco('homeassistant/secrets.yaml')), 'protegido não é excluído');
    await p.hover('.row:has-text("python_scripts")'); await p.click('.row:has-text("python_scripts") .ck'); await p.keyboard.press('Delete'); await p.waitForSelector('text=Delete the folder?'); ok(fs.existsSync(disco('homeassistant/python_scripts')), 'pede confirmação'); await p.click('footer >> text=Cancel'); ok(fs.existsSync(disco('homeassistant/python_scripts')), 'cancelar não exclui'); await p.keyboard.press('Escape');
    await p.click('.n-settings'); await p.click('[data-a=protect]'); await p.waitForSelector('text=Turn off protection?'); await sobra('desligar proteção'); await foto(p, 'pc-desligar'); await p.click('footer >> text=Cancel'); ok(await p.getAttribute('[data-a=protect]', 'aria-checked') == 'true', 'cancelar mantém ligada');
    await p.click('[data-a=protect]'); await p.click('footer >> text=Turn off'); await p.waitForSelector('[data-a=protect][aria-checked=false]'); await p.click('.n-files'); await p.waitForSelector('#tree >> text=ssl'); ok(true, 'desligada, mostra as outras pastas');
    await p.click('.n-settings'); await p.click('[data-a=protect]'); await p.waitForSelector('[data-a=protect][aria-checked=true]'); ok(await p.locator('#tree [data-p=ssl]').count() == 0, 'ligada de novo');
    // trocar para português e voltar
    await foto(p, 'pc-ajustes-en'); await p.selectOption('[data-lang]', 'pt'); await p.waitForSelector('h1 >> text=Ajustes'); ok(await p.evaluate(() => document.documentElement.lang) == 'pt-BR' && await p.isVisible('#nav >> text=Buscar'), 'português'); await foto(p, 'pc-ajustes-pt');
    await p.reload(); await p.waitForSelector('#nav >> text=Buscar'); ok(true, 'idioma guardado');
    await p.click('.n-settings'); await p.selectOption('[data-lang]', 'en'); await p.waitForSelector('h1 >> text=Settings'); ok(true, 'volta ao inglês');
    p = await abrir({...devices['Pixel 7'], locale: 'en-US'}); await p.waitForSelector('.roots'); await p.waitForTimeout(400); await sobra('início no celular'); await foto(p, 'cel-inicio');
    ok(await p.evaluate(() => [...document.querySelectorAll('#nav button')].filter(b => b.offsetParent).every(b => b.scrollWidth <= b.clientWidth + 1)), 'nomes cabem na navegação');
    await p.tap('.roots >> text=homeassistant'); await p.waitForSelector('.row >> text=secrets.yaml'); await sobra('lista no celular'); await foto(p, 'cel-lista');
    await p.tap('.bar [data-a=new]'); await sobra('novo no celular'); await p.tap('.sheet [data-x]');
    await p.locator('.row:has-text("scenes.yaml") .go').dispatchEvent('pointerdown', {pointerType: 'touch', clientX: 100, clientY: 300}); await p.waitForTimeout(550); ok(await p.locator('.bar.sel b').textContent() == '1 selected', 'seleção'); await foto(p, 'cel-selecao'); await p.locator('.row:has-text("scenes.yaml") .go').dispatchEvent('click'); await p.tap('.bar [data-a=none]');
    await p.tap('.bar [data-a=tree]'); await p.waitForTimeout(300); await foto(p, 'cel-arvore'); await p.tap('#tree .tr[data-p="homeassistant/automations.yaml"]'); await p.waitForSelector('.cm-line >> text=varanda'); await p.tap('.cm-content'); await p.waitForTimeout(150); await p.tap('.keys >> text=#'); await sobra('editor no celular'); await foto(p, 'cel-editor');
    } else if (PC) {
    // ---------- computador ----------
    p = await abrir({viewport: {width: 1320, height: 820}});
    await p.click('text=Mostrar na barra lateral');
    await p.waitForSelector('#toast.on'); await p.waitForSelector('#toast:not(.on)', {state: 'attached'});
    ok(await p.isVisible('.roots >> text=homeassistant'), 'início');
    await foto(p, 'pc-inicio');
    await p.click('.roots >> text=homeassistant');
    await p.waitForSelector('.row >> text=configuration.yaml');
    ok(!await p.isVisible('.row >> text=.storage'), 'ocultos escondidos');
    await p.click('.row >> text=themes'); await p.waitForSelector('.row >> text=grafite.yaml'); await p.goBack();
    await p.waitForSelector('.row >> text=secrets.yaml');
    await foto(p, 'pc-lista');
    // barra de endereço
    ok((await p.locator('#browse .addr .crumbs').innerText()).trim() == 'homeassistant', 'nome real da pasta');
    await p.click('.addr [data-sub=homeassistant]'); await p.click('.pop >> text=www'); await p.waitForSelector('.row >> text=foto.png');
    await p.click('.bar [data-a=up]'); await p.waitForSelector('.row >> text=secrets.yaml'); await p.click('.bar [data-a=back]'); await p.waitForSelector('.row >> text=foto.png');
    await p.click('.bar [data-a=forward]'); await p.waitForSelector('.row >> text=secrets.yaml'); ok(await p.isDisabled('.bar [data-a=forward]'), 'voltar e avançar');
    await p.click('[data-edit]'); await p.fill('.addr input', '/homeassistant/cust'); await p.waitForSelector('.sug >> text=custom_components'); await foto(p, 'pc-endereco');
    await p.keyboard.press('Tab'); await p.waitForSelector('.sug >> text=exemplo'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); await p.waitForSelector('.row >> text=manifest.json'); ok(true, 'sugestões do caminho');
    await p.keyboard.press('Control+l'); await p.fill('.addr input', '/nada/aqui'); await p.keyboard.press('Enter'); await p.waitForSelector('#toast.bad >> text=Não encontrei'); await p.keyboard.press('Escape'); await p.waitForSelector('.addr:not(.on)');
    await p.click('[data-edit]'); await p.fill('.addr input', 'config\\WWW'); await p.keyboard.press('Enter'); await p.waitForSelector('.row >> text=foto.png'); ok(true, 'caminho colado do Windows');
    await p.click('.bar [data-a=up]'); await p.click('.bar [data-a=up]'); await p.waitForSelector('.roots >> text=ssl'); ok(await p.isDisabled('.bar [data-a=up]'), 'subir até o início'); await p.click('.roots >> text=homeassistant'); await p.waitForSelector('.row >> text=secrets.yaml');
    await p.click('.row >> text=configuration.yaml');
    await p.waitForSelector('.cm-content >> text=default_config');
    ok(await p.isVisible('.wb >> text=Essencial'), 'aviso do tipo de arquivo');
    ok(await p.isDisabled('[data-a=save]'), 'salvar desligado sem mudanças');
    // sugestões de entidades: o editor ignora um Enter dado no instante em que a lista aparece
    await p.click('.cm-content'); await p.keyboard.press('Control+End'); await p.keyboard.type('\nteste:\nentity_id: light.va');
    await p.waitForSelector('.cm-tooltip-autocomplete >> text=light.varanda'); await p.waitForTimeout(200);
    await foto(p, 'pc-editor');
    await p.keyboard.press('Enter');
    await p.keyboard.press('Control+s');
    await p.waitForSelector('#toast >> text=com backup');
    ok(ler('homeassistant/configuration.yaml').endsWith('entity_id: light.varanda'), 'salvou no disco');
    // erro de YAML
    await p.click('.cm-content'); await p.keyboard.press('Control+End'); await p.keyboard.press('Enter'); await p.keyboard.type(' ruim: 1');
    await p.waitForSelector('.pb.e');
    await p.click('[data-a=save]');
    await p.waitForSelector('text=O arquivo tem um erro');
    await foto(p, 'pc-erro');
    await p.click('text=Ir para o erro');
    ok(!ler('homeassistant/configuration.yaml').includes('ruim'), 'não salvou com erro');
    // comparar e descartar
    await p.click('[data-a=diff]'); await p.waitForSelector('.cm-mergeView'); await foto(p, 'pc-comparar'); await p.click('footer >> text=Voltar');
    await p.click('.eb [data-a=more]'); await p.click('text=Descartar mudanças'); await p.click('footer >> text=Descartar');
    await p.waitForFunction(() => !document.querySelector('.dirty'));
    // mudou no disco enquanto editava
    await p.click('.cm-content'); await p.keyboard.press('Control+End'); await p.keyboard.type('\n# meu');
    fs.appendFileSync(disco('homeassistant/configuration.yaml'), '\n# de outro');
    await p.keyboard.press('Control+s'); await p.waitForSelector('text=O arquivo mudou no disco'); await p.click('text=Salvar o meu');
    await ate(() => ler('homeassistant/configuration.yaml').endsWith('# meu'), 'salvar por cima'); await p.waitForFunction(() => !document.querySelector('.dirty'));
    // histórico
    await p.click('.eb [data-a=history]'); await p.waitForSelector('.sheet .item');
    ok(await p.locator('.sheet .item').count() == 2, 'duas versões');
    await foto(p, 'pc-historico');
    await p.locator('.sheet .item').last().click(); await p.waitForSelector('.cm-mergeView'); await p.click('text=Restaurar esta versão');
    await p.waitForSelector('#toast >> text=restaurada');
    ok(!ler('homeassistant/configuration.yaml').includes('teste:') && !await p.isVisible('.cm-line >> text=teste:'), 'restaurou no disco e na tela');
    // verificar configuração
    await p.click('.eb [data-a=more]'); await p.click('.mi >> text=Verificar a configuração'); await p.waitForSelector('text=Configuração válida'); await p.click('text=Recarregar o YAML'); await p.waitForSelector('#toast >> text=YAML recarregado');
    // rascunho sobrevive a recarregar a página
    await p.click('.cm-content'); await p.keyboard.press('Control+End'); await p.keyboard.type('\n# rascunho'); await p.waitForTimeout(900);
    p.once('dialog', d => d.accept()); await p.reload(); await p.click('.tab >> text=configuration.yaml'); await p.click('text=Recuperar');
    ok(await p.isVisible('.cm-line >> text=# rascunho'), 'rascunho'); await p.click('.tab .x'); await p.click('footer >> text=Descartar');
    // arquivo travado
    await p.click('#tree [data-a=hidden]'); await p.click('.row >> text=.storage'); await p.click('.row >> text=core.config_entries');
    await p.waitForSelector('text=Liberar edição'); ok(await p.getAttribute('.cm-content', 'contenteditable') == 'false', 'interno abre travado');
    await foto(p, 'pc-travado');
    await p.click('.tab .x'); await p.click('#tree [data-a=hidden]');
    // criar, renomear, duplicar, mover, excluir, recuperar
    await p.click('#tree .tr[data-p=share]'); await p.waitForSelector('text=Pasta vazia');
    await p.click('.bar [data-a=new]'); await p.click('.mi >> text=Nova pasta'); await p.fill('.sheet input', 'projetos'); await p.keyboard.press('Enter'); await p.waitForSelector('.row >> text=projetos');
    await p.click('.bar [data-a=new]'); await p.click('.mi >> text=Novo arquivo'); await p.fill('.sheet input', 'a/b'); await p.click('footer >> text=Criar'); await p.waitForSelector('.err >> text=Nome inválido');
    await p.fill('.sheet input', 'nota.md'); ok(await p.isVisible('text=Markdown'), 'tipo ao criar'); await p.keyboard.press('Enter'); await p.waitForSelector('.cm-content');
    await p.click('.cm-content'); await p.keyboard.type('# Oi'); await p.keyboard.press('Control+s'); await ate(() => ler('share/nota.md') == '# Oi', 'arquivo novo'); await p.click('.tab.dir');
    await p.click('.row:has-text("nota.md")', {button: 'right'}); await p.waitForSelector('.pop'); await foto(p, 'pc-menu'); await p.click('.pop >> text=Renomear'); await p.fill('.sheet input', 'leia.md'); await p.keyboard.press('Enter'); await p.waitForSelector('.row >> text=leia.md');
    ok(await p.isVisible('.tab >> text=leia.md'), 'a aba acompanha o nome');
    await p.click('.row:has-text("leia.md")', {button: 'right'}); await p.click('.pop >> text=Duplicar'); await p.waitForSelector('.row >> text=leia (2).md');
    await p.hover('.row:has-text("leia (2).md")'); await p.click('.row:has-text("leia (2).md") .ck'); await p.keyboard.press('Control+x'); await p.click('.row >> text=projetos'); await p.click('.go >> nth=0', {trial: true}).catch(() => {});
    ok(ler('share/leia (2).md').startsWith('#'), 'duplicado');
    await p.click('text=Colar aqui'); await p.waitForSelector('.row >> text=leia (2).md'); ok(fs.existsSync(disco('share/projetos/leia (2).md')) && !fs.existsSync(disco('share/leia (2).md')), 'mover');
    await p.click('.crumbs >> text=share'); await p.waitForSelector('.row >> text=projetos'); await p.hover('.row:has-text("projetos")'); await p.click('.row:has-text("projetos") .ck'); await p.keyboard.press('Delete');
    await p.waitForSelector('text=Excluir a pasta?'); await foto(p, 'pc-excluir'); await p.click('footer >> text=Excluir'); await p.waitForSelector('#toast >> text=Excluído'); ok(!fs.existsSync(disco('share/projetos')), 'excluir');
    await p.click('.n-trash'); await p.click('text=Recuperar'); await p.waitForSelector('#toast >> text=Recuperado'); ok(fs.existsSync(disco('share/projetos/leia (2).md')), 'recuperar');
    // enviar, repetido, baixar
    await p.click('.n-files'); const f = path.join(os.tmpdir(), 'enviado.txt'); fs.writeFileSync(f, 'x'.repeat(9e6));
    await p.setInputFiles('#pick', f); await p.waitForSelector('.row >> text=enviado.txt'); await ate(() => ler('share/enviado.txt').length == 9e6, 'enviar');
    await p.waitForSelector('#tray:empty', {state: 'attached'}); await p.setInputFiles('#pick', f); await p.click('text=Manter os dois'); await p.waitForSelector('.row >> text=enviado (2).txt');
    await p.hover('.row:has-text("leia.md")'); await p.click('.row:has-text("leia.md") .ck'); const [dl] = await Promise.all([p.waitForEvent('download'), p.click('.bar [data-a=get]')]); ok(dl.suggestedFilename() == 'leia.md', 'baixar');
    // imagem
    await p.click('#tree .tr[data-p=homeassistant]'); await p.click('.row >> text=www'); await p.click('.row >> text=foto.png'); await p.waitForFunction(() => document.querySelector('.pv img')?.naturalWidth == 320); ok(true, 'ver imagem');
    // busca
    await p.click('.n-search'); await p.fill('.sf input', 'varanda'); await p.keyboard.press('Enter'); await p.waitForSelector('.hit mark'); await foto(p, 'pc-busca'); await p.click('.ln >> nth=0'); await p.waitForSelector('.cm-line >> text=varanda'); ok(true, 'busca abre na linha');
    // Git
    await p.click('.n-git'); await p.click('text=Começar nesta pasta'); await p.waitForSelector('#gm'); ok(!await p.isVisible('.chg >> text=secrets.yaml'), 'senhas fora do Git');
    await p.fill('#gm', 'Primeira versão da casa'); await p.click('text=Gravar versão'); await p.waitForSelector('text=Nada mudou');
    fs.appendFileSync(disco('homeassistant/automations.yaml'), '- id: "2"\n  alias: Nova\n'); await p.click('.top [data-a=sync]'); await p.waitForSelector('.chg >> text=automations.yaml'); await foto(p, 'pc-git');
    await p.click('.chg >> text=automations.yaml'); await p.waitForSelector('.cm-mergeView'); await p.click('text=Desfazer mudança'); await p.click('footer >> text="Desfazer"'); await p.waitForSelector('text=Nada mudou'); ok(!ler('homeassistant/automations.yaml').includes('Nova'), 'desfazer pelo Git');
    await p.click('#gl .item'); await p.waitForSelector('.sheet >> text=configuration.yaml'); await p.keyboard.press('Escape');
    // Drive
    await p.click('.n-drive'); await p.click('button >> text="Ligar"'); await p.waitForSelector('.item >> text=Home Assistant'); await foto(p, 'pc-drive');
    await p.click('.n-files'); await p.click('.tab.dir'); await p.click('#tree .tr[data-p=share]'); await p.click('.row:has-text("leia.md")', {button: 'right'}); await p.click('.pop >> text=Enviar ao Google Drive'); await p.waitForSelector('#toast >> text=Enviado para');
    await p.click('.n-drive'); await p.click('.item >> text=Assis Files'); await p.click('.item >> text=leia.md'); await p.click('text=Trazer para o Home Assistant'); await p.click('.pd [data-p=""]'); await p.click('.pd >> text=media'); await p.click('text=Trazer para cá'); await p.waitForSelector('#toast >> text=Salvo em'); ok(fs.existsSync(disco('media/leia.md')), 'trazer do Drive');
    // tamanhos
    await p.click('.n-settings'); const alt = () => p.evaluate(() => document.querySelector('#nav .on').offsetHeight), a0 = await alt(), letra = () => p.evaluate(() => parseFloat(getComputedStyle(document.body).fontSize)), l0 = await letra(); await p.click('[data-i="ui -1"]'); await p.click('[data-i="ui -1"]'); ok(await alt() < a0, 'tela toda menor');
    const l1 = await letra(); await p.click('[data-i="text 1"]'); ok(await letra() > l1, 'letras maiores'); await p.click('[data-a=dense]'); await p.reload(); await p.waitForSelector('.n-settings'); ok(await alt() < a0 && !await p.evaluate(() => document.body.classList.contains('compact')), 'tamanho guardado'); await p.click('.n-settings'); await p.click('text=Restaurar'); ok(await alt() == a0 && await letra() == l0, 'tamanho padrão');
    // ajustes
    await p.click('.n-settings'); await p.waitForSelector('[data-a=side_][aria-checked=true]'); await p.click('.themes >> text=Claro'); await foto(p, 'pc-ajustes'); await p.click('[data-a=log]'); await p.waitForSelector('.sheet .item'); await p.keyboard.press('Escape');
    await p.click('.n-files'); await foto(p, 'pc-claro'); await p.click('.n-settings'); await p.click('.themes >> text=Grafite');
    await p.waitForTimeout(300);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'sem rolagem lateral');
    } else {
    // ---------- celular ----------
    p = await abrir({...devices['Pixel 7']});
    await p.tap('text=Cancelar'); await p.waitForSelector('.roots'); await p.waitForTimeout(300); await foto(p, 'cel-inicio');
    ok((await p.locator('#nav button:visible').count()) == 5, 'navegação embaixo');
    await p.tap('.roots >> text=homeassistant'); await p.waitForSelector('.row >> text=secrets.yaml'); await foto(p, 'cel-lista'); ok(await p.isVisible('#browse .addr >> text=homeassistant'), 'endereço no celular');
    await p.tap('.bar [data-a=tree]'); await p.waitForTimeout(300); await foto(p, 'cel-arvore'); await p.tap('#tree .tr[data-p="homeassistant/automations.yaml"]'); await p.waitForSelector('.cm-line >> text=varanda');
    ok(!await p.evaluate(() => document.body.classList.contains('drawer')), 'gaveta fecha');
    await p.tap('.cm-content'); await p.waitForTimeout(150); ok(!await p.isVisible('#nav') && await p.isVisible('.keys'), 'digitando, some a navegação e ficam as teclas'); await p.tap('.keys >> text=#'); await foto(p, 'cel-editor');
    ok(await p.locator('.tab .dirty').count() == 1, 'tecla escreve'); await p.tap('.eb [data-a=more]'); await foto(p, 'cel-menu'); await p.tap('.mi >> text=Ver mudanças'); await p.waitForSelector('.df .cm-editor'); await foto(p, 'cel-comparar'); await p.tap('footer >> text=Voltar');
    await p.tap('[data-a=save]'); await p.waitForSelector('#toast >> text=com backup'); await p.tap('.tab.dir', {force: true}).catch(() => {});
    await p.evaluate(() => document.activeElement.blur()); await p.waitForTimeout(150); await p.tap('.tab.dir'); await p.waitForSelector('.row');
    // toque longo seleciona
    await p.locator('.row:has-text("scenes.yaml")').scrollIntoViewIfNeeded(); await p.locator('.row:has-text("scenes.yaml") .go').dispatchEvent('pointerdown', {pointerType: 'touch', clientX: 100, clientY: 300}); await p.waitForTimeout(550); ok(await p.locator('.bar.sel b').textContent() == '1 selecionado', 'toque longo'); await foto(p, 'cel-selecao');
    await p.locator('.row:has-text("scenes.yaml") .go').dispatchEvent('click'); await p.tap('.bar [data-a=none]'); await p.tap('.bar [data-a=new]'); await foto(p, 'cel-novo'); await p.tap('.sheet [data-x]');
    for (const x of ['search', 'git', 'drive', 'settings']) { await p.tap('.n-' + x); await p.waitForTimeout(500); await foto(p, 'cel-' + x); ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('#v-page').scrollWidth <= innerWidth), 'largura em ' + x) }
    for (const [ui, text] of [[70, 80], [130, 140]]) {
      await p.evaluate(v => { localStorage.af_ui = v[0]; localStorage.af_text = v[1]; localStorage.af_dir = '"homeassistant/custom_components/exemplo"' }, [ui, text]); await p.reload(); await p.waitForSelector('.row >> text=manifest.json'); await foto(p, 'cel-' + ui);
      ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.bar .ib, .bar .new')].every(b => !b.offsetParent || b.getBoundingClientRect().right <= innerWidth)), 'cabe na tela em ' + ui + '%');
      await p.tap('.n-settings'); await p.waitForTimeout(300); ok(await p.evaluate(() => document.querySelector('#v-page').scrollWidth <= innerWidth), 'ajustes cabem em ' + ui + '%');
    }
    }
    ok(!erros.length, 'erros na página: ' + erros.join(' | '));
    console.log(n + ' verificações de tela passaram');
  } catch (e) { console.error(e.message, erros); for (const c of b.contexts()) for (const p of c.pages()) await p.screenshot({path: path.join(OUT || os.tmpdir(), `falha-${process.argv[2] || 'pc'}.png`)}); process.exitCode = 1 }
  finally { await b.close(); sim.kill() }
})();
