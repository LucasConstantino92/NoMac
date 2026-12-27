// A tela do iPhone chega em faixas: cada quadro traz só as que mudaram (engine/touch.c).
// Quadro: [largura: 2][altura: 2][faixas: 2] e, por faixa, [y: 2][tamanho: 4][PNG].
export class Tela {
  size = ''; turn = 0; parts = new Map();
  clear() { this.size = ''; this.turn++; this.parts.clear(); }
  // Guarda o quadro e devolve as linhas (y) das faixas que mudaram.
  add(b) {
    if (b.length < 6) return [];
    const size = b.toString('hex', 0, 4), ys = [];
    if (size !== this.size) { this.size = size; this.parts.clear(); }
    for (let i = 0, o = 6, n = b.readUInt16BE(4); i < n && o + 6 <= b.length; i++) {
      const y = b.readUInt16BE(o), end = o + 6 + b.readUInt32BE(o + 2);
      this.parts.set(y, b.subarray(o, end)); ys.push(y); o = end;      // já com y e tamanho na frente
    }
    return ys;
  }
  // Um quadro com as faixas pedidas, com o tamanho total na frente, pronto para a janela.
  pack(ys = this.parts.keys()) {
    const parts = [...ys].map((y) => this.parts.get(y)).filter(Boolean), head = Buffer.alloc(10);
    head.writeUInt32BE(6 + parts.reduce((n, p) => n + p.length, 0)); head.write(this.size, 4, 'hex'); head.writeUInt16BE(parts.length, 8);
    return Buffer.concat([head, ...parts]);
  }
}

// Manda a tela para uma janela. Se ela atrasar, junta o que mudou e manda de uma vez, com o mais novo de cada faixa.
export function feed(tela, res) {
  const late = new Set(); let size = '', turn = -1;
  const flush = () => { if (res.writableNeedDrain || !late.size) return; const ys = [...late]; late.clear(); res.write(tela.pack(ys)); };
  const push = (ys) => {
    if (tela.size !== size || tela.turn !== turn) { size = tela.size; turn = tela.turn; late.clear(); ys = tela.parts.keys(); }      // janela nova ou iPhone girado: tudo
    for (const y of ys) late.add(y);
    flush();
  };
  res.on('drain', flush);
  if (tela.size) push([]);
  return push;
}
