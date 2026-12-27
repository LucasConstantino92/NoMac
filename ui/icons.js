// Ícones da lista de arquivos. O nome do arquivo só escolhe qual desenho usar.
// Material, Catppuccin e VSCode são conjuntos abertos (MIT, ver icons/LICENSE-*.txt); os outros foram desenhados para o NoMac.
export const ICONS = [['material', 'Material'], ['catppuccin', 'Catppuccin'], ['vscode', 'VSCode Icons'], ['cor', 'Colorido'], ['tema', 'Do tema'], ['linha', 'Contorno'], ['mac', 'Mac'], ['nada', 'Sem ícones']];

const FOLDER = 'M1.5 4.2a1.7 1.7 0 0 1 1.7-1.7h2.9c.5 0 .9.2 1.2.5l1 1.1h4.5a1.7 1.7 0 0 1 1.7 1.7v6a1.7 1.7 0 0 1-1.7 1.7H3.2a1.7 1.7 0 0 1-1.7-1.7z';
const FLAP = 'M3.7 6.8h11c.7 0 1.1.6.9 1.2l-1.3 4.4c-.2.7-.8 1.1-1.5 1.1H2.3c-.6 0-1-.5-.8-1.1l1.2-4.8c.1-.5.5-.8 1-.8z';
const FILE = 'M4.5 1.5h4.4L13 5.6v7.2a1.7 1.7 0 0 1-1.7 1.7H4.5a1.7 1.7 0 0 1-1.7-1.7V3.2a1.7 1.7 0 0 1 1.7-1.7z', FOLD = 'M8.8 1.7v2.4c0 1 .7 1.7 1.7 1.7h2.3';

// Símbolos em uma caixa de 8x8; na pasta entram na frente, no arquivo ocupam o quadrado.
const line = (d) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>`;
const GLYPH = {
  code: line('M2.6 2 .8 4l1.8 2M5.4 2l1.8 2-1.8 2'), image: `${line('M.8 6.6 3 3.8l1.5 1.7 1-1 1.7 2.1')}<circle cx="5.7" cy="2" r=".9" fill="currentColor"/>`,
  blocks: '<path d="M1 1h2.6v2.6H1zM4.6 1h2.6v2.6H4.6zM1 4.6h2.6v2.6H1zM4.6 4.6h2.6v2.6H4.6z" fill="currentColor"/>', phone: `${line('M2.4.8h3.2a.6.6 0 0 1 .6.6v5.2a.6.6 0 0 1-.6.6H2.4a.6.6 0 0 1-.6-.6V1.4a.6.6 0 0 1 .6-.6z')}`,
  check: line('M1.2 4.3 3.2 6.3 6.9 1.9'), gear: `${line('M4 .7v1M4 6.3v1M.7 4h1M6.3 4h1M1.7 1.7l.7.7M5.6 5.6l.7.7M6.3 1.7l-.7.7M2.4 5.6l-.7.7')}<circle cx="4" cy="4" r="1.5" fill="none" stroke="currentColor" stroke-width="1.3"/>`,
  tool: line('M1 6.9 4.4 3.5M4 1.4l2.6 2.6M5.4.9 7.1 2.6'), hook: line('M5.6 1v3.6a2.1 2.1 0 0 1-4.2 0V4'), text: line('M1 1.8h6M1 4h6M1 6.2h3.6'), braces: line('M3 .8c-1.3 0-1.2.8-1.2 1.6S1.6 4 .8 4c.8 0 1 .8 1 1.6S1.7 7.2 3 7.2M5 .8c1.3 0 1.2.8 1.2 1.6S6.4 4 7.2 4c-.8 0-1 .8-1 1.6S6.3 7.2 5 7.2'),
  lock: `${line('M2.4 3.6V2.5a1.6 1.6 0 0 1 3.2 0v1.1')}<rect x="1.3" y="3.5" width="5.4" height="3.7" rx=".8" fill="currentColor"/>`, sound: line('M1 3.2v1.6M3 1.8v4.4M5 2.7v2.6M7 1.2v5.6'), font: line('M1 7 4 1l3 6M2.2 4.9h3.6'), box: line('M1 2.5 4 1l3 1.5v3L4 7 1 5.5zM1 2.5 4 4l3-1.5M4 4v3'),
};
const folders = [
  [/^(assets|images?|img|icons?|public|fotos|prints|media)$|(icons|images)$|\.icon$|\.xcassets$/, '#d9489a', 'image'], [/^(src|app|lib|source|sources|core)$|^\(.*\)$/, '#3f8cf4', 'code'], [/^(components?|widgets?|ui|views?|screens|pages)$/, '#8f63e8', 'blocks'],
  [/^(ios|android|macos|windows|linux|web)$|\.(xcodeproj|xcworkspace)$/, '#5b84a8', 'phone'], [/^(__tests__|tests?|spec|e2e)$|tests$/, '#27a567', 'check'], [/^(hooks|providers|context|store|state)$/, '#0fa3b1', 'hook'],
  [/^(scripts?|bin|tools?|motor)$/, '#c98412', 'tool'], [/^(docs?|documentation)$/, '#4f9a94', 'text'], [/^(fonts?|fontes)$/, '#c0533b', 'font'], [/^(sounds?|audio)$/, '#cf5b2e', 'sound'], [/^(packages|dist|build|saida|node_modules|pods|vendor)$/, '#8a8f3a', 'box'], [/^\./, '#7b8590', 'gear'],
];
const files = [
  [/^(package-lock\.json|yarn\.lock|podfile\.lock|pubspec\.lock)$|\.(lock|entitlements|p8|cer|pem)$/, '#7b8590', 'lock'], [/^(package|app|eas|tsconfig)\.json$|config\.\w+$|\.(yaml|yml|toml|xcconfig|plist|env)$|^\.(git|env|eslint|prettier|npm)/, '#7b8590', 'gear'],
  [/\.swift$/, '#ee6a35', 'S'], [/\.dart$/, '#1597c4', 'D'], [/\.tsx$/, '#1f9dc9', 'code'], [/\.ts$/, '#3273c9', 'TS'], [/\.jsx$/, '#c98a0c', 'code'], [/\.[cm]?js$/, '#b8860b', 'JS'], [/\.(m|mm|h|c|cpp)$/, '#5a6fd0', 'C'], [/\.py$/, '#3b7ab5', 'PY'], [/\.rb$|^(podfile|gemfile)$/, '#c43d3d', 'RB'],
  [/\.json$/, '#b08a1a', 'braces'], [/\.(md|txt)$|^(license|readme)/, '#4f9a94', 'text'], [/\.(png|jpe?g|gif|webp|heic|svg|ico|pdf)$/, '#d9489a', 'image'], [/\.(css|scss)$/, '#8f63e8', '#'], [/\.(html|xml|storyboard|xib)$/, '#d8572a', 'code'], [/\.(ttf|otf|woff2?)$/, '#c0533b', 'font'], [/\.(mp3|m4a|wav|caf|mp4|mov)$/, '#cf5b2e', 'sound'], [/\.(sh|ps1|cmd|bat)$/, '#27a567', 'tool'],
];
const kind = (list, name) => list.find(([re]) => re.test(name.toLowerCase()))?.slice(1);
const glyph = (g, x, y, s, color) => (GLYPH[g] ? `<g transform="translate(${x} ${y}) scale(${s})" style="color:${color}">${GLYPH[g]}</g>`
  : `<text x="${x + 4 * s}" y="${y + 4 * s}" fill="${color}" font-size="${(g.length > 1 ? 6.4 : 8.4) * s}" font-weight="800" text-anchor="middle" dominant-baseline="central">${g}</text>`);
const folder = (open, back, front, extra = '') => (open ? `<path d="${FOLDER}" fill="${back}"/><path d="${FLAP}" fill="${front}"/>` : `<path d="${FOLDER}" fill="${back}"/><path d="M1.5 6.6h13v5.2a1.7 1.7 0 0 1-1.7 1.7H3.2a1.7 1.7 0 0 1-1.7-1.7z" fill="${front}"/>`) + extra;

function draw(style, name, dir, open) {
  const [color = '#6d8fb3', g] = kind(dir ? folders : files, name) ?? [dir ? '#6d8fb3' : '#7b8590', dir ? null : 'text'], fy = open ? 7.4 : 7;
  if (style === 'cor') return dir ? folder(open, `color-mix(in srgb,${color} 72%,#000)`, color, g ? glyph(g, 6.2, fy, 0.68, '#fff') : '') : `<rect x="1.5" y="1.5" width="13" height="13" rx="3.2" fill="${color}"/>${glyph(g, 3.2, 3.2, 1.2, '#fff')}`;
  if (style === 'tema') return dir ? folder(open, 'color-mix(in srgb,var(--acao) 62%,var(--lado))', 'var(--acao)') : `<path d="${FILE}" fill="color-mix(in srgb,var(--tinta) 22%,var(--lado))"/>${glyph(g, 4.9, 6.6, 0.75, 'var(--tinta)')}`;
  if (style === 'mac') return dir ? folder(open, '#2f8fdc', '#62b8f5', g ? glyph(g, 6.2, fy, 0.68, '#1c6fb5') : '') : `<path d="${FILE}" fill="#fdfdfd" stroke="#9aa1a9" stroke-width=".8"/><path d="${FOLD}" fill="#e3e7eb" stroke="#9aa1a9" stroke-width=".8"/>${glyph(g, 4.9, 6.6, 0.75, color)}`;
  const pen = (d) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/>`;
  return dir ? pen(FOLDER) + (open ? pen('M1.7 7.2h12.6') : '') : pen(FILE) + pen(FOLD);
}
const PACKS = ['material', 'catppuccin', 'vscode'], packs = {};
export const load = (style) => (PACKS.includes(style) ? packs[style] ??= fetch(`/icons/${style}.json`).then((r) => r.json()).then((p) => { packs[style] = p; }) : null);
// O Catppuccin vem nas cores do tema escuro dele; em fundo claro usa as do Latte, do mesmo projeto.
const LATTE = { cad3f5: '4c4f69', '8aadf4': '1e66f5', a6da95: '40a02b', ed8796: 'd20f39', eed49f: 'df8e1d', f5a97f: 'fe640b', c6a0f6: '8839ef', '7dc4e4': '209fb5', '8087a2': '8c8fa1', '91d7e3': '04a5e5', f5bde6: 'ea76cb', '8bd5ca': '179299', ee99a0: 'e64553', b7bdf8: '7287fd', f4dbd6: 'dc8a78', f0c6c6: 'dd7878' };
const find = (table, name) => {
  if (table.files[name]) return table.files[name];
  for (let i = name.indexOf('.'); i >= 0; i = name.indexOf('.', i + 1)) if (table.exts[name.slice(i + 1)]) return table.exts[name.slice(i + 1)];
  return null;
};
function packed(style, name, dir, open, light) {
  const p = packs[style], low = name.toLowerCase(), key = low.match(/^.+(\.(?:xcassets|xcodeproj|xcworkspace|icon))$/)?.[1] ?? low, own = Object.prototype.hasOwnProperty;
  if (!p?.svg) return null;
  let id;
  if (dir) { const base = (light && p.light && own.call(p.light.dirs, key) && p.light.dirs[key]) || (own.call(p.dirs, key) && p.dirs[key]) || p.dir; id = open && p.svg[base + p.open] ? base + p.open : base; }
  else id = (light && p.light && find(p.light, low)) || find(p, low) || p.file;
  const cache = p.cache ??= {}, k = `${id}${light ? '+' : ''}`;
  return cache[k] ??= `data:image/svg+xml,${encodeURIComponent(light && style === 'catppuccin' ? p.svg[id].replace(/#([0-9a-f]{6})/g, (m, c) => (LATTE[c] ? `#${LATTE[c]}` : m)) : p.svg[id] ?? p.svg[p.file])}`;
}
export function icon(style, name, { dir = false, open = false, light = false } = {}) {
  if (style === 'nada') return null;
  if (PACKS.includes(style)) { const img = new Image(16, 16); img.className = 'icone'; img.alt = ''; img.draggable = false; img.src = packed(style, name, dir, open, light) ?? 'data:,'; return img; }
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 16 16'); svg.setAttribute('class', 'icone'); svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = draw(style, name, dir, open);
  return svg;
}
