import test from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdtempSync, readlinkSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { diagnose } from '../core/doctor.js';
import { direct } from '../core/exec.js';
import { hasItunes } from '../core/itunes.js';
import { setup } from '../core/setup.js';
import { links, linuxTerminal } from '../core/terminal.js';
import { here } from '../ui/strings.js';

const engine = { check: async () => ({ wsl: true, own: false, isim: true, tools: true, version: 'isim' }) };
const runner = (code) => { const calls = []; return { calls, run: (cmd, args) => { calls.push([cmd, ...args]); return { done: Promise.resolve({ code: code(cmd, args) ?? 0 }), kill() {} }; } }; };

test('Linux: o motor roda direto, sem o wsl.exe, na pasta pedida', () => {
  assert.deepEqual(direct('wsl.exe', ['-d', 'X', '--cd', '/app', '--exec', 'bash', '-lc', 'x', '--cd'], true), { cmd: 'bash', args: ['-lc', 'x', '--cd'], cwd: '/app' });
  assert.deepEqual(direct('wsl.exe', ['--exec', 'bash', '--cd', 'y'], true), { cmd: 'bash', args: ['--cd', 'y'], cwd: undefined });
  assert.deepEqual(direct('wsl.exe', ['--exec', 'bash'], false), { cmd: 'wsl.exe', args: ['--exec', 'bash'] });
  assert.deepEqual(direct('git', ['--exec', 'a'], true), { cmd: 'git', args: ['--exec', 'a'] });
});

test('Linux: preparar pede a senha pelo sistema só quando falta algo', async () => {
  const go = async (code) => { const f = runner(code), steps = []; const r = await setup(engine, { run: f.run, linux: true, home: os.tmpdir(), elevate: () => assert.fail(), react: false, flutter: false, onStep: (s) => steps.push(s.step) }).catch((e) => e); return { r, steps, asked: f.calls.filter(([c]) => c === 'pkexec').length }; };
  const has = (a, w) => a.includes(w);
  let x = await go(() => 0); assert.deepEqual([x.r, x.asked, new Set(x.steps)], [{ restart: false }, 0, new Set(['tools'])]);
  x = await go((c, a) => (has(a, 'falta') ? 3 : 0)); assert.deepEqual([x.r, x.asked], [{ restart: false }, 1]);
  x = await go((c, a) => (has(a, 'falta') ? 3 : c === 'pkexec' ? 126 : 0)); assert.match(x.r.message, /permissão/);
  x = await go((c, a) => (has(a, 'falta') ? 4 : 0)); assert.match(x.r.message, /Ubuntu/); assert.equal(x.asked, 0);
});

test('Linux: a lista do que falta não fala de WSL, e o cabo usa o usbmuxd', async () => {
  const d = await diagnose(engine, { linux: true, apple: async () => false, mem: () => 16e9, disk: async () => ({ bavail: 1e9, bsize: 100 }) });
  assert.equal(d.ready, true); assert.deepEqual(d.items.map((i) => i.id), ['ram', 'disk', 'isim', 'tools', 'itunes']); assert.match(d.items.at(-1).title, /usbmuxd/);
  assert.equal(await hasItunes({ run: runner(() => 0).run, linux: true, live: async () => false }), true);
  assert.equal(await hasItunes({ run: runner(() => 1).run, linux: true, live: async () => false }), false);
});

test('Linux: os textos trocam Windows por Linux sem mexer no resto', () => {
  assert.equal(here('Crie apps de iPhone no Windows', true), 'Crie apps de iPhone no Linux');
  assert.equal(here('Crie apps de iPhone no Windows', false), 'Crie apps de iPhone no Windows');
});

test('Linux: atalhos do terminal não passam por cima do que já existe', { skip: process.platform === 'win32' && 'atalhos pedem administrador no Windows' }, async (t) => {
  const bin = mkdtempSync(path.join(os.tmpdir(), 'nomac-')); t.after(() => rmSync(bin, { recursive: true }));
  writeFileSync(path.join(bin, 'open'), 'meu');
  links('/opt/NoMac/resources/app/terminal', true, bin); links('/opt/novo/terminal', true, bin);
  assert.equal(readlinkSync(path.join(bin, 'nomac')), '/opt/novo/terminal/linux'); assert.equal(await readFile(path.join(bin, 'open'), 'utf8'), 'meu');
  links('/opt/novo/terminal', false, bin); assert.equal(existsSync(path.join(bin, 'xcrun')), false); assert.equal(await readFile(path.join(bin, 'open'), 'utf8'), 'meu');
});

test('Linux: usa o programa de terminal que a pessoa tem', { skip: process.platform === 'win32' && 'caminhos do Linux' }, (t) => {
  const bin = mkdtempSync(path.join(os.tmpdir(), 'nomac-')); t.after(() => rmSync(bin, { recursive: true }));
  assert.throws(() => linuxTerminal('x', [bin]), /terminal/);
  writeFileSync(path.join(bin, 'konsole'), ''); chmodSync(path.join(bin, 'konsole'), 0o755);
  assert.deepEqual(linuxTerminal('oi', [bin]), [path.join(bin, 'konsole'), ['-e', 'bash', '-lc', 'oi\nexec bash']]);
});

test('Linux: o pacote pede os mesmos programas que a preparação confere', async () => {
  const p = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')), sh = await readFile(new URL('../engine/setup.sh', import.meta.url), 'utf8');
  for (const name of /PACOTES="([^"]+)"/.exec(sh)[1].split(' ')) assert.ok(p.build.deb.depends.includes(name), name);
});
