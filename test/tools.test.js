// Ferramentas em volta do app: Git, simulação, ajustes, desempenho, conversas e depurador.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Assist } from '../core/assist.js';
import { encode, library, libraries, readSettings, setPlist, writeSettings } from '../core/settings.js';
import { createChats, transcript } from '../core/chats.js';
import { readMap } from '../core/debug/map.js';
import { explain, Git, parseStatus, remoteUrl } from '../core/git.js';
import { digest, join, Medidor } from '../core/profiler.js';
import { detectProject } from '../core/project.js';
import { Session } from '../core/session.js';
import { payload, point, Simular } from '../core/simulate.js';
import * as xcode from '../core/xcode.js';
import { table } from '../ui/strings.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const temp = async (t) => { const dir = await mkdtemp(path.join(os.tmpdir(), 'nomac-fer-')); t.after(() => rm(dir, { recursive: true, force: true })); return dir; };
const sample = async (t, name) => { const dir = path.join(await temp(t), name); await cp(path.join(ROOT, 'examples', name), dir, { recursive: true, filter: (f) => !/[\\/](build|node_modules)$/.test(f) }); return detectProject(dir); };

test('git: cria, salva só o escolhido, compara, descarta, troca de ramo e avisa conflito', async (t) => {
  const dir = await temp(t), g = new Git(), put = (n, s) => writeFile(path.join(dir, n), s);
  assert.equal((await g.status(dir)).state, 'sem-repo');
  await g.init(dir); await g.identity(dir, { name: 'Teste', email: 'teste@example.com' });
  await put('a.txt', 'um\n'); await put('ação b.txt', 'x\n');
  await assert.rejects(g.commit(dir, { message: ' ', files: ['a.txt'] }), /Escreva o que mudou/);
  await assert.rejects(g.commit(dir, { message: 'x', files: [] }), /Escolha os arquivos/);
  await g.commit(dir, { message: 'primeira', files: ['a.txt'] });
  assert.deepEqual((await g.status(dir)).files.map((f) => [f.path, f.kind]).filter(([p]) => p !== '.gitignore'), [['ação b.txt', 'novo']]);
  const main = (await g.status(dir)).branch;
  await put('a.txt', 'dois\n'); await g.discard(dir, ['a.txt']); assert.equal((await readFile(path.join(dir, 'a.txt'), 'utf8')).trim(), 'um');
  await assert.rejects(g.change(dir, { name: '--mau', create: true }));
  await g.change(dir, { name: 'outro', create: true }); await put('a.txt', 'lado\n'); await g.commit(dir, { message: 'lado', files: ['a.txt'] });
  await g.change(dir, { name: main }); await put('a.txt', 'principal\n'); await g.commit(dir, { message: 'principal', files: ['a.txt'] });
  await assert.rejects(g.merge(dir, 'outro'), /mesmas linhas/);
  assert.equal((await g.status(dir)).files.find((f) => f.path === 'a.txt').kind, 'conflito');
  await g.abort(dir); assert.equal((await g.log(dir)).length, 2);
});
test('git: lê o estado, traduz os erros e só aceita endereço de repositório', () => {
  const s = parseStatus(['# branch.head main', '# branch.upstream origin/main', '# branch.ab +2 -1', '1 .M N... 1 1 1 a b meu arquivo.js', '? create.js', ''].join('\0'));
  assert.deepEqual([s.branch, s.ahead, s.behind, s.files.map((f) => [f.path, f.kind])], ['main', 2, 1, [['meu arquivo.js', 'mudou'], ['create.js', 'novo']]]);
  assert.match(explain('fatal: Authentication failed for x'), /não aceitou o acesso/); assert.match(explain('! [rejected] main (fetch first)'), /Clique em Receber/);
  assert.equal(remoteUrl('dono/app'), 'https://github.com/dono/app.git'); for (const bad of ['', '--upload-pack=x', 'https://a:b@c.com/x y']) assert.throws(() => remoteUrl(bad));
});
test('simular: valida a notificação e o lugar, e só fala com iPhone ligado', async () => {
  assert.throws(() => payload({ title: 'a', data: '{x' }), /JSON válido/); assert.throws(() => payload({}), /título ou um texto/); assert.throws(() => payload({ title: 'a', badge: '1.5' }), /inteiro/);
  assert.deepEqual(point('-30,03', '-51.2'), [-30.03, -51.2]); for (const bad of [['', 1], [91, 0], [0, 181], ['x', 1]]) assert.throws(() => point(...bad));
  const session = new Session({}), sent = []; session.input = (c) => sent.push(c); const s = new Simular(session);
  assert.throws(() => s.location({ lat: 1, lon: 2 }), /Ligue o iPhone/); session.state.device = 'on';
  s.location({ lat: 1, lon: 2 }); s.location({}); assert.deepEqual(sent, ['location 1.000000 2.000000', 'location none']);
  await assert.rejects(s.link('sem esquema'), /link inteiro/); await assert.rejects(s.action('constructor'));
});
test('simular: segue um GPX no tempo dele, ou dirigindo se faltar horário, e fica no último ponto', (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] }); const wait = (s) => t.mock.timers.tick(s * 1000);
  const session = new Session({}), sent = [], s = new Simular(session); session.input = (c) => sent.push(c);
  const at = (tag, lat, time) => `<${tag} lat="${lat}" lon='10'>${time ? `<time>2026-01-01T00:00:${time}Z</time>` : ''}</${tag}>\n`;
  const timed = at('wpt', 50) + at('trkpt', 0, '00') + at('trkpt', 1, '04') + at('trkpt', 3, '05');
  assert.throws(() => s.route({ gpx: timed }), /Ligue o iPhone/); session.state.device = 'on';
  s.route({ gpx: timed }); wait(2); assert.deepEqual(s.view, { place: [0.5, 10], move: 'gpx' });
  assert.throws(() => s.route({ gpx: '<gpx/>' }), /pontos de trajeto/); assert.throws(() => s.route({ gpx: at('wpt', 91) }), /latitude/); assert.equal(s.view.move, 'gpx');
  wait(9); assert.deepEqual(s.view, { place: [3, 10], move: null }); assert.equal(sent.length, 6);
  for (const gpx of [at('wpt', 0) + at('wpt', 0.001), at('rtept', 0, '00') + at('rtept', 0.001, '00'), '<trkpt lon="10" lat="0"/><trkpt lon="10" lat="0.001"/>']) { s.route({ gpx }); wait(3); assert.ok(Math.abs(s.place[0] - (3 * 16.7) / 111320) < 1e-9); }
  s.location({ lat: 1, lon: 2 }); wait(3); assert.deepEqual(s.view, { place: [1, 2], move: null });
  s.route({ gpx: timed }); session.state.device = 'off'; const before = sent.length; wait(3); assert.deepEqual([s.view.move, sent.length], [null, before]);
});
test('ajustes: lê e grava em Expo, Swift e Flutter, e recusa valor que a Apple não aceita', async (t) => {
  for (const [name, patch] of [['AppExpo', { name: 'Loja "Boa" & Cia', id: 'br.com.loja.app', version: '2.1.0', permissions: { NSCameraUsageDescription: 'Para fotos <já>.' } }], ['FirstApp', { name: 'Loja "Boa" & Cia', id: 'br.com.loja.app', version: '2.1.0', permissions: { NSCameraUsageDescription: 'Para fotos <já>.' } }], ['AppFlutter', { version: '2.1.0', build: '7' }]]) {
    const p = await sample(t, name); await writeSettings(p, patch); const s = await readSettings(p);
    for (const k of ['name', 'id', 'version', 'build']) if (patch[k]) assert.equal(s[k], patch[k], `${name}: ${k}`);
    if (patch.permissions) assert.ok(JSON.stringify(s.permissions).includes('Para fotos <já>.'), name);
    for (const bad of [{ id: 'abc' }, { version: 'x' }, { name: ' ' }, { build: 'a' }]) await assert.rejects(writeSettings(p, bad), undefined, `${name} ${JSON.stringify(bad)}`);
  }
  const plist = '<plist>\r\n<dict>\r\n\t<key>A</key>\r\n\t<string>1</string>\r\n</dict>\r\n</plist>\r\n';
  assert.match(setPlist(plist, 'B', 'x & y'), /<key>B<\/key>\r\n\t<string>x &amp; y<\/string>/); assert.equal(setPlist(setPlist(plist, 'B', 'x'), 'B', null), plist);
  assert.throws(() => encode(Buffer.alloc(3)), /incompleta/); assert.equal(encode(Buffer.alloc(12), 2).subarray(1, 4).toString(), 'PNG');
});
test('bibliotecas: pacote Swift entra e sai do projeto do Xcode sem deixar resto; nome estranho não passa', async (t) => {
  const p = await sample(t, 'FirstApp'), raw = await readFile(path.join(p.dir, 'FirstApp.xcodeproj/project.pbxproj'), 'utf8');
  const more = xcode.addPackage(raw, { url: 'https://github.com/apple/swift-algorithms', version: '1.2.0', products: ['Algorithms'] }), [one] = xcode.packages(more);
  assert.deepEqual([one.url, one.version, one.products], ['https://github.com/apple/swift-algorithms', '1.2.0', ['Algorithms']]);
  assert.throws(() => xcode.addPackage(more, { url: 'https://github.com/apple/swift-algorithms', version: '1.2.0', products: ['Algorithms'] }), /já está/);
  assert.deepEqual(xcode.packages(xcode.removePackage(more, one.id)), []); assert.ok(!xcode.removePackage(more, one.id).includes('Algorithms'));
  const e = await sample(t, 'AppExpo'), run = () => assert.fail('não era para rodar'); assert.ok((await libraries(e)).some((l) => l.id === 'expo' && l.base));
  for (const add of ['--global', 'a & calc', '../x']) await assert.rejects(library(e, { add }, run)); await assert.rejects(library(e, { remove: 'expo' }, run), /não funciona sem/);
});
test('desempenho: soma o tempo por função, acha a travada e junta as duas medidas', () => {
  const quadros = [{ nome: 'conta', arquivo: 'A.swift', linha: 3 }, { nome: 'body', arquivo: 'A.swift', linha: 9 }, { nome: 'UIKit' }];
  const busy = Array.from({ length: 20 }, (_, i) => [1000 + i * 10, [2, 0, 1]]), r = digest({ quadros, amostras: [[0, [1]], ...busy, [5000, [1]]] });
  assert.deepEqual(r.travadas.map((x) => [x.t, x.ms, x.nome]), [[1000, 200, 'conta']]);
  const [body, conta] = ['body', 'conta'].map((n) => r.funcoes.find((f) => f.nome === n)); assert.ok(body.ms >= conta.ms && conta.proprio >= 190 && body.proprio <= 10);
  assert.deepEqual(digest({}), { total: 0, funcoes: [], travadas: [] });
  assert.deepEqual(join([{ t: 0, ms: 100 }, { t: 900, ms: 100 }], [{ t: 50, ms: 100, nome: 'f', arquivo: 'a', linha: 1 }]), [{ t: 0, ms: 100, nome: 'f', arquivo: 'a', linha: 1 }, { t: 900, ms: 100 }]);
});
test('desempenho: não mede sem app aberto nem com o app parado no depurador', async () => {
  const session = new Session({}), m = new Medidor({ session, engine: {} }); session.debug = { app: null, view: {} }; await assert.rejects(m.start(), /Execute o app/);
  session.debug = { app: '/x/A.app', view: { status: 'parado' } }; session.state.device = 'on'; await assert.rejects(m.start(), /parado no depurador/);
});
test('conversas: ficam no histórico, voltam depois de reabrir e nunca vão para dentro do projeto', async (t) => {
  const folder = path.join(await temp(t), 'conversas'), dir = await temp(t), prompts = [];
  const run = (file, args, { input, onLine }) => ({ kill() {}, done: (async () => { prompts.push({ args, input }); onLine('{"type":"stream_event","event":{"type":"content_block_delta","delta":{"type":"text_delta","text":"Certo."}}}'); onLine(`{"type":"result","subtype":"success","session_id":"abcdefgh-${prompts.length}"}`); return { code: 0 }; })() });
  const open = () => { const session = new Session({}); session.state.project = { dir }; const a = new Assist(session, { run, locate: async () => 'claude.exe', chats: createChats(folder) }); a.opened(); return a; };
  let a = open(); await a.ask({ who: 'claude', text: 'primeira conversa' }); const first = a.view.chat; a.reset(); assert.deepEqual([a.view.messages.length, a.view.chats.length], [0, 1]);
  await a.ask({ who: 'claude', text: 'segunda' }); assert.equal(a.view.chats.length, 2);
  a = open(); assert.equal(a.view.chats.length, 2); a.pick(first); assert.equal(a.view.messages[0].text, 'primeira conversa');
  await a.ask({ who: 'claude', text: 'continua' }); assert.ok(prompts.at(-1).args.includes('abcdefgh-1'));
  assert.throws(() => a.pick('nada'), /não existe mais/); a.drop(first); assert.equal(open().view.chats.length, 1); assert.deepEqual(await readdir(dir), []);
  assert.equal(transcript([{ from: 'voce', text: 'oi' }, { name: 'Claude', text: 'olá' }]), 'Pessoa: oi\n\nClaude: olá');
});
test('depurador: o mapa leva da linha gerada ao arquivo da pessoa e volta', () => {
  const m = readMap({ sources: ['/node_modules/x.js', '/App.js'], mappings: 'AAAA;ACEA;AACA' }, (s) => (s.includes('node_modules') ? null : s.slice(1)));
  assert.deepEqual(m.files, ['App.js']); const o = m.original(1, 0); assert.deepEqual([o.file, o.line], ['App.js', 2]); assert.ok(!m.original(0, 0)?.file);
});
test('Parar funciona também enquanto as peças do depurador são preparadas', async () => {
  const { createIsim } = await import('../core/isim.js'), run = () => ({ done: new Promise(() => {}), kill() {} });
  const b = createIsim(run, run).build({ dir: 'C:\\a', name: 'A', container: 'A.xcodeproj' }, { onLine() {} }); b.kill(); assert.equal((await b.done).code, -1);
});
test('idiomas: os textos das ferramentas têm inglês e espanhol', async () => {
  const src = (await Promise.all(['core/settings.js', 'core/chats.js', 'core/debugger.js', 'core/debug/js.js', 'core/debug/dart.js', 'core/debug/swift.js', 'core/git.js', 'core/profiler.js', 'core/simulate.js'].map((f) => readFile(path.join(ROOT, f), 'utf8')))).join('\n').replace(/^\s*(\/\/|import).*$/gm, '');
  const texts = [...src.matchAll(/'((?:[^'\\\n]|\\.)*)'/g)].map((m) => m[1]).filter((s) => /^[A-ZÉÍÁÀ].*[.!]$/.test(s) && / /.test(s));
  assert.ok(texts.length > 50); assert.deepEqual(texts.filter((s) => !table[s]), []);
});

test('relato: tira o que identifica a pessoa e cabe no endereço', async () => {
  const { issue, report, scrub } = await import('../core/report.js');
  const who = { user: 'maria.silva', host: 'PC-DA-MARIA', home: 'C:\\Users\\maria.silva' }, project = { dir: 'C:\\Users\\maria.silva\\Apps\\Segredo', name: 'Segredo', kind: 'expo' };
  const out = scrub([
    'erro em C:\\Users\\maria.silva\\Apps\\Segredo\\App.js', '/mnt/c/Users/maria.silva/Apps/Segredo/App.js:3', 'C:/Users/maria.silva/outra/x', '/home/maria/x', 'maria@empresa.com.br em 192.168.0.12',
    'token=abc123def', '"password": "duas palavras"', 'Authorization: Bearer abcdefghijkl', 'ghp_abcdefghijklmnop1234', 'https://ana:s3nha@git.com/x?key=99', 'Segredo rodando em PC-DA-MARIA', 'eyJhbGciOi.eyJzdWIi.abc',
  ].join('\n'), { project, ...who });
  assert.doesNotMatch(out, /maria|segredo|empresa|192\.168|abc123def|duas palavras|abcdefghijkl|s3nha|key=99|eyJ/i, out);
  assert.match(out, /<project>[\\/]App\.js/);
  assert.equal(scrub('localhost 127.0.0.1 na linha 12', who), 'localhost 127.0.0.1 na linha 12');
  const r = report({ version: '1.0', state: { project, error: 'Falhou em Segredo' }, log: Array(500).fill('linha longa '.repeat(20)), engine: { wsl: true, isim: true, version: 'isim 0.36.0' }, ...who });
  assert.equal(r.title, 'Falhou em <app>'); assert.match(r.text, /- Project: expo/);
  const url = issue({ title: 'x', what: 'não abre', text: r.text });
  assert.ok(url.length <= 7000); assert.match(new URL(url).searchParams.get('body'), /não abre[\s\S]*Engine: isim[\s\S]*```$/);
  assert.throws(() => issue({ title: 'x', what: 'á'.repeat(3000), text: '' }), /grande demais/);
});

test('iPhone: o que baixa na primeira vez aparece no alto até o app abrir', async () => {
  const { Session } = await import('../core/session.js');
  const s = new Session({});
  s.waiting('Preparando as páginas web (só na primeira vez)...'); assert.equal(s.state.espera, 'Preparando as páginas web (só na primeira vez)'); assert.ok(table[s.state.espera]);
  s.waiting('isim: launching Home Screen (dev.isim.springboard)'); assert.ok(s.state.espera);
  s.waiting('2026 Runner[1:2] isim: launching Rola (com.example.rola) on iPhone 17 Pro'); assert.equal(s.state.espera, null);
  s.waiting('Preparando câmera, vídeo e som (só na primeira vez)...'); assert.ok(table[s.state.espera]);
  s.waiting('Não foi possível baixar o suporte a câmera e vídeo.'); assert.equal(s.state.espera, null);
});
test('página da App Store: a IA recebe as telas, os textos respeitam os limites e a imagem sai no tamanho certo', async (t) => {
  const { write, check, folder } = await import('../core/listing.js'), { sizeOf, wrap, inkOn, PRESETS, BGS, FRAMES, FONTS, INKS } = await import('../ui/listing.js'), { mkdtemp, writeFile, rm, readFile } = await import('node:fs/promises'), os = await import('node:os'), path = await import('node:path');
  assert.ok(PRESETS.length >= 6); assert.deepEqual(Object.keys(BGS), ['radial', 'linear', 'solido']); assert.deepEqual(Object.keys(FRAMES), ['escuro', 'claro', 'nenhuma']); assert.deepEqual(Object.keys(FONTS), ['inter', 'sistema', 'serif', 'mono']); assert.deepEqual(Object.keys(INKS), ['auto', 'branco', 'preto']);
  const dir = await mkdtemp(path.join(os.tmpdir(), 'nomac-')); t.after(() => rm(dir, { recursive: true, force: true })); await writeFile(path.join(dir, 'App.js'), 'const x = "Pedidos";'); await writeFile(path.join(dir, '.env'), 'SENHA=abc'); await writeFile(path.join(dir, 'app.config.js'), 'SEGREDO');
  const jpg = Buffer.from([0xff, 0xd8, 1]).toString('base64'), long = 'palavra '.repeat(30), seen = [], reply = { shots: [{ title: `${long}.`, text: long }, { title: 'Dois.', text: '' }], colors: ['#112233', 'red', '#445566'], name: long, subtitle: long, promo: long.repeat(3), description: 'Oi', keywords: `${'chave,'.repeat(40)}fim` };
  const run = (exe, args, { cwd, input, onLine }) => { const done = (async () => { seen.push({ args, input, first: args.includes('-p') || args.includes('-i') ? await readFile(path.join(cwd, 'tela-01.jpg')) : null }); const text = JSON.stringify(reply); onLine(JSON.stringify(args[0] === 'exec' ? { type: 'item.completed', item: { type: 'agent_message', text } } : { type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text } } })); return { code: 0 }; })(); return { done, kill() {} }; };
  const ask = (more) => write({ who: 'claude', lang: 'pt', shots: [jpg, jpg], project: { name: 'Loja', dir }, run, locate: async () => 'x', ...more }), r = await ask();
  assert.equal(r.shots.length, 2); assert.equal(r.shots[1].title, 'Dois'); assert.ok(r.name.length <= 30 && r.subtitle.length <= 30 && r.promo.length <= 170 && r.keywords.length <= 100); assert.deepEqual(r.colors, ['#112233', '#445566']);
  assert.match(seen[0].input, /tela-01\.jpg, tela-02\.jpg/); assert.match(seen[0].input, /Pedidos/); assert.doesNotMatch(seen[0].input, /SENHA|SEGREDO/); assert.equal(seen[0].first[0], 0xff);
  await ask({ who: 'codex' }); assert.deepEqual(seen[1].args.slice(0, 5), ['exec', '-i', 'tela-01.jpg', '-i', 'tela-02.jpg']); assert.equal(seen[1].args.at(-1), '-');
  await assert.rejects(ask({ shots: [] }), /1 a 10/); await assert.rejects(ask({ shots: ['aaaa'] }), /ler uma das telas/); assert.throws(() => check({ shots: [{}] }, 2), /todas as imagens/);
  assert.throws(() => folder('C:/x', dir, 'pt', '../..')); assert.deepEqual([sizeOf(1206, 2622), sizeOf(2622, 1206), sizeOf(1640, 2360)], [[1320, 2868], [2868, 1320], [2064, 2752]]); assert.deepEqual(wrap((s) => s.length, 'um dois tres', 7), ['um dois', 'tres']); assert.equal(inkOn(['#101020', '#203080']), '#ffffff'); assert.equal(inkOn(['#ffffff', '#ffe0a0']), '#101114');
  const l = await import('../core/listing.js'), { encode } = await import('../ui/png.js'), { inflateSync } = await import('node:zlib');
  await ask({ note: 'fundo de praia', before: { look: 'cima' } }); assert.match(seen.at(-1).input, /Pedido da pessoa.*fundo de praia/); assert.match(seen.at(-1).input, /Como está agora/);
  assert.match(l.art('<svg viewBox="0 0 9 9"><circle r="3"/></svg>'), /^<svg xmlns=/); for (const bad of ['<svg><script>1</script></svg>', '<svg onload="x()"></svg>', '<svg><image href="http://a"/></svg>', '<svg><rect fill="url(http://a)"/></svg>', '<b>oi</b>', null]) assert.equal(l.art(bad), ''); assert.ok(l.art('<svg><rect fill="url(#a)"/></svg>'));
  const step = (reply) => l.next({ who: 'claude', shots: [jpg], locate: async () => 'x', run: (e, a, { onLine }) => { onLine(JSON.stringify({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: reply } } })); return { done: Promise.resolve({ code: 0 }), kill() {} }; } });
  assert.deepEqual(await step('{"x":0.2,"y":0.9}'), { x: 0.2, y: 0.9 }); for (const no of ['{"done":true}', '{"x":4,"y":0.1}', 'não sei']) assert.deepEqual(await step(no), { done: true });
  const png = Buffer.from(await (await encode({ width: 2, height: 2, data: Uint8ClampedArray.of(1, 2, 3, 255, 4, 5, 6, 255, 9, 9, 9, 255, 0, 0, 0, 255) })).arrayBuffer()); assert.equal(png[25], 2); assert.deepEqual([...inflateSync(png.subarray(41, 41 + png.readUInt32BE(33)))], [2, 1, 2, 3, 4, 5, 6, 2, 8, 7, 6, 252, 251, 250]);
});
