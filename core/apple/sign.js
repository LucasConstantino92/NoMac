import { createHash, sign as rsa, X509Certificate } from 'node:crypto';
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { build, parse } from '../cable/plist.js';
import { bool, int, kids, nul, octets, oid, read, seq, set, tag, time, utf8 } from './der.js';

// Assina um app de iPhone neste computador, no formato da Apple. Nada sai daqui: a chave particular chega pronta e é usada só na memória.
const sha = (kind, b) => createHash(kind).update(b).digest(), PAGE = 4096, SHA256 = '2.16.840.1.101.3.4.2.1';
const blob = (magic, ...p) => { const body = Buffer.concat(p), h = Buffer.alloc(8); h.writeUInt32BE(magic); h.writeUInt32BE(8 + body.length, 4); return Buffer.concat([h, body]); };
const align = (n, a) => Math.ceil(n / a) * a;

// Permissões em DER, que o iPhone lê desde o iOS 15.
const one = (v) => (typeof v === 'boolean' ? bool(v) : typeof v === 'string' ? utf8(v) : typeof v === 'number' ? int(v) : Array.isArray(v) ? seq(...v.map(one)) : dict(v));
const dict = (o) => tag(0xb0, ...Object.keys(o).sort().map((k) => seq(utf8(k), one(o[k]))));
export const rights = (o) => tag(0x70, int(1), dict(o));

// Só o pedaço arm64: o iPhone não usa os outros.
export function slice(b) {
  if (b.readUInt32BE() !== 0xcafebabe) return b;
  for (let i = 0, n = b.readUInt32BE(4); i < n; i++) { const at = 8 + i * 20; if (b.readUInt32BE(at) === 0x0100000c && (b.readUInt32BE(at + 4) & 0xffffff) === 0) { const o = b.readUInt32BE(at + 8); return Buffer.from(b.subarray(o, o + b.readUInt32BE(at + 12))); } }
  throw new Error('O app não tem código para iPhone (arm64).');
}
function header(b) {
  if (b.length < 32 || b.readUInt32LE() !== 0xfeedfacf || b.readUInt32LE(4) !== 0x0100000c) throw new Error('O app não tem código para iPhone (arm64).');
  const h = { count: b.readUInt32LE(16), size: b.readUInt32LE(20), main: b.readUInt32LE(12) === 2, first: Infinity };
  for (let i = 0, at = 32; i < h.count; i++) {
    const cmd = b.readUInt32LE(at), size = b.readUInt32LE(at + 4); if (size < 8 || at + size > b.length) throw new Error('O arquivo do app está incompleto.');
    if (cmd === 0x19) {
      const name = b.toString('latin1', at + 8, at + 24).replace(/\0.*/s, ''), seg = { at, off: Number(b.readBigUInt64LE(at + 40)), len: Number(b.readBigUInt64LE(at + 48)) }; if (name === '__TEXT') h.text = seg; if (name === '__LINKEDIT') h.link = seg;
      for (let k = 0; k < b.readUInt32LE(at + 64); k++) { const s = at + 72 + k * 80, off = b.readUInt32LE(s + 48); if (off) h.first = Math.min(h.first, off); }
    }
    if (cmd === 0x1d) h.sig = { at, off: b.readUInt32LE(at + 8) };
    at += size;
  }
  if (!h.link || !h.text) throw new Error('O arquivo do app está incompleto.');
  return h;
}

function directory({ code, id, team, special, main, text, debug }) {
  const ident = Buffer.from(`${id}\0`), t = Buffer.from(`${team}\0`), n = Math.ceil(code.length / PAGE), most = Math.max(...Object.keys(special).map(Number)), start = 88 + ident.length + t.length, hashes = start + most * 32, b = Buffer.alloc(hashes + n * 32);
  [0xfade0c02, b.length, 0x20400, 0, hashes, 88, most, n, code.length].forEach((v, i) => b.writeUInt32BE(v, i * 4));
  b[36] = 32; b[37] = 2; b[39] = 12; b.writeUInt32BE(88 + ident.length, 48); b.writeBigUInt64BE(BigInt(text.off), 64); b.writeBigUInt64BE(BigInt(text.len), 72); b.writeBigUInt64BE(BigInt(main ? (debug ? 0x11 : 1) : 0), 80);
  ident.copy(b, 88); t.copy(b, 88 + ident.length); for (const [k, v] of Object.entries(special)) v.copy(b, hashes - k * 32);
  for (let i = 0; i < n; i++) sha('sha256', code.subarray(i * PAGE, (i + 1) * PAGE)).copy(b, hashes + i * 32);
  return b;
}
// O selo em CMS sobre o índice de resumos do app, com a data e os certificados até a raiz da Apple.
export function seal(cd, { key, cert, chain }, now = new Date()) {
  const digest = sha('sha256', cd), leaf = kids(read(read(cert).body).body), at = leaf[0].tag === 0xa0 ? 1 : 0, alg = seq(oid(SHA256), nul), attr = (o, ...v) => seq(oid(o), set(...v));
  const attrs = [attr('1.2.840.113549.1.9.3', oid('1.2.840.113549.1.7.1')), attr('1.2.840.113549.1.9.5', time(now)), attr('1.2.840.113549.1.9.4', octets(digest)),
    attr('1.2.840.113635.100.9.1', octets(build({ cdhashes: [digest.subarray(0, 20)] }))), attr('1.2.840.113635.100.9.2', seq(oid(SHA256), octets(digest)))], plain = set(...attrs);
  const info = seq(int(1), seq(leaf[at + 2].all, leaf[at].all), alg, Buffer.concat([Buffer.from([0xa0]), plain.subarray(1)]), seq(oid('1.2.840.113549.1.1.1'), nul), octets(rsa('sha256', plain, key)));
  return seq(oid('1.2.840.113549.1.7.2'), tag(0xa0, seq(int(1), set(alg), seq(oid('1.2.840.113549.1.7.1')), tag(0xa0, ...chain, cert), set(info))));
}
const subject = (cert) => /(?:^|\n)CN=(.*)/.exec(new X509Certificate(cert).subject)?.[1] ?? '';
// Exigência padrão da Apple: mesmo identificador, mesma pessoa, raiz da Apple.
function rules(id, cn) {
  const u = (...n) => { const b = Buffer.alloc(n.length * 4); n.forEach((v, i) => b.writeUInt32BE(v, i * 4)); return b; }, s = (x) => { const d = Buffer.from(x), b = Buffer.alloc(4 + align(d.length, 4)); b.writeUInt32BE(d.length); d.copy(b, 4); return b; };
  const oidBody = Buffer.from('2a864886f763640602 01'.replace(' ', ''), 'hex'), req = blob(0xfade0c00, u(1), u(6), u(2), s(id), u(6), u(15), u(6), u(11, 0), s('subject.CN'), u(1), s(cn), u(14, 1), s(oidBody), u(0));
  return blob(0xfade0c01, u(1, 3, 20), req);
}
export function signFile(raw, { id, team, identity, special = {}, entitlements, now }) {
  let b = Buffer.from(slice(raw)); const h = header(b); let end = h.sig?.off ?? align(b.length, 16);
  if (!h.sig) {      // o Mac entrega sem assinatura: abre o lugar dela no cabeçalho
    const at = 32 + h.size; if (at + 16 > h.first || b.subarray(at, at + 16).some(Boolean)) throw new Error('Não há espaço para assinar este app.');
    b.writeUInt32LE(0x1d, at); b.writeUInt32LE(16, at + 4); b.writeUInt32LE(h.count + 1, 16); b.writeUInt32LE(h.size + 16, 20); h.sig = { at };
  }
  b = Buffer.concat([b.subarray(0, end), Buffer.alloc(Math.max(0, end - b.length))]); end = b.length;
  const reqs = rules(id, subject(identity.cert)), ent = h.main && entitlements ? [blob(0xfade7171, build(entitlements)), blob(0xfade7172, rights(entitlements))] : [], sp = { ...special, 2: sha('sha256', reqs), ...(ent[0] && { 5: sha('sha256', ent[0]), 7: sha('sha256', ent[1]) }) };
  const room = align(9000 + Math.ceil(end / PAGE) * 32 + ent.reduce((n, e) => n + e.length, 0) + id.length + team.length + identity.chain.reduce((n, c) => n + c.length, identity.cert.length), 16);
  b.writeUInt32LE(end, h.sig.at + 8); b.writeUInt32LE(room, h.sig.at + 12); const len = end + room - h.link.off; b.writeBigUInt64LE(BigInt(len), h.link.at + 48); b.writeBigUInt64LE(BigInt(align(len, 16384)), h.link.at + 32);
  const cd = directory({ code: b, id, team, special: sp, main: h.main, text: h.text, debug: entitlements?.['get-task-allow'] === true }), parts = [[0, cd], [2, reqs], ...(ent[0] ? [[5, ent[0]], [7, ent[1]]] : []), [0x10000, blob(0xfade0b01, seal(cd, identity, now))]];
  const index = Buffer.alloc(4 + parts.length * 8); index.writeUInt32BE(parts.length); let at = 8 + index.length; parts.forEach(([k, p], i) => { index.writeUInt32BE(k, 4 + i * 8); index.writeUInt32BE(at, 8 + i * 8); at += p.length; });
  const all = blob(0xfade0cc0, index, ...parts.map(([, p]) => p)); if (all.length > room) throw new Error('A assinatura não coube no app.');
  return Buffer.concat([b, all, Buffer.alloc(room - all.length)]);
}

const LPROJ = { '^.*\\.lproj/': { optional: true, weight: 1000 }, '^.*\\.lproj/locversion.plist$': { omit: true, weight: 1100 }, '^Base\\.lproj/': { weight: 1010 } };
async function walk(dir, at = '') { const out = []; for (const e of await readdir(path.join(dir, at), { withFileTypes: true })) { const p = at ? `${at}/${e.name}` : e.name; if (e.isDirectory()) out.push(...await walk(dir, p)); else if (e.isFile()) out.push(p); else throw new Error(`O app tem um atalho que o iPhone não aceita (${p}).`); } return out.sort(); }
async function resources(dir, exe) {
  const files = {}, files2 = {};
  for (const p of await walk(dir)) {
    if (p === exe || p.startsWith('_CodeSignature/') || /(^|\/)\.DS_Store$|\.lproj\/locversion\.plist$/.test(p)) continue;
    const b = await readFile(path.join(dir, p)), hash = sha('sha1', b), optional = /\.lproj\//.test(p) && !p.startsWith('Base.lproj/'); files[p] = optional ? { hash, optional } : hash;
    if (!/^(Info\.plist|PkgInfo)$/.test(p)) files2[p] = { hash2: sha('sha256', b), ...(optional && { optional }) };
  }
  return build({ files, files2, rules: { '^.*': true, ...LPROJ, '^version.plist$': true }, rules2: { '.*\\.dSYM($|/)': { weight: 11 }, '^(.*/)?\\.DS_Store$': { omit: true, weight: 2000 }, '^.*': true, ...LPROJ, '^Info\\.plist$': { omit: true, weight: 20 }, '^PkgInfo$': { omit: true, weight: 20 }, '^embedded\\.provisionprofile$': { weight: 20 }, '^version\\.plist$': { weight: 20 } } });
}
async function bundle(dir, opt) {
  const plist = await readFile(path.join(dir, 'Info.plist')), info = parse(plist), exe = path.basename(String(info.CFBundleExecutable ?? '')), id = info.CFBundleIdentifier; if (!exe || !id) throw new Error('O app está sem nome ou identificador.');
  await rm(path.join(dir, '_CodeSignature'), { recursive: true, force: true }); await mkdir(path.join(dir, '_CodeSignature'));
  const seal2 = await resources(dir, exe), file = path.join(dir, exe); await writeFile(path.join(dir, '_CodeSignature', 'CodeResources'), seal2);
  await writeFile(file, signFile(await readFile(file), { ...opt, id, special: { 1: sha('sha256', plist), 3: sha('sha256', seal2) } }));
}
// De dentro para fora: o app guarda o resumo das bibliotecas já assinadas.
export async function signApp(app, { identity, profile, team, entitlements, now }) {
  const inner = async (dir) => {
    for (const e of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
      const p = path.join(dir, e.name);
      if (e.isDirectory() && /\.appex$/.test(e.name)) throw new Error('Este app tem uma extensão, como um widget. O NoMac ainda não assina extensões.');
      if (e.isDirectory()) await inner(p); if (e.isDirectory() && /\.framework$/.test(e.name)) await bundle(p, { identity, team, now });
      if (e.isFile() && /\.dylib$/.test(e.name)) await writeFile(p, signFile(await readFile(p), { id: e.name.replace(/\.dylib$/, ''), team, identity, now }));
    }
  };
  await stat(path.join(app, 'Info.plist')); await inner(app); await writeFile(path.join(app, 'embedded.mobileprovision'), profile); await bundle(app, { identity, team, entitlements, now });
}
