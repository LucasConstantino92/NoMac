import { open } from 'node:fs/promises';
import { promisify } from 'node:util';
import { inflateRaw } from 'node:zlib';
import { parse } from './plist.js';

// Lê do app pronto (.ipa) só o que diz quem é, quem assinou e em quais aparelhos entra. Nada é extraído para o disco.
const inflate = promisify(inflateRaw), BAD = 'Este arquivo não é um app de iPhone (.ipa).';
async function entries(f) {
  const { size } = await f.stat(), tail = Buffer.alloc(Math.min(size, 65557)); await f.read(tail, 0, tail.length, size - tail.length);
  const e = tail.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1')); if (e < 0) throw new Error(BAD);
  const n = tail.readUInt32LE(e + 12), at = tail.readUInt32LE(e + 16); if (at + n > size) throw new Error(BAD);
  const dir = Buffer.alloc(n), out = new Map(); await f.read(dir, 0, n, at);
  for (let i = 0; i + 46 <= n && dir.readUInt32LE(i) === 0x02014b50;) { const name = dir.readUInt16LE(i + 28); out.set(dir.toString('utf8', i + 46, i + 46 + name), { way: dir.readUInt16LE(i + 10), size: dir.readUInt32LE(i + 20), at: dir.readUInt32LE(i + 42) }); i += 46 + name + dir.readUInt16LE(i + 30) + dir.readUInt16LE(i + 32); }
  return out;
}
async function take(f, e) {
  if (!e) return null; if (e.size > 8e6) throw new Error(BAD);
  const h = Buffer.alloc(30); await f.read(h, 0, 30, e.at);
  const b = Buffer.alloc(e.size); await f.read(b, 0, e.size, e.at + 30 + h.readUInt16LE(26) + h.readUInt16LE(28));
  return e.way ? inflate(b, { maxOutputLength: 16e6 }) : b;
}
export async function facts(file) {
  const f = await open(file);
  try {
    const all = await entries(f), info = [...all.keys()].find((n) => /^Payload\/[^/]+\.app\/Info\.plist$/.test(n)); if (!info) throw new Error(BAD);
    const app = info.slice(0, -10), p = parse(await take(f, all.get(info))), cms = await take(f, all.get(`${app}embedded.mobileprovision`));
    const from = cms?.indexOf('<?xml') ?? -1, to = cms?.indexOf('</plist>') ?? -1, prof = from >= 0 && to > from ? parse(cms.subarray(from, to + 8)) : null;
    return { file, id: p.CFBundleIdentifier, name: p.CFBundleDisplayName || p.CFBundleName, version: p.CFBundleShortVersionString, min: p.MinimumOSVersion, simulator: /simulator/i.test(p.DTPlatformName ?? ''),
      signed: !!prof && all.has(`${app}_CodeSignature/CodeResources`), team: prof?.TeamName, expires: prof?.ExpirationDate ?? null, devices: prof?.ProvisionedDevices ?? null, everyone: !!prof?.ProvisionsAllDevices, development: !!prof?.Entitlements?.['get-task-allow'] };
  } finally { await f.close(); }
}
const plain = (id) => id.replaceAll('-', '').toLowerCase(), older = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) < (y[i] ?? 0); return false; };
// O que impediria a instalação, dito antes de copiar. null: pode instalar.
// signer: o NoMac pode assinar aqui, então só barra o que assinatura nenhuma resolve.
export function block(app, { udid, ios, signer } = {}, now = new Date()) {
  if (app.simulator) return 'Este app foi montado para o simulador. Monte a versão para iPhone.';
  if (ios && app.min && older(ios, app.min)) return 'O app pede uma versão do iOS mais nova que a deste iPhone.';
  if (signer) return null;
  if (!app.signed) return 'Este app não está assinado. Ligue a tua conta da Apple, e o NoMac assina aqui.';
  if (app.expires && app.expires < now) return 'A assinatura deste app venceu. Monte e assine de novo.';
  if (!app.devices && !app.everyone) return 'Este app foi assinado para a App Store. Para instalar pelo cabo, assine para desenvolvimento ou Ad Hoc.';
  if (udid && app.devices && !app.devices.some((d) => plain(d) === plain(udid))) return 'Este iPhone não está na lista de aparelhos da assinatura. Cadastre o aparelho no site da Apple e assine de novo.';
  return null;
}
