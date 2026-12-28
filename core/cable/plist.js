// Listas de propriedades da Apple: lê em XML e em binário, escreve em XML. Dados viram Buffer e datas viram Date.
const un = (s) => s.replace(/&(lt|gt|quot|apos|amp|#\d+|#x[\da-f]+);/gi, (_, e) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' })[e] ?? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)));
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);

export const parse = (data) => { const b = Buffer.from(data); return b.subarray(0, 6).toString('latin1') === 'bplist' ? binary(b) : xml(b.toString('utf8')); };

function xml(text) {
  const tags = text.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<(\/?)([a-z]+)[^>]*?(\/?)>([^<]*)/g), bad = () => new Error('Lista de propriedades inválida.');
  const next = () => { const t = tags.next(); if (t.done) throw bad(); const [, close, name, empty, body] = t.value; return { close: !!close, name, empty: !!empty, body }; };
  const value = (t) => {
    if (t.close) throw bad();
    if (t.name === 'true' || t.name === 'false') { if (!t.empty) next(); return t.name === 'true'; }
    if (t.name === 'dict') {
      const o = {}; if (t.empty) return o;
      for (;;) { const k = next(); if (k.close) return o; if (k.name !== 'key') throw bad(); if (!k.empty) next(); Object.defineProperty(o, un(k.body), { value: value(next()), enumerable: true, writable: true, configurable: true }); }
    }
    if (t.name === 'array') { const a = []; if (t.empty) return a; for (;;) { const k = next(); if (k.close) return a; a.push(value(k)); } }
    if (!t.empty) next();
    const s = un(t.body);
    if (t.name === 'string') return s;
    if (t.name === 'integer' || t.name === 'real') return Number(s);
    if (t.name === 'data') return Buffer.from(s, 'base64');
    if (t.name === 'date') return new Date(s.trim());
    throw bad();
  };
  let t = next(); if (t.name === 'plist') t = next();
  return value(t);
}

function binary(b) {
  const end = b.length - 32, wide = b[end + 6], ref = b[end + 7], count = Number(b.readBigUInt64BE(end + 8)), top = Number(b.readBigUInt64BE(end + 16)), table = Number(b.readBigUInt64BE(end + 24));
  const num = (at, n) => { let v = 0; for (let i = 0; i < n; i++) v = v * 256 + b[at + i]; return v; };
  const read = (id, depth = 0) => {
    if (id >= count || depth > 60) throw new Error('Lista de propriedades inválida.');
    let at = num(table + id * wide, wide); const kind = b[at] >> 4, low = b[at] & 15; at++;
    if (kind === 0) return low === 9 ? true : low === 8 ? false : null;
    if (kind === 1) return low === 3 ? Number(b.readBigInt64BE(at)) : num(at, 1 << low);
    if (kind === 2) return low === 2 ? b.readFloatBE(at) : b.readDoubleBE(at);
    if (kind === 3) return new Date(978307200000 + b.readDoubleBE(at) * 1000);
    if (kind === 8) return num(at, low + 1);
    let n = low; if (n === 15) { const w = 1 << (b[at] & 15); n = num(at + 1, w); at += 1 + w; }
    if (kind === 4) return Buffer.from(b.subarray(at, at + n));
    if (kind === 5) return b.toString('latin1', at, at + n);
    if (kind === 6) return Buffer.from(b.subarray(at, at + n * 2)).swap16().toString('utf16le');
    const item = (i) => read(num(at + i * ref, ref), depth + 1);
    if (kind === 10) return Array.from({ length: n }, (_, i) => item(i));
    if (kind === 13) return Object.fromEntries(Array.from({ length: n }, (_, i) => [item(i), item(n + i)]));
    throw new Error('Lista de propriedades inválida.');
  };
  return read(top);
}

export function build(v) {
  const one = (x) => typeof x === 'string' ? `<string>${esc(x)}</string>` : typeof x === 'boolean' ? `<${x}/>` : typeof x === 'number' ? (Number.isInteger(x) ? `<integer>${x}</integer>` : `<real>${x}</real>`)
    : Buffer.isBuffer(x) ? `<data>${x.toString('base64')}</data>` : x instanceof Date ? `<date>${x.toISOString().replace(/\.\d+/, '')}</date>` : Array.isArray(x) ? `<array>${x.map(one).join('')}</array>`
      : `<dict>${Object.entries(x).filter(([, y]) => y !== undefined).map(([k, y]) => `<key>${esc(k)}</key>${one(y)}`).join('')}</dict>`;
  return Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">${one(v)}</plist>\n`);
}
