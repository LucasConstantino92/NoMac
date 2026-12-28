import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { crc32, deflateRaw, inflateRaw } from 'node:zlib';

// Abre e fecha um .ipa. O Windows não guarda a permissão de executar, então ela é escrita aqui para todos os arquivos.
const inflate = promisify(inflateRaw), deflate = promisify(deflateRaw), BAD = 'Este arquivo não é um app de iPhone (.ipa).';
export async function unpack(file, to) {
  const b = await readFile(file), e = b.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1')); if (e < 0) throw new Error(BAD); let total = 0;
  for (let i = b.readUInt32LE(e + 16), n = b.readUInt16LE(e + 10); n-- > 0;) {
    if (b.readUInt32LE(i) !== 0x02014b50) throw new Error(BAD); const nl = b.readUInt16LE(i + 28), name = b.toString('utf8', i + 46, i + 46 + nl), way = b.readUInt16LE(i + 10), size = b.readUInt32LE(i + 20), at = b.readUInt32LE(i + 42), link = (b.readUInt32LE(i + 38) >>> 28) === 10;
    i += 46 + nl + b.readUInt16LE(i + 30) + b.readUInt16LE(i + 32); const out = path.resolve(to, name); if (link || !out.startsWith(path.resolve(to) + path.sep) || /[:\\]/.test(name)) throw new Error(BAD);
    if (name.endsWith('/')) { await mkdir(out, { recursive: true }); continue; }
    const s = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28), raw = b.subarray(s, s + size), data = way ? await inflate(raw, { maxOutputLength: 1e9 }) : raw; if ((total += data.length) > 3e9) throw new Error(BAD);
    await mkdir(path.dirname(out), { recursive: true }); await writeFile(out, data);
  }
}
export async function pack(dir) {
  const parts = [], index = []; let at = 0, count = 0;
  const walk = async (p) => { for (const e of await readdir(path.join(dir, p), { withFileTypes: true })) { const n = p ? `${p}/${e.name}` : e.name; if (e.isDirectory()) { put(`${n}/`, Buffer.alloc(0), 0o40755); await walk(n); } else { const d = await readFile(path.join(dir, n)); put(n, d, 0o100755, await deflate(d, { level: 5 })); } } };
  const put = (name, data, mode, body = data) => {
    const n = Buffer.from(name), h = Buffer.alloc(30), c = Buffer.alloc(46), crc = crc32(data), way = body === data ? 0 : 8;
    h.writeUInt32LE(0x04034b50); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x800, 6); h.writeUInt16LE(way, 8); h.writeUInt16LE(0x21, 12); h.writeUInt32LE(crc, 14); h.writeUInt32LE(body.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50); c.writeUInt16LE(0x314, 4); h.copy(c, 6, 4, 28); c.writeUInt32LE(mode * 65536, 38); c.writeUInt32LE(at, 42); parts.push(h, n, body); index.push(c, n); at += 30 + n.length + body.length; count++;
  };
  await walk(''); const d = Buffer.concat(index), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50); e.writeUInt16LE(count, 8); e.writeUInt16LE(count, 10); e.writeUInt32LE(d.length, 12); e.writeUInt32LE(at, 16); return Buffer.concat([...parts, d, e]);
}
