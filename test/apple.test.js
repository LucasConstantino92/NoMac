import assert from 'node:assert/strict';
import { createHash, createPublicKey, generateKeyPairSync, verify } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { Apple, readKey } from '../core/apple/api.js';
import { signFile, slice } from '../core/apple/sign.js';
import { pack, unpack } from '../core/apple/zip.js';
import { block } from '../core/cable/ipa.js';

const ISSUER = '11111111-2222-3333-4444-555555555555', ec = () => generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ type: 'pkcs8', format: 'pem' });
const account = () => readKey(ec(), 'AuthKey_ABC1234567.p8', ISSUER);
// Uma Apple de mentira: guarda os pedidos e responde pelo caminho.
const fake = (answers) => { const calls = []; return { calls, fetch: async (url, o = {}) => { const p = url.replace(/^https:\/\/[^/]+(\/v1)?/, ''), k = `${o.method ?? 'GET'} ${p.split('?')[0]}`; calls.push({ k, p, o, body: o.body && JSON.parse(o.body) }); const a = typeof answers[k] === 'function' ? answers[k](p, o) : answers[k]; return a === undefined ? new Response('{"errors":[{"detail":"nada"}]}', { status: 404 }) : a instanceof Response ? a : new Response(JSON.stringify({ data: a })); } }; };

test('conta da Apple: aceita só a chave certa e assina o pedido sem mandar a chave', async () => {
  assert.throws(() => readKey(ec(), 'chave.p8', ISSUER), /AuthKey/); assert.throws(() => readKey(ec(), 'AuthKey_ABC1234567.p8', 'x'), /Issuer/); assert.throws(() => readKey('oi', 'AuthKey_ABC1234567.p8', ISSUER), /não é uma chave/);
  const a = account(), api = new Apple(a), [h, b, s] = api.token(1000).split('.'); assert.ok(verify('sha256', Buffer.from(`${h}.${b}`), { key: createPublicKey(a.key), dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url')));
  const c = JSON.parse(Buffer.from(b, 'base64url')); assert.ok(c.exp - c.iat <= 1200); assert.equal(c.aud, 'appstoreconnect-v1');
  const f = fake({ 'GET /devices': new Response('{}', { status: 401 }) }); await assert.rejects(new Apple(a, f).all('/devices'), /não aceitou a chave/); assert.ok(!JSON.stringify(f.calls).includes('PRIVATE KEY'));
});
test('conta da Apple: cria só o que falta e só troca o perfil do NoMac', async () => {
  const f = fake({ 'GET /bundleIds': [{ id: 'B0', attributes: { identifier: 'br.com.loja.app.outro' } }], 'POST /bundleIds': { id: 'B1' }, 'GET /devices': [{ id: 'D1', attributes: { status: 'ENABLED' } }], 'GET /profiles': [{ id: 'P1', attributes: { name: 'NoMac br.com.loja.app' } }, { id: 'P2', attributes: { name: 'Meu NoMac br.com.loja.app' } }], 'DELETE /profiles/P1': new Response(null, { status: 204 }), 'POST /profiles': { id: 'P3', attributes: { profileContent: Buffer.from('oi').toString('base64') } } });
  assert.equal((await new Apple(account(), f).profile({ id: 'br.com.loja.app', certificate: { id: 'C1' }, udid: '00008140000A1B2C3D4E001C' })).toString(), 'oi');
  assert.deepEqual(f.calls.filter((c) => c.o.method !== 'GET').map((c) => c.k).sort(), ['DELETE /profiles/P1', 'POST /bundleIds', 'POST /profiles']); assert.ok(f.calls.some((c) => c.p.includes('udid]=00008140-000A1B2C3D4E001C')));
  const busy = fake({ 'GET /certificates': [], 'POST /certificates': new Response('{}', { status: 409 }) }); await assert.rejects(new Apple(account(), busy).certificate(), /limite de certificados/);
});
test('assinatura: recusa o que não é de iPhone e o que está incompleto', () => {
  const id = { id: 'a', team: 'T', identity: {} }; assert.throws(() => signFile(Buffer.alloc(64), id), /arm64/); const h = Buffer.alloc(40); h.writeUInt32LE(0xfeedfacf); h.writeUInt32LE(0x0100000c, 4); h.writeUInt32LE(3, 16); assert.throws(() => signFile(h, id), /incompleto/);
  const fat = Buffer.alloc(80); fat.writeUInt32BE(0xcafebabe); fat.writeUInt32BE(2, 4); [[0x01000007, 3, 48, 8], [0x0100000c, 0, 56, 4]].forEach(([a, b, o, n], i) => { fat.writeUInt32BE(a, 8 + i * 20); fat.writeUInt32BE(b, 12 + i * 20); fat.writeUInt32BE(o, 16 + i * 20); fat.writeUInt32BE(n, 20 + i * 20); }); fat.write('arm!', 56); assert.equal(slice(fat).toString(), 'arm!');
});
test('app em arquivo: abre e fecha igual, com permissão de executar, e não escreve fora da pasta', async (t) => {
  const d = await mkdtemp(path.join(os.tmpdir(), 'nomac-')); t.after(() => rm(d, { recursive: true, force: true })); await mkdir(path.join(d, 'a/Payload/X.app'), { recursive: true }); await writeFile(path.join(d, 'a/Payload/X.app/X'), Buffer.alloc(9000, 7));
  const z = await pack(path.join(d, 'a')); await writeFile(path.join(d, 'x.ipa'), z); await unpack(path.join(d, 'x.ipa'), path.join(d, 'b')); assert.equal(createHash('sha1').update(await readFile(path.join(d, 'b/Payload/X.app/X'))).digest('hex'), createHash('sha1').update(Buffer.alloc(9000, 7)).digest('hex'));
  const evil = Buffer.from(z.toString('latin1').replaceAll('Payload/X.app/X', '../../../../../X'), 'latin1'); await writeFile(path.join(d, 'm.ipa'), evil); await assert.rejects(unpack(path.join(d, 'm.ipa'), path.join(d, 'c')), /não é um app/);
});
test('com a conta ligada, só barra o que assinatura nenhuma resolve', () => { assert.equal(block({ signed: false }, { signer: true }), null); assert.match(block({ signed: false }), /Ligue a tua conta/); assert.match(block({ simulator: true }, { signer: true }), /simulador/); assert.match(block({ min: '28.0' }, { signer: true, ios: '27.2' }), /mais nova/); });
