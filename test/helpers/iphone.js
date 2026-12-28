// Um iPhone de mentira no cabo, para testar sem aparelho: serviço da Apple (usbmux), lockdown com TLS, pasta de entrada (AFC) e instalador.
import net from 'node:net';
import tls from 'node:tls';
import { crc32, deflateRawSync } from 'node:zlib';
import { generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { build, parse } from '../../core/cable/plist.js';

const der = (tag, ...parts) => { const b = Buffer.concat(parts), n = b.length; return Buffer.concat([Buffer.from(n < 128 ? [tag, n] : n < 256 ? [tag, 0x81, n] : [tag, 0x82, n >> 8, n & 255]), b]); };
function identity() {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const alg = der(0x30, Buffer.from('06092a864886f70d01010b0500', 'hex')), name = der(0x30, der(0x31, der(0x30, Buffer.from('0603550403', 'hex'), der(0x0c, Buffer.from('teste')))));
  const time = (s) => der(0x17, Buffer.from(s)), body = der(0x30, der(0xa0, der(2, Buffer.from([2]))), der(2, Buffer.from([1])), alg, name, der(0x30, time('200101000000Z'), time('491231000000Z')), name, publicKey.export({ type: 'spki', format: 'der' }));
  const cert = der(0x30, body, alg, der(3, Buffer.from([0]), sign('sha256', body, privateKey)));
  return { key: Buffer.from(privateKey.export({ type: 'pkcs1', format: 'pem' })), cert: Buffer.from(`-----BEGIN CERTIFICATE-----\n${cert.toString('base64').replace(/.{64}/g, '$&\n')}\n-----END CERTIFICATE-----\n`) };
}
// Monta um .ipa pequeno: { nome: conteúdo }.
export function zip(files) {
  const parts = [], dir = []; let at = 0;
  for (const [name, raw] of Object.entries(files)) {
    const data = Buffer.from(raw), body = deflateRawSync(data), n = Buffer.from(name), h = Buffer.alloc(30), c = Buffer.alloc(46), crc = crc32(data);
    h.writeUInt32LE(0x04034b50); h.writeUInt16LE(20, 4); h.writeUInt16LE(8, 8); h.writeUInt32LE(crc, 14); h.writeUInt32LE(body.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50); c.writeUInt16LE(20, 6); c.writeUInt16LE(8, 10); c.writeUInt32LE(crc, 16); c.writeUInt32LE(body.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    parts.push(h, n, body); dir.push(c, n); at += 30 + n.length + body.length;
  }
  const d = Buffer.concat(dir), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50); e.writeUInt16LE(dir.length / 2, 8); e.writeUInt16LE(dir.length / 2, 10); e.writeUInt32LE(d.length, 12); e.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, d, e]);
}
export const UDID = '00008140-000A1B2C3D4E001C';
export function ipa({ profile = {}, info = {}, signed = true } = {}) {
  const app = 'Payload/Loja.app/', prof = build({ TeamName: 'Ana', ExpirationDate: new Date('2049-01-01'), ProvisionedDevices: [UDID], Entitlements: { 'get-task-allow': true }, ...profile });
  return zip({ [`${app}Info.plist`]: build({ CFBundleIdentifier: 'br.com.loja.app', CFBundleName: 'Loja', CFBundleShortVersionString: '1.2', MinimumOSVersion: '17.0', DTPlatformName: 'iphoneos', ...info }),
    ...(signed ? { [`${app}embedded.mobileprovision`]: Buffer.concat([Buffer.from([0x30, 0x82, 1, 2]), prof, Buffer.from([0, 1, 2])]), [`${app}_CodeSignature/CodeResources`]: 'x' } : {}), [`${app}Loja`]: randomBytes(700000) });
}

export async function fakePhone({ trusted = true, locked = false, result = null, dev = true, port = 0 } = {}) {
  const host = identity(), phone = identity(), got = { files: new Map(), removed: [], installed: null, revealed: false, plain: [] };
  const pair = build({ HostID: 'HOST-1', SystemBUID: 'BUID-1', HostCertificate: host.cert, HostPrivateKey: host.key, RootCertificate: host.cert, RootPrivateKey: host.key, DeviceCertificate: phone.cert, WiFiMACAddress: '00:00:00:00:00:00', EscrowBag: Buffer.from('x') });
  const reader = (s) => { let buf = Buffer.alloc(0), wake; s.on('data', (d) => { buf = Buffer.concat([buf, d]); wake?.(); }); s.on('close', () => { wake?.(new Error('fim')); }); s.on('error', () => {}); s.resume();
    return { async read(n) { while (buf.length < n) { if (s.destroyed) throw new Error('fim'); await new Promise((ok, no) => { wake = (e) => (e ? no(e) : ok()); }); } const b = buf.subarray(0, n); buf = buf.subarray(n); return b; }, stop() { s.removeAllListeners('data'); s.pause(); return buf; } }; };
  const say = (s, o) => { const b = build(o), h = Buffer.alloc(4); h.writeUInt32BE(b.length); s.write(Buffer.concat([h, b])); };
  const hear = async (r) => parse(await r.read((await r.read(4)).readUInt32BE()));
  const guard = (s) => new tls.TLSSocket(s, { isServer: true, key: phone.key, cert: phone.cert, requestCert: true, rejectUnauthorized: false });
  const VALUES = { DeviceName: 'iPhone da Ana', ProductType: 'iPhone17,1', MarketingName: 'iPhone 16 Pro', ProductVersion: '26.1', DeviceClass: 'iPhone', UniqueDeviceID: UDID, BuildVersion: '23B85', DeveloperModeStatus: dev };
  const NAMES = { 'com.apple.afc': 1001, 'com.apple.mobile.installation_proxy': 1002, 'com.apple.amfi.lockdown': 1003 };
  const services = {
    async 62078(s) {
      let r = reader(s), session = false;
      for (;;) {
        const q = await hear(r), base = { Request: q.Request };
        if (q.Request === 'QueryType') say(s, { ...base, Type: 'com.apple.mobile.lockdown' });
        else if (q.Request === 'GetValue') { const v = q.Key ? VALUES[q.Key] : VALUES; if (!session) got.plain.push(q.Key); say(s, v === undefined ? { ...base, Error: 'MissingValue' } : { ...base, Key: q.Key, Value: v }); }
        else if (q.Request === 'StartSession') {
          if (locked) { say(s, { ...base, Error: 'PasswordProtected' }); continue; }
          if (q.HostID !== 'HOST-1') { say(s, { ...base, Error: 'InvalidHostID' }); continue; }
          say(s, { ...base, SessionID: 'S', EnableSessionSSL: true }); r.stop(); s = guard(s); r = reader(s); session = true;
        } else if (q.Request === 'StartService') say(s, NAMES[q.Service] && session ? { ...base, Service: q.Service, Port: NAMES[q.Service], EnableServiceSSL: true } : { ...base, Error: 'InvalidService' });
        else say(s, { ...base, Result: 'Success' });
      }
    },
    async 1001(raw) {
      const s = guard(raw), r = reader(s), open = new Map(); let next = 1;
      for (;;) {
        const h = await r.read(40), all = Number(h.readBigUInt64LE(8)), op = Number(h.readBigUInt64LE(32)), b = Buffer.from(await r.read(all - 40));
        const back = (kind, body) => { const o = Buffer.alloc(40); h.copy(o, 0, 0, 40); o.writeBigUInt64LE(BigInt(40 + body.length), 8); o.writeBigUInt64LE(BigInt(40 + body.length), 16); o.writeBigUInt64LE(BigInt(kind), 32); s.write(Buffer.concat([o, body])); };
        const status = (n) => { const o = Buffer.alloc(8); o.writeBigUInt64LE(BigInt(n)); back(1, o); }, name = (from) => b.toString('utf8', from, b.indexOf(0, from));
        if (op === 13) { const id = Buffer.alloc(8); id.writeBigUInt64LE(BigInt(next)); open.set(next++, { name: name(8), parts: [] }); back(14, id); }
        else if (op === 16) { open.get(Number(b.readBigUInt64LE())).parts.push(b.subarray(8)); status(0); }
        else if (op === 20) { const f = open.get(Number(b.readBigUInt64LE())); got.files.set(f.name.replace(/^\//, ''), Buffer.concat(f.parts)); status(0); }
        else if (op === 8) { got.removed.push(name(0)); status(0); } else if (op === 10) { back(2, Buffer.from('st_size\x000\0st_ifmt\0S_IFDIR\0')); } else status(0);
      }
    },
    async 1002(raw) {
      const s = guard(raw), q = await hear(reader(s)); got.installed = { ...q, bytes: got.files.get(q.PackagePath?.replace(/^\//, ''))?.length };
      for (const p of [5, 40, 90]) { say(s, { Status: 'InstallingApplication', PercentComplete: p }); await new Promise((ok) => { setTimeout(ok, 30); }); }
      say(s, result ? { Error: result, ErrorDescription: 'motivo' } : { Status: 'Complete' });
    },
    async 1003(raw) { const s = guard(raw), q = await hear(reader(s)); got.revealed = q.action === 0; say(s, { success: true }); },
  };
  const socks = new Set(), server = net.createServer(async (s) => {
    socks.add(s); s.on('close', () => socks.delete(s)); const r = reader(s);
    try {
      for (;;) {
        const h = await r.read(16), q = parse(await r.read(h.readUInt32LE() - 16)), back = (o) => { const b = build(o), k = Buffer.alloc(16); [16 + b.length, 1, 8, h.readUInt32LE(12)].forEach((v, i) => k.writeUInt32LE(v, i * 4)); s.write(Buffer.concat([k, b])); };
        const Properties = { SerialNumber: UDID, ConnectionType: 'USB', DeviceID: 3, ProductID: 4776, LocationID: 0, ConnectionSpeed: 480000000 };
        if (q.MessageType === 'ListDevices') back({ DeviceList: [{ DeviceID: 3, MessageType: 'Attached', Properties }, { DeviceID: 4, MessageType: 'Attached', Properties: { ...Properties, DeviceID: 4, ConnectionType: 'Network' } }] });
        else if (q.MessageType === 'ReadPairRecord') back(trusted ? { PairRecordData: pair } : { MessageType: 'Result', Number: 2 });
        else if (q.MessageType === 'ReadBUID') back({ BUID: 'BUID-1' });
        else if (q.MessageType === 'Connect') { const p = ((q.PortNumber & 255) << 8) | (q.PortNumber >> 8), f = services[p]; back({ MessageType: 'Result', Number: f ? 0 : 3 }); if (f) { r.stop(); return await f(s); } }
        else back({ MessageType: 'Result', Number: 0 });
      }
    } catch { /* o outro lado fechou */ }
  });
  await new Promise((ok) => { server.listen(port, '127.0.0.1', ok); });
  return { port: server.address().port, got, close: () => { socks.forEach((s) => s.destroy()); server.close(); } };
}
