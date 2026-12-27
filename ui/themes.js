// Temas do NoMac. Usado pela janela, pelo servidor e pelo programa. Cada tema diz só o essencial; complete() deduz o resto e garante a leitura.
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hex = (c) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
export const mix = (a, b, k) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * k)); };
const light = (h) => { const [r, g, b] = rgb(h).map((v) => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
// Aproxima a cor do branco ou do preto até dar para ler sobre todos os fundos.
function legible(color, grounds, min = 4.5) {
  const worst = (c) => Math.min(...grounds.map((g) => contrast(c, g))), end = worst('#ffffff') > worst('#000000') ? '#ffffff' : '#000000';
  for (let k = 0; k < 1; k += 0.04) { const c = mix(color, end, k); if (worst(c) >= min) return c; }
  return end;
}

export const STYLES = ['liso', 'brilho', 'aurora', 'pontos', 'grade'];
const T = (id, name, fundo, lado, tinta, acao, estilo, palco, codigo) => ({ id, name, fundo, lado, tinta, acao, estilo, palco, codigo });
// codigo: palavra reservada, texto, comentário, número, tipo
export const THEMES = [
  T('dark', 'Dark', '#1e1e20', '#28282b', '#f2f2f4', '#4a9eff', 'brilho', ['#4a4b52', '#1b1b1e'], ['#ff7ab2', '#ff8170', '#8a99a6', '#d9c97c', '#6bdfff']),
  T('dracula', 'Dracula', '#282a36', '#21222c', '#f8f8f2', '#bd93f9', 'aurora', ['#6d4fa8', '#21222c', '#a13d78'], ['#ff79c6', '#f1fa8c', '#6272a4', '#bd93f9', '#8be9fd']),
  T('preto', 'Preto total', '#000000', '#0b0b0c', '#ededed', '#ffffff', 'pontos', ['#2c2c2f', '#000000'], ['#ff7ab2', '#a5e075', '#8c8c93', '#ffcb6b', '#7cc7ff']),
  T('meia-noite', 'Meia-noite', '#0f1729', '#0b1120', '#e2e8f5', '#7aa2ff', 'aurora', ['#2f55b8', '#0b1120', '#17727f'], ['#c099ff', '#9ece6a', '#7683a8', '#ff9e64', '#7dcfff']),
  T('ameixa', 'Ameixa', '#211625', '#1a111e', '#f5e9f5', '#f58ac0', 'aurora', ['#93336f', '#241030', '#4a3aa0'], ['#ff8ccf', '#ffd28f', '#9c86a3', '#c7a6ff', '#86dfe0']),
  T('brasa', 'Brasa', '#211a17', '#1a1412', '#f7ece4', '#ff9d5c', 'aurora', ['#bd522b', '#2c1511', '#8f2f45'], ['#ff8f70', '#e8c267', '#a08c80', '#f5a97f', '#9fd0a5']),
  T('bancada', 'Bancada', '#1b1e20', '#23272a', '#e8ebe9', '#6cc7a9', 'grade', ['#2a6455', '#123f35', '#1d5145'], ['#f08bc6', '#f2a07f', '#8a9691', '#9dbdf7', '#7fd6b8']),
  T('claro', 'Claro', '#ffffff', '#f5f5f7', '#1d1d1f', '#0066d6', 'brilho', ['#f4f6fa', '#cdd6e4'], ['#ad3da4', '#c92a17', '#5d6c79', '#272ad8', '#2f737a']),
  T('ceu', 'Céu', '#ffffff', '#eef5fc', '#16273b', '#0b6bcb', 'aurora', ['#8fc3f7', '#dbeafc', '#d6c4fa'], ['#7a35c9', '#1c7a3e', '#5b6f85', '#b4500b', '#0a6b9a']),
  T('rosa', 'Rosa', '#fffbfc', '#fdeff3', '#3a1826', '#c22a63', 'aurora', ['#ffa9c2', '#ffe3e6', '#ffcfa3'], ['#b3207a', '#a8481b', '#80656f', '#6a3fc4', '#1f7270']),
];

export function complete(t) {
  const dark = light(t.fundo) < 0.2, grounds = [t.fundo, t.lado], [a, b, c = a] = t.palco;
  const tinta = legible(t.tinta, grounds, 7), line = mix(t.lado, tinta, dark ? 0.13 : 0.14);
  const sel = mix(t.fundo, t.acao, dark ? 0.24 : 0.16), toque = mix(t.lado, tinta, dark ? 0.09 : 0.07);
  const acao = legible(t.acao, grounds, 3), code = t.codigo.map((x, i) => legible(x, [t.fundo], i === 2 ? 3 : 4.5));
  const tone = (d, l) => legible(dark ? d : l, grounds);
  const stage = { liso: [a], brilho: [a, b], aurora: [mix(a, b, 0.4), b, mix(c, b, 0.4)], pontos: [b], grade: [b] }[t.estilo];
  return { ...t, dark, tinta: legible(tinta, [sel, toque]), acao, code,
    fraca: legible(mix(tinta, t.fundo, 0.38), [...grounds, toque]), linha: line, toque, sel,
    acaoTinta: contrast('#ffffff', acao) >= 4.5 ? '#ffffff' : legible(mix(acao, '#000000', 0.85), [acao]),
    erro: tone('#ff8a80', '#b3261e'), alerta: tone('#f0b95c', '#8a5a00'), bom: tone('#6fd6a8', '#17694f'), palcoTinta: legible(tinta, stage) };
}
const stage = ({ estilo, palco: [a, b, c = a] }) => ({
  liso: [a], brilho: [`radial-gradient(circle at 50% 38%,${a},${b} 78%)`],
  aurora: [`radial-gradient(110% 75% at 12% 8%,${a},transparent 70%),radial-gradient(110% 75% at 92% 95%,${c},transparent 70%),${b}`],
  pontos: [`radial-gradient(circle at 50% 50%,${a} 1.2px,transparent 1.7px) 0 0/18px 18px ${b}`],
  grade: [`linear-gradient(${a} 1px,transparent 1px) -1px -1px/100px 100px,linear-gradient(90deg,${a} 1px,transparent 1px) -1px -1px/100px 100px,linear-gradient(${c} 1px,transparent 1px) -1px -1px/20px 20px,linear-gradient(90deg,${c} 1px,transparent 1px) -1px -1px/20px 20px,${b}`],
}[estilo][0]);
export function css(theme) {
  const t = complete(theme);
  return `color-scheme:${t.dark ? 'dark' : 'light'};${Object.entries({ fundo: t.fundo, lado: t.lado, tinta: t.tinta, fraca: t.fraca, linha: t.linha, toque: t.toque, acao: t.acao, 'acao-tinta': t.acaoTinta, sel: t.sel, erro: t.erro, alerta: t.alerta, bom: t.bom, palco: stage(t), 'palco-tinta': t.palcoTinta, c1: t.code[0], c2: t.code[1], c3: t.code[2] }).map(([k, v]) => `--${k}:${v}`).join(';')}`;
}
// 'auto' acompanha o Windows; um tema apagado também volta para ele.
export const pick = (id, mine, dark) => [...THEMES, ...mine].find((t) => t.id === id) ?? THEMES.find((t) => t.id === (dark ? 'dark' : 'claro'));

// Confere um tema que veio de fora (da IA): só cores e nomes previstos passam.
export function check(x) {
  const color = (v) => { const c = String(v ?? '').trim().toLowerCase(); if (!/^#[0-9a-f]{6}$/.test(c)) throw new Error('A IA não devolveu um tema válido. Tente de novo.'); return c; };
  const list = (v, min, max) => { if (!Array.isArray(v) || v.length < min) throw new Error('A IA não devolveu um tema válido. Tente de novo.'); return v.slice(0, max).map(color); };
  const name = String(x?.name ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 24) || 'Meu tema';
  return { name, fundo: color(x?.fundo), lado: color(x?.lado), tinta: color(x?.tinta), acao: color(x?.acao), estilo: STYLES.includes(x?.estilo) ? x.estilo : 'aurora', palco: list(x?.palco, 2, 3), codigo: list(x?.codigo, 5, 5) };
}
