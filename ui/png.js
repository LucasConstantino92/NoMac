// PNG sem canal de transparência: a App Store recusa imagem que tem um, e o canvas sempre grava com.
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
const crc = (b) => { let c = -1; for (const x of b) c = TABLE[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
function part(type, data) { const b = new Uint8Array(12 + data.length), v = new DataView(b.buffer); v.setUint32(0, data.length); for (let i = 0; i < 4; i++) b[4 + i] = type.charCodeAt(i); b.set(data, 8); v.setUint32(8 + data.length, crc(b.subarray(4, 8 + data.length))); return b; }
export async function encode({ data, width, height }) {
  const row = width * 3 + 1, raw = new Uint8Array(row * height);
  for (let y = 0, i = 0; y < height; y++) { const at = y * row; raw[at] = 2; for (let x = 1; x < row; i += 4) for (let k = 0; k < 3; k++) raw[at + x++] = data[i + k] - (y ? data[i + k - width * 4] : 0); }      // cada linha guarda a diferença para a de cima
  const packed = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer()), head = new Uint8Array(13), v = new DataView(head.buffer); v.setUint32(0, width); v.setUint32(4, height); head.set([8, 2], 8);
  return new Blob([Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), part('IHDR', head), part('IDAT', packed), part('IEND', new Uint8Array())], { type: 'image/png' });
}
export const toBlob = (c) => encode(c.getContext('2d').getImageData(0, 0, c.width, c.height));
export const toBase64 = async (c) => { const b = await toBlob(c); return new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.readAsDataURL(b); }); };
