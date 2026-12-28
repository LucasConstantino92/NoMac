import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { build, parse } from '../core/cable/plist.js';
import { install, list, Phone, revealDevMode } from '../core/cable/usb.js';
import { block, facts } from '../core/cable/ipa.js';
import { fakePhone, ipa, UDID, zip } from './helpers/iphone.js';

const save = async (t, data) => { const d = await mkdtemp(path.join(os.tmpdir(), 'nomac-')); t.after(() => rm(d, { recursive: true, force: true })); const f = path.join(d, 'a.ipa'); await writeFile(f, data); return f; };
const plug = async (t, o) => { const f = await fakePhone(o); t.after(f.close); return f; };

test('lista de propriedades: lê o que escreve, e lê a binária', () => {
  const o = { a: 'x & <y>', b: 7, c: true, d: [1, 'ç', false], e: Buffer.from([1, 2, 3]), f: new Date('2030-01-02T03:04:05Z'), g: {}, h: [], i: 1.5, j: '' };
  assert.deepEqual(parse(build(o)), o); assert.throws(() => parse('<plist><dict><key>a</key>')); assert.throws(() => parse('nada'));
  // gerada pelo plistlib do Python
  assert.deepEqual(parse(Buffer.from('YnBsaXN0MDDVAQIDBAUGBwoLDFRkYXRhVWxpc3RhUW5Ubm9tZVJva0JvaaIICVFhUWIRASxoAEwAbwBqAGEAIADnAOMAbwkIExgeICUoKy4wMjVGAAAAAAAAAQEAAAAAAAAADQAAAAAAAAAAAAAAAAAAAEc=', 'base64')), { nome: 'Loja ção', n: 300, ok: true, lista: ['a', 'b'], data: Buffer.from('oi') });
});
test('cabo: acha o iPhone, confia, lê os dados e instala o app inteiro', async (t) => {
  const f = await plug(t), bytes = ipa(), file = await save(t, bytes), steps = [];
  const found = await list(f.port); assert.deepEqual(found, [{ id: 3, udid: UDID, type: 'USB' }]);
  const phone = await new Phone(found[0], f.port).open(); t.after(() => phone.close());
  assert.deepEqual(await phone.info(), { name: 'iPhone da Ana', model: 'iPhone 16 Pro', ios: '26.1', dev: true }); assert.deepEqual(f.got.plain, []);
  await install(phone, file, (s) => steps.push(s));
  assert.ok(f.got.files.get('PublicStaging/NoMac.ipa').equals(bytes)); assert.equal(f.got.installed.Command, 'Install'); assert.equal(f.got.installed.bytes, bytes.length);
  assert.deepEqual(f.got.removed, ['PublicStaging/NoMac.ipa']); assert.equal(steps.at(-1).part, 0.9); assert.ok(steps.some((s) => s.step === 'copiar' && s.part === 1));
  await revealDevMode(phone); assert.equal(f.got.revealed, true);
});
test('cabo: diz o que falta sem iTunes, sem confiança, bloqueado, sem fio e com assinatura recusada', async (t) => {
  const free = net.createServer(); await new Promise((ok) => { free.listen(0, '127.0.0.1', ok); }); const { port } = free.address(); await new Promise((ok) => { free.close(ok); });
  await assert.rejects(list(port), { code: 'service' });
  const go = async (o) => { const f = await plug(t, o); return new Phone((await list(f.port))[0], f.port).open(); };
  await assert.rejects(go({ trusted: false }), { code: 'trust' }); await assert.rejects(go({ locked: true }), { code: 'locked' });
  const p = await go({ result: 'MismatchedApplicationIdentifierEntitlement' }); await assert.rejects(install(p, await save(t, ipa())), /outra equipe/); p.close();
  const f = await plug(t), q = await new Phone((await list(f.port))[0], f.port).open(), wait = q.value('DeviceName'); f.close(); await assert.rejects(wait, { code: 'gone' });
});
test('app pronto: lê quem é e avisa antes de copiar quando não vai instalar', async (t) => {
  const read = async (o) => facts(await save(t, ipa(o))), me = { udid: UDID.replace('-', ''), ios: '26.1' };
  const ok = await read(); assert.deepEqual([ok.id, ok.name, ok.version, ok.team, ok.development, ok.signed], ['br.com.loja.app', 'Loja', '1.2', 'Ana', true, true]); assert.equal(block(ok, me), null);
  assert.match(block(await read({ signed: false }), me), /não está assinado/); assert.match(block(await read({ profile: { ExpirationDate: new Date('2020-01-01') } }), me), /venceu/);
  assert.match(block(await read({ profile: { ProvisionedDevices: undefined } }), me), /App Store/); assert.equal(block(await read({ profile: { ProvisionedDevices: undefined, ProvisionsAllDevices: true } }), me), null);
  assert.match(block(await read({ profile: { ProvisionedDevices: ['00008140-FFFF'] } }), me), /lista de aparelhos/); assert.match(block(await read({ info: { MinimumOSVersion: '26.2' } }), me), /mais nova/); assert.equal(block(await read({ info: { MinimumOSVersion: '9.0' } }), me), null);
  assert.match(block(await read({ info: { DTPlatformName: 'iphonesimulator' } }), me), /simulador/);
  await assert.rejects(facts(await save(t, 'nada')), /não é um app/); await assert.rejects(facts(await save(t, zip({ 'a.txt': 'x' }))), /não é um app/);
});
test('cabo no NoMac: mostra o aparelho sem o número dele, segura o que não serve e avisa do Modo de Desenvolvedor', async (t) => {
  const { Cable } = await import('../core/cable/index.js'), f = await plug(t, { dev: false }), said = [], c = new Cable({ port: f.port, notify: (e) => said.push(e) });
  const s = await c.status(); assert.equal(s.phones[0].state, 'ok'); assert.doesNotMatch(JSON.stringify(s), new RegExp(UDID)); await assert.rejects(c.install(3), /Escolha o app/);
  assert.match((await c.pick(await save(t, ipa({ profile: { ProvisionedDevices: ['x'] } })))).phones[0].block, /lista de aparelhos/); await assert.rejects(c.install(3), /lista de aparelhos/); assert.equal(f.got.installed, null);
  assert.equal((await c.pick(await save(t, ipa()))).phones[0].block, null); const work = c.install(3); await assert.rejects(c.install(3), /terminar/); assert.equal((await c.status()).busy, true);
  assert.deepEqual(await work, { name: 'Loja', mode: true }); assert.equal(f.got.revealed, true); assert.ok(said.length > 3); await assert.rejects(c.install(9), /não está mais/);
  assert.equal((await new Cable({ port: 1 }).status()).missing, true);
});
test('do projeto ao iPhone: o GitHub só monta, sem segredo nenhum, e a assinatura é aqui', async (t) => {
  const { Builds, FILE } = await import('../core/cable/build.js'), { Cable } = await import('../core/cable/index.js'), { fakeGh } = await import('./helpers/github.js'), { actions } = await import('../core/cloud.js');
  const f = await plug(t), dir = await mkdtemp(path.join(os.tmpdir(), 'nomac-')), to = path.join(dir, 'app'), remote = 'https://github.com/ana/loja.git', said = []; t.after(() => rm(dir, { recursive: true, force: true }));
  const see = async (o, r = remote) => (await new Builds(fakeGh(o)).plan({ dir }, { remote: r })).steps.filter((x) => !x.done).map((x) => x.id).join(' ');
  assert.equal(await see({}, null), 'codigo arquivo'); await mkdir(path.join(dir, path.dirname(FILE)), { recursive: true }); await writeFile(path.join(dir, FILE), 'x'); assert.equal(await see({}), ''); assert.equal(await see({ login: false }), 'entrar arquivo'); assert.equal(await see({ file: false }), 'arquivo');
  for (const o of [{ kind: 'expo', npm: 'npm ci' }, { kind: 'flutter', container: 'Runner.xcworkspace', scheme: 'Runner', pods: true }, { kind: 'xcode', container: 'Loja.xcodeproj', scheme: 'Loja' }]) { const y = actions({ ...o, id: 'br.com.loja.app', device: true }); assert.ok(!/secrets\.|undefined|TestFlight/.test(y)); assert.match(y, /CODE_SIGNING_ALLOWED=NO|--no-codesign/); assert.match(y, /inputs\.tag/); }
  assert.match(actions({ kind: 'xcode', id: 'a.b', container: 'L.xcodeproj', scheme: 'L' }), /on: workflow_dispatch[\s\S]*TestFlight/);
  const signed = path.join(dir, 'assinado.ipa'), asked = [], signer = { ready: true, state() { return Promise.resolve({ ready: this.ready }); }, async sign(file, o) { asked.push(o.udid); await writeFile(signed, ipa()); return signed; } }, go = { repo: 'ana/loja', branch: 'main', to };
  const make = (o, more) => { const gh = fakeGh({ ipa: ipa({ signed: false }), ...o }); return [new Cable({ port: f.port, signer, notify: (e) => said.push(e), builds: new Builds({ ...gh, pause: 5, ...more }) }), gh]; };
  const [c, gh] = make({ drop: 2 }); assert.deepEqual(await c.build(3, go), { name: 'Loja', mode: false, installed: true }); assert.deepEqual(asked, [UDID]); assert.equal(c.app, null); await assert.rejects(readFile(signed));
  assert.ok(!gh.calls.some((x) => x.a[0] === 'secret' || JSON.stringify(x).includes(UDID))); assert.ok(gh.calls.some((x) => x.a.join(' ').startsWith('workflow run ios-device.yml --repo ana/loja --ref main --raw-field tag=')));
  signer.ready = false; const [no, g] = make(); await assert.rejects(no.build(3, go), /ligue a tua conta/); assert.equal(g.calls.length, 0); signer.ready = true;
  const log = [], [bad] = make({ ends: 'failure', url: true }, { line: (l) => log.push(l) }); await assert.rejects(bad.build(3, go), /falhou no passo/); assert.deepEqual(log, ['error: no such module']);
  const [stop, g2] = make({ url: true }, { pause: 40 }), work = stop.build(3, go); await assert.rejects(stop.build(3, go), /sendo montado/); setTimeout(() => stop.builds.cancel(), 60); await assert.rejects(work, /cancelada/); assert.ok(g2.calls.some((x) => x.a[1] === 'cancel')); assert.equal(stop.making, null);
});
test('cabo com mau contato: o iPhone sai durante a assinatura, volta, e o app assinado é aproveitado', async (t) => {
  const { Cable } = await import('../core/cable/index.js'), f = await plug(t), { port } = f, raw = await save(t, ipa({ signed: false })), said = []; let next = null, signs = 0;
  const signer = { state: async () => ({ ready: true }), async sign() { signs++; f.close(); setTimeout(async () => { next = await fakePhone({ port }); t.after(() => next.close()); }, 1500); return save(t, ipa()); } };
  const c = new Cable({ port, signer, notify: (e) => said.push(e.step) }); await c.pick(raw); assert.deepEqual(await c.install(3), { name: 'Loja', mode: false }); assert.equal(signs, 1); assert.ok(next.got.installed);
});
test('GitHub: entra sem terminal, mostra o código, instala o programa se faltar e para quando a pessoa cancela', async () => {
  const { Github } = await import('../core/github.js'), until = async (f) => { for (let i = 0; i < 200 && !f(); i++) await new Promise((r) => { setTimeout(r, 5); }); assert.ok(f()); };
  const make = ({ has = true, installs = true, ok = true } = {}) => {
    const said = [], calls = []; let here = has, inside = false, finish = null, killed = false;
    const run = (exe, a, { onLine } = {}) => { calls.push([exe, ...a].join(' ')); if (a[0] === 'install') { here = installs; return { done: Promise.resolve({ code: 0 }), kill() {} }; } if (a[1] === 'status') return { done: Promise.resolve({ code: inside ? 0 : 1 }), kill() {} };
      setTimeout(() => onLine('! One-time code (AB12-CD34) copied to clipboard'), 1); return { done: new Promise((r) => { finish = () => { inside = ok; r({ code: ok ? 0 : 1 }); }; }), kill() { killed = true; finish(); } }; };
    return { g: new Github({ run, where: async () => (here ? 'gh' : null), winget: async () => 'winget', notify: (e) => said.push(e) }), said, calls, finish: () => finish(), killed: () => killed };
  };
  const a = make({ has: false }); a.g.begin(); a.g.begin(); await until(() => a.g.view?.code); assert.deepEqual(a.g.view, { step: 'codigo', code: 'AB12-CD34' }); assert.ok(a.said.some((e) => e.login?.step === 'instalando')); assert.equal(a.calls.filter((c) => c.includes('auth login')).length, 1);
  a.finish(); await until(() => a.said.at(-1).ok); assert.equal(await a.g.on(), true); assert.equal(a.g.view, null);
  const b = make({ has: false, installs: false }); b.g.begin(); await until(() => b.said.at(-1).error); assert.match(b.said.at(-1).error, /não foi instalado/);
  const c = make({ ok: false }); c.g.begin(); await until(() => c.g.view?.code); c.finish(); await until(() => c.said.at(-1).error); assert.match(c.said.at(-1).error, /não confirmou/);
  const d = make({ ok: false }); d.g.begin(); await until(() => d.g.view?.code); d.g.cancel(); assert.equal(d.killed(), true); await new Promise((r) => { setTimeout(r, 20); }); assert.deepEqual(d.said.at(-1), { login: null });
});
