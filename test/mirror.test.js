import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Mirror, orders } from '../core/mirror.js';
import { Tela } from '../core/screen.js';
import { table } from '../ui/strings.js';

const quadro = (w, h, bands) => { const head = Buffer.alloc(6); head.writeUInt16BE(w); head.writeUInt16BE(h, 2); head.writeUInt16BE(bands.length, 4); return Buffer.concat([head, ...bands.map(([y, s]) => { const b = Buffer.alloc(6); b.writeUInt16BE(y); b.writeUInt32BE(s.length, 2); return Buffer.concat([b, Buffer.from(s)]); })]); };
function fake() { const s = new EventEmitter(); Object.assign(s, { tela: new Tela(), state: { device: 'on' }, got: [], lang: 'en', set(p) { Object.assign(s.state, p); }, line() {}, touch: (v) => s.got.push(v), input: (v) => s.got.push(v), frame(b) { s.emit('frame', s.tela.add(b)); } }); return s; }
const box = () => { const d = {}; return { get: (k) => d[k], put: (k, v) => { d[k] = v; } }; };
const get = (url, body) => fetch(url, body && { method: 'POST', body: JSON.stringify(body) });

test('iPhone sem instalar: só abre com a chave, e a chave fica até trocar', async (t) => {
  const session = fake(), store = box(), m = new Mirror({ session, store, host: '127.0.0.1', port: 0 }); t.after(() => m.close()); await m.open();
  const { url, qr } = session.state.espelho, root = new URL('/', url).href; assert.match(qr, /^data:image/); assert.match(url, /\/[\da-f]{32}\/$/);
  for (const bad of ['', 'x/', `${'0'.repeat(32)}/`, 'remote.js', `${'0'.repeat(32)}/s?c=abcdef`]) assert.equal((await get(root + bad)).status, 404, bad);
  for (const bad of ['main.js', 'app.js', 'constructor', 'remote.html']) assert.equal((await get(url + bad)).status, 404, bad);
  const raw = await new Promise((ok) => { http.get({ host: '127.0.0.1', port: new URL(url).port, path: `${new URL(url).pathname}..%2fserver.js` }, (r) => { r.resume(); ok(r.statusCode); }); }); assert.equal(raw, 404);
  const r = await get(url), page = await r.text(); assert.equal(r.status, 200); assert.match(page, /Got it/); assert.doesNotMatch(page, /\{\{/); assert.match(r.headers.get('content-security-policy'), /default-src 'none'/); assert.equal((await get(`${url}remote.js`)).status, 200);
  m.close(); assert.equal(session.state.espelho, null); await assert.rejects(get(url)); await m.open(); assert.equal(new URL(session.state.espelho.url).pathname, new URL(url).pathname);
  await m.renew(); assert.notEqual(new URL(session.state.espelho.url).pathname, new URL(url).pathname);
});
test('iPhone sem instalar: manda a tela inteira, depois só o que mudou, e junta o que atrasou', async (t) => {
  const session = fake(), m = new Mirror({ session, store: box(), host: '127.0.0.1', port: 0, wait: 80 }); t.after(() => m.close()); await m.open(); const { url } = session.state.espelho, s = `${url}s?c=abcdef`;
  const read = async (u = s) => { const r = await get(u); if (r.status !== 200) return r.status; const b = Buffer.from(await r.arrayBuffer()), out = []; for (let o = 6; o < b.length;) { const n = b.readUInt32BE(o + 2); out.push(`${b.readUInt16BE(o)}${b.toString('utf8', o + 6, o + 6 + n)}`); o += 6 + n; } assert.equal(b.readUInt16BE(4), out.length); return out.sort().join(' '); };
  session.frame(quadro(10, 20, [[0, 'a'], [8, 'b']])); assert.equal(await read(`${s}&n=1`), '0a 8b'); assert.equal(session.state.espelho.on, true); assert.equal(await read(), 204);
  const next = read(); await new Promise((ok) => { setTimeout(ok, 20); }); session.frame(quadro(10, 20, [[8, 'c']])); assert.equal(await next, '8c');
  session.frame(quadro(10, 20, [[0, 'd']])); session.frame(quadro(10, 20, [[0, 'e'], [8, 'f']])); assert.equal(await read(), '0e 8f'); assert.equal(await read(`${s}&n=1`), '0e 8f');
  session.frame(quadro(20, 10, [[0, 'g']])); assert.equal(await read(), '0g'); session.state.device = 'off'; const r = await get(s); assert.equal(r.status, 204); assert.equal(r.headers.get('x-iphone'), 'off');
  await new Promise((ok) => { setTimeout(ok, 120); }); m.count(); assert.equal(session.state.espelho.on, false);
});
test('iPhone sem instalar: aceita só dedo, texto e poucos botões', async (t) => {
  assert.deepEqual(orders({ t: ['d 1 2', 'm 3.5 4', 'x', 'w 1 2 3 4', 'd 1 2; home', 5] }), [['touch', ['d 1 2', 'm 3.5 4']]]); assert.deepEqual(orders({ text: 'oi; home\nkey x' }), [['input', 'type oi\\; home key x']]);
  assert.deepEqual(orders({ key: 'x' }), []); assert.deepEqual(orders({ go: 'lock' }), []); assert.deepEqual(orders({ pinch: [1, 2, 99] }), [['input', 'pinch 1.0 2.0 2.500 0.12']]); assert.deepEqual(orders({ pinch: [1, 2, null] }), []); assert.deepEqual(orders(null), []);
  const session = fake(), m = new Mirror({ session, store: box(), host: '127.0.0.1', port: 0 }); t.after(() => m.close()); await m.open(); const { url } = session.state.espelho;
  assert.equal((await get(`${url}i`, { go: 'home' })).status, 204); assert.deepEqual(session.got, ['home']); assert.equal((await fetch(`${url}i`, { method: 'POST', body: '{' })).status, 400); await get(`${url}i`, { text: 'x'.repeat(9000) }).catch(() => {}); assert.equal(session.got.length, 1);
  session.state.device = 'off'; await get(`${url}i`, { go: 'home' }); assert.equal(session.got.length, 1);
});
test('iPhone sem instalar: a página tem inglês e espanhol', async () => {
  const page = await readFile(new URL('../ui/remote.html', import.meta.url), 'utf8'); for (const [, s] of page.matchAll(/\{\{(.+?)\}\}/g)) assert.ok(table[s], s);
});
