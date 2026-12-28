// O pouco de DER que a assinatura da Apple pede. Cada função devolve um Buffer pronto.
export const tag = (t, ...parts) => {
  const body = Buffer.concat(parts.map((p) => (Buffer.isBuffer(p) ? p : Buffer.from(p)))), n = body.length, size = []; for (let v = n; v; v = Math.floor(v / 256)) size.unshift(v & 255);
  return Buffer.concat([Buffer.from([t, ...(n < 128 ? [n] : [128 | size.length, ...size])]), body]);
};
export const seq = (...p) => tag(0x30, ...p), utf8 = (s) => tag(0x0c, s), octets = (b) => tag(0x04, b), nul = Buffer.from([5, 0]), bits = (b) => tag(0x03, [0], b), bool = (v) => tag(0x01, [v ? 255 : 0]);
export const set = (...p) => tag(0x31, ...[...p].sort(Buffer.compare));      // DER pede o conjunto em ordem
export const int = (v) => { if (Buffer.isBuffer(v)) return tag(0x02, v[0] & 128 ? [0] : [], v); let h = BigInt(v).toString(16); if (h.length % 2) h = `0${h}`; return int(Buffer.from(h, 'hex')); };
export const oid = (s) => { const [a, b, ...r] = s.split('.').map(Number), out = [a * 40 + b]; for (const n of r) { const p = [n & 127]; for (let v = Math.floor(n / 128); v; v = Math.floor(v / 128)) p.unshift((v & 127) | 128); out.push(...p); } return tag(0x06, out); };
export const time = (d) => tag(0x17, `${d.toISOString().replace(/[-:T]/g, '').slice(2, 14)}Z`);
// Lê um elemento e diz onde ele termina.
export function read(b, at = 0) {
  let n = b[at + 1], i = at + 2; if (n & 128) { const c = n & 127; n = 0; for (let k = 0; k < c; k++) n = n * 256 + b[i++]; } if (n === undefined || i + n > b.length) throw new Error('Certificado inválido.');
  return { tag: b[at], body: b.subarray(i, i + n), all: b.subarray(at, i + n), end: i + n };
}
export const kids = (b) => { const out = []; for (let at = 0; at < b.length;) { const e = read(b, at); out.push(e); at = e.end; } return out; };
