// Lê o mapa que liga o pacote gerado pelo Metro às linhas do arquivo original. Linhas e colunas começam em zero.
const B64 = new Int8Array(128).fill(-1);
[...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'].forEach((c, i) => { B64[c.charCodeAt(0)] = i; });

// mine(fonte) diz o arquivo do projeto, ou null para bibliotecas; delas só se guarda que são de fora.
// O mapa pode vir inteiro ou em partes (uma por arquivo, cada uma com a linha em que começa).
export function readMap(json, mine) {
  const sources = [], own = [], lines = [], places = new Map();            // lines[linha gerada] = [coluna, fonte, linha, coluna, …]
  for (const p of json.sections ?? [{ offset: { line: 0, column: 0 }, map: json }]) {
    const base = sources.length;
    for (const x of p.map.sources ?? []) { sources.push(x); own.push(mine(x)); }
    decode(p.map.mappings ?? '', p.offset, base, own, lines, places);
  }
  return {
    files: [...places.keys()],
    original(l, c) {
      const r = lines[l]; if (!r?.length) return null;
      let a = 0, b = r.length / 4 - 1;
      while (a < b) { const m = (a + b + 1) >> 1; if (r[m * 4] <= c) a = m; else b = m - 1; }
      const s = r[a * 4 + 1];
      return { file: own[s] ?? null, source: sources[s], line: r[a * 4 + 2], column: r[a * 4 + 3] };
    },
    // Uma linha sem código (vazia, comentário) para na próxima que tem, como no Xcode.
    generated(file, l, reach = 8) {
      const at = places.get(file); if (!at) return null;
      for (let i = l; i <= l + reach; i += 1) {
        const all = at.get(i); if (!all) continue;
        const [g, c] = all.reduce((x, y) => (y[2] < x[2] || (y[2] === x[2] && (y[0] < x[0] || (y[0] === x[0] && y[1] < x[1]))) ? y : x));
        return { line: g, column: c, at: i };
      }
      return null;
    },
  };
}
function decode(text, offset, base, own, lines, places) {
  let n = offset.line; const move = offset.column;
  let row = lines[n] ?? [], col = move, src = base, line = 0, orig = 0, f = 0, value = 0, shift = 0;
  const field = [0, 0, 0, 0, 0];
  const end = () => {
    if (f > 0) col += field[0];
    if (f > 3) {
      src += field[1]; line += field[2]; orig += field[3];
      row.push(col, src, line, orig);
      const file = own[src];
      if (file) { let at = places.get(file); if (!at) places.set(file, at = new Map()); const g = n, old = at.get(line); if (!old) at.set(line, [[g, col, orig]]); else old.push([g, col, orig]); }
    }
    f = 0;
  };
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    if (c === 44) end();
    else if (c === 59) { end(); lines[n] = row; n += 1; row = lines[n] ?? []; col = 0; }
    else {
      const d = B64[c]; value += (d & 31) << shift;
      if (d & 32) shift += 5; else { field[f] = value & 1 ? -(value >>> 1) : value >>> 1; f += 1; value = 0; shift = 0; }
    }
  }
  end(); lines[n] = row;
}
