import { DEVICES } from './isim.js';

// Problemas de layout da tela que está aberta no iPhone. O motor entrega um elemento por linha:
// profundidade, tipo, x, y, largura, altura, identificador, nome, valor, dica e marcas, em pontos.
const TOP = { iphone17pro: 62, iphone17promax: 62, iphone17: 62, iphoneair: 68, iphone16pro: 62, iphone15: 59, iphonese: 20, ipadair11: 24 }, BOTTOM = { iphonese: 0, ipadair11: 20 };
const CONTROL = /^(button|link|switch|slider|stepper|textField|secureTextField|searchField|segmentedControl|datePicker|picker)$/, TEXT = /^(staticText|textView)$/;
const SCROLL = /^(scrollView|collectionView|table|webView|picker|pickerWheel)$/i, SYSTEM = /^(navigationBar|tabBar|toolbar|keyboard|alert|statusBar|webView)$/i;
const FINGER = 28, SLACK = 2;      // abaixo de 28 pontos já é difícil de acertar; o recomendado é 44

export function parse(text) {
  const all = [], path = [];
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const [d, type, x, y, w, h, id = '', label = '', value = ''] = line.split('\t'), depth = Number(d);
    if (h === undefined || !d || !Number.isInteger(depth)) continue;
    const e = { type, x: +x, y: +y, w: +w, h: +h, id, name: label || value || id, up: path[depth - 1] ?? null };
    if (![e.x, e.y, e.w, e.h].every(Number.isFinite)) continue;
    path.length = depth; path[depth] = e; all.push(e);
  }
  // No React Native tudo chega como "other": o que tem nome é texto, e o que junta os nomes de dentro é a área de toque (Pressable).
  const named = all.filter((e) => e.type === 'other' && e.name);
  for (const e of all) if (e.name) for (const u of above(e)) if (u.type === 'other' && u.name) u.type = 'button';
  for (const e of named) if (e.type === 'other') e.type = 'staticText';
  return all;
}
const above = (e) => { const r = []; for (let u = e.up; u; u = u.up) r.push(u); return r; };
const find = (e, re) => above(e).find((u) => re.test(u.type)) ?? null;
const name = (e) => { const s = e.name.replace(/\s+/g, ' ').trim(); return `"${s.length > 32 ? `${s.slice(0, 31)}…` : s}"`; };
const some = (list) => { const u = [...new Set(list)]; return u.slice(0, 4).join(', ') + (u.length > 4 ? ` +${u.length - 4}` : ''); };

// Painel que cobre a tela por cima de outro: os elementos se cruzam, mas a pessoa só vê o de cima.
function layered(a, b, area) {
  const ups = [a, ...above(a)], other = new Set([b, ...above(b)]), i = ups.findIndex((u) => other.has(u)), common = ups[i];
  if (i <= 0 || common === b) return true;      // um está dentro do outro
  const side = (e) => [e, ...above(e)].find((u) => u.up === common), big = (e) => e.w * e.h > area / 2;
  return big(side(a)) && big(side(b));
}

export function check(text, device) {
  const all = parse(text), root = all[0], items = [], phone = DEVICES.find(([id]) => id === device)?.[1] ?? device;
  const seen = root ? all.filter((e) => (CONTROL.test(e.type) || TEXT.test(e.type)) && e.w > 0 && e.h > 0 && e.name && !find(e, /^(keyboard|webView)$/i)) : [];
  if (!seen.length) return [{ level: 'voce', id: 'layout', title: ['Conferir o layout desta tela'], why: ['O NoMac não conseguiu ler os elementos dela. Confira no olho.'] }];
  const { w: W, h: H } = root, tall = H > W, top = TOP[device] ?? 0, bottom = H - (BOTTOM[device] ?? 34);
  const out = (e) => e.x >= W || e.x + e.w <= 0 || e.y >= H || e.y + e.h <= 0, cut = [], bar = [], small = [], over = [];
  for (const e of seen) {
    const scroll = find(e, SCROLL);
    if (scroll ? e.w > W + SLACK && !out(e) : !above(e).some((u) => u.w > 0 && u.h > 0 && out(u)) && (e.x < -SLACK || e.x + e.w > W + SLACK || e.y < -SLACK || e.y + e.h > H + SLACK)) { cut.push(e); continue; }      // menu guardado fora da tela não conta
    if (out(e)) continue;
    const mid = e.y + e.h / 2;
    if (tall && !scroll && !find(e, SYSTEM) && (mid < top || mid > bottom)) bar.push(e);
    if (CONTROL.test(e.type) && !find(e, SYSTEM) && !find(e, CONTROL) && Math.min(e.w, e.h) < FINGER) small.push(e);
  }
  const tight = all.filter((e) => e.type === 'overflow' && !out(e));
  const clean = seen.filter((e) => !out(e) && !find(e, CONTROL) && !find(e, SYSTEM));
  for (let i = 0; i < clean.length && over.length < 20; i++) for (let j = i + 1; j < clean.length; j++) {
    const a = clean[i], b = clean[j], w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    if (w <= 0 || h <= 0 || CONTROL.test(a.type) !== CONTROL.test(b.type) || a.name === b.name || w * h < 0.3 * Math.min(a.w * a.h, b.w * b.h)) continue;
    if (find(a, SCROLL) === find(b, SCROLL) && !layered(a, b, W * H)) over.push(`${name(a)} + ${name(b)}`);
  }
  const add = (id, title, why, list) => list.length && items.push({ level: 'rever', id, title: [title], why: [why, phone, some(list)], fix: true, link: 'completo' });
  add('layout-corte', 'Tem texto ou botão cortado, fora da tela', 'No {0}: {1}. A Apple testa em aparelhos de vários tamanhos.', cut.map(name));
  add('layout-estouro', 'Tem conteúdo que não coube no espaço dele', 'No {0}: {1}. O Flutter marca esse lugar com listras amarelas e pretas.', tight.map(name));
  add('layout-barra', 'Tem algo embaixo da câmera ou da barra do iPhone', 'No {0}: {1}. Deixe dentro da área segura da tela.', bar.map(name));
  add('layout-cima', 'Tem elementos um em cima do outro', 'No {0}: {1}.', over);
  add('layout-dedo', 'Tem botão pequeno demais para o dedo', 'No {0}: {1}. A Apple recomenda pelo menos 44 por 44 pontos.', small.map((e) => `${name(e)} (${Math.round(e.w)}×${Math.round(e.h)})`));
  if (!items.length) items.push({ level: 'ok', id: 'layout', title: ['Layout da tela aberta no {0}', phone], why: [''] });
  return items;
}
export const CLOSED = { level: 'voce', id: 'layout', title: ['Conferir o layout de cada tela'], why: ['Execute o app, abra a tela no iPhone e clique em Conferir de novo. Repita no iPhone SE, que é o menor.'] };
