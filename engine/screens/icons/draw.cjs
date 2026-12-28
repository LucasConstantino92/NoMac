// Ícones e papel de parede do iPhone do NoMac: desenhos nossos. Gere os PNG com: npx electron engine/screens/icons/draw.cjs
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs'), path = require('node:path');
const g = (id, a, b, extra = 'x1="0" y1="0" x2="0" y2="1"') => `<linearGradient id="${id}" ${extra}><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
const base = (a, b, corpo, defs = '') => `<defs>${g('f', a, b)}${defs}</defs><rect width="180" height="180" fill="url(#f)"/>${corpo}`;
const claro = (corpo, defs = '') => base('#ffffff', '#f1f2f5', corpo, defs);      // fundo branco com leve sombra embaixo
const giro = (n, f, passo = 360 / n) => Array.from({ length: n }, (_, i) => f(i, i * passo)).join('');
const fone = '<path d="M43 40c5-6 14-7 19-1l12 17c4 6 3 12-2 17l-7 7c6 14 21 29 35 35l7-7c5-5 11-6 17-2l17 12c6 5 5 14-1 19l-7 7c-7 7-16 9-26 6-33-11-65-43-76-76-3-10-1-19 6-26z" fill="url(#br)"/>';
const br = g('br', '#ffffff', '#eafbec');
const ICONES = {
  phone: base('#69ea74', '#2fc74a', fone, br),
  contacts: base('#d8d6cc', '#c3c1b5', `<circle cx="76" cy="90" r="57" fill="#96948a"/><g clip-path="url(#k)"><circle cx="76" cy="74" r="23" fill="#fff"/><ellipse cx="76" cy="132" rx="38" ry="28" fill="#fff"/></g>
    <rect x="146" width="8" height="180" fill="#a9a79b" opacity=".55"/><rect x="154" width="30" height="62" fill="#2fa8f5"/><rect x="154" y="62" width="30" height="58" fill="#ff8a1f"/><rect x="154" y="120" width="30" height="64" fill="#3cc552"/>`, '<clipPath id="k"><circle cx="76" cy="90" r="57"/></clipPath>'),
  messages: base('#6bec74', '#2fc94a', '<path d="M90 33c38 0 67 23 67 53s-29 53-67 53c-9 0-18-1-26-4-8 7-20 11-32 10 7-6 11-13 11-21C31 114 23 101 23 86c0-30 29-53 67-53z" fill="url(#br)"/>', br),
  calendar: claro(''),
  clock: claro(giro(60, (i, r) => { // marcas acompanham o quadrado arredondado
    const q = Math.abs(((r + 45) % 90) - 45) * Math.PI / 180, d = Math.min(84 / Math.cos(q), 96), n = i % 5 ? 5 : 20;
    return i % 15 ? `<rect x="${i % 5 ? 89.4 : 88.4}" y="${90 - d}" width="${i % 5 ? 1.2 : 3.2}" height="${n}" rx=".6" fill="${i % 5 ? '#a4a6ab' : '#17181a'}" transform="rotate(${r} 90 90)"/>` : `<rect x="88.7" y="${90 - d}" width="2.6" height="7" rx="1" fill="#17181a" transform="rotate(${r} 90 90)"/>`;
  }) + [['12', 90, 44], ['3', 146, 98], ['6', 90, 153], ['9', 34, 98]].map(([n, x, y]) => `<text x="${x}" y="${y}" text-anchor="middle" font-family="Inter,'Segoe UI'" font-weight="500" font-size="23" fill="#17181a">${n}</text>`).join('')),
  notes: claro(`<rect width="180" height="41" fill="url(#t)"/>${giro(23, (i) => `<rect x="${3.5 + i * 7.8}" y="41" width="3.4" height="4.5" rx="1" fill="#c9cbd0"/>`)}${[89, 135].map((y) => `<rect x="27" y="${y}" width="126" height="3" rx="1.5" fill="#c3c5ca"/>`).join('')}`, g('t', '#ffdb3a', '#fbc70c')),
  reminders: claro([['#1f86f7', '#cfe4fd'], ['#f2453c', '#fbd6d3'], ['#e79a23', '#fae6c8']].map(([c, f], i) => `<circle cx="37" cy="${45 + i * 45}" r="14.5" fill="${f}"/><circle cx="37" cy="${45 + i * 45}" r="9.5" fill="${c}"/><rect x="67" y="${43.7 + i * 45}" width="93" height="2.8" rx="1.4" fill="#bfc1c6"/>`).join('')),
  calculator: base('#dcdddf', '#bcbdc1', '<rect x="45" y="19" width="90" height="142" rx="15" fill="#161618"/><rect x="54" y="28" width="72" height="37" rx="7" fill="url(#v)"/>' + [0, 1, 2].flatMap((l) => [0, 1, 2].map((c) => `<circle cx="${64 + c * 26}" cy="${86 + l * 26}" r="9.8" fill="${c === 2 ? '#ff9a2e' : '#f1f1f3'}"/>`)).join(''), g('v', '#77787c', '#505155')),
  photos: claro(`<g style="isolation:isolate">${['#ff9500', '#ffcc1a', '#a5d43c', '#4cc759', '#22a6ee', '#7f7be6', '#f06ab0', '#ff5a48'].map((c, i) => `<rect x="69.5" y="17" width="41" height="62" rx="20.5" fill="${c}" opacity=".9" style="mix-blend-mode:multiply" transform="rotate(${i * 45} 90 90)"/>`).join('')}</g><circle cx="90" cy="90" r="8" fill="#fff" opacity=".75"/>`),
  camera: base('#dadbde', '#b7b8bd', `<circle cx="90" cy="90" r="72" fill="#8f9196"/><circle cx="90" cy="90" r="70" fill="#101114"/><circle cx="90" cy="90" r="62" fill="url(#l1)"/><circle cx="90" cy="90" r="47" fill="url(#l2)" stroke="#05060a" stroke-width="3"/>
    <ellipse cx="90" cy="61" rx="30" ry="15" fill="url(#l3)"/><ellipse cx="90" cy="122" rx="25" ry="11" fill="url(#l4)"/><circle cx="90" cy="90" r="70" fill="none" stroke="#fff" stroke-opacity=".16" stroke-width="1.5"/>`,
    g('l1', '#2a2d38', '#0c0d13') + '<radialGradient id="l2"><stop offset="0" stop-color="#05070f"/><stop offset=".55" stop-color="#13204a"/><stop offset="1" stop-color="#1c2c5c"/></radialGradient><radialGradient id="l3"><stop offset="0" stop-color="#f3f8ff"/><stop offset=".5" stop-color="#8fb0ec" stop-opacity=".75"/><stop offset="1" stop-color="#3a5fb8" stop-opacity="0"/></radialGradient><radialGradient id="l4"><stop offset="0" stop-color="#dcebff"/><stop offset=".55" stop-color="#7aa0e6" stop-opacity=".6"/><stop offset="1" stop-color="#3a5fb8" stop-opacity="0"/></radialGradient>'),
  maps: base('#eceef1', '#dfe2e7', `<path d="M104 0h76v136C140 118 112 74 104 0z" fill="#4fcb66"/><g fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="4"><circle cx="164" cy="16" r="24"/><circle cx="164" cy="16" r="42"/></g><path d="M0 0h40v26L10 40 0 30z" fill="#5fd072"/>
    <path d="M0 62c26 14 32 60 30 118H0z" fill="#f3a7dc"/><path d="M96 180c6-16 18-26 30-26l34 26z" fill="#f6c52c"/><path d="M98 0c6 82 40 128 82 146v34h-22C120 156 78 100 74 0z" fill="#fff"/>
    <rect x="46" width="44" height="72" fill="#fff"/><rect x="51" width="34" height="72" fill="#1d7cf2"/><circle cx="76" cy="112" r="47" fill="#fff"/><circle cx="76" cy="112" r="41" fill="url(#z)"/><path d="M76 84l21 50c1 3-2 5-4 4l-17-10-17 10c-3 1-5-1-4-4z" fill="#fff"/>`, g('z', '#2f8dfb', '#136ce6')),
  settings: base('#97989d', '#74757a', `<g fill="#eeeff2">${giro(48, (_, r) => `<rect x="87.8" y="19" width="4.4" height="13" rx="1.4" transform="rotate(${r} 90 90)"/>`)}</g><g fill="none" stroke="#eeeff2"><circle cx="90" cy="90" r="57" stroke-width="7"/><circle cx="90" cy="90" r="43" stroke-width="5" stroke-dasharray="2.6 2.9" opacity=".7"/><circle cx="90" cy="90" r="12" stroke-width="6"/></g>
    <g fill="#eeeff2">${[30, 150, 270].map((r) => `<path d="M85 80 L82.5 37h15L95 80z" transform="rotate(${r} 90 90)"/>`).join('')}</g><circle cx="90" cy="90" r="5" fill="#808186"/>`),
  safari: claro(`<circle cx="90" cy="90" r="74" fill="url(#c)"/>${giro(72, (i, r) => `<rect x="89.3" y="21" width="1.4" height="${i % 2 ? 6 : 10}" rx=".7" fill="#fff" opacity=".9" transform="rotate(${r} 90 90)"/>`)}<g transform="rotate(38 90 90)"><path d="M90 26 L101 90 H79z" fill="#f0322f"/><path d="M90 26 V90 H79z" fill="#ff5a50"/><path d="M90 154 L101 90 H79z" fill="#dfe6ee"/><path d="M90 154 V90 H79z" fill="#fff"/></g><circle cx="90" cy="90" r="5" fill="#fff"/>`, g('c', '#22b4fd', '#0e74f0')),
  shortcuts: base('#4a1fa6', '#260b78', `<g transform="translate(90 114) scale(1 .82) rotate(45)"><rect x="-37" y="-37" width="74" height="74" rx="18" fill="url(#a2)" transform="translate(8 -8)"/></g><g transform="translate(86 66) scale(1 .82) rotate(45)"><rect x="-37" y="-37" width="74" height="74" rx="18" fill="url(#a1)" opacity=".93"/><rect x="-36" y="-36" width="72" height="72" rx="17" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="1.6"/></g>`,
    g('a1', '#ff8a92', '#e0569f', 'x1="0" y1="0" x2="1" y2="1"') + g('a2', '#d77be8', '#5a6cf2', 'x1="0" y1="0" x2="1" y2="1"')),
};
// Papel de parede: folhas de seda, da areia ao ameixa, cada uma com a borda clara e a sombra que faz na de trás.
const FOLHAS = [
  ['M-20 -20H422V300C360 210 300 120 210 60C120 10 40 20 -20 90z', '#e8c79c', '#94683f'],
  ['M150 -20C260 40 250 190 120 300C60 350 10 380 -20 430V-20z', '#fbeedd', '#c08544'],
  ['M422 90C390 260 250 330 120 370C50 392 0 430 -20 500V894H422z', '#fff7ec', '#6d574c'],
  ['M-20 470C60 340 190 420 290 432C350 438 390 410 422 350V894H-20z', '#d3b39a', '#5d475a'],
  ['M422 380C380 520 260 560 150 610C70 648 10 720 -20 800V894H422z', '#ead3c0', '#453b66'],
  ['M422 470C390 620 280 700 215 780C190 812 175 850 170 894H422z', '#fbeee2', '#6b6c9c'],
];
const fundo = `<svg style="position:absolute;left:-4px;top:-4px" width="410" height="890" viewBox="0 0 402 874" preserveAspectRatio="none"><defs>${FOLHAS.map(([, a, b], i) => g('w' + i, a, b, i % 2 ? 'x1=".1" y1="0" x2=".6" y2="1"' : 'x1=".9" y1="0" x2=".3" y2="1"')).join('')}
<filter id="s" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="-7" stdDeviation="16" flood-color="#120a10" flood-opacity=".6"/></filter><linearGradient id="v" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1c0f08" stop-opacity=".28"/><stop offset=".35" stop-color="#1c0f08" stop-opacity=".08"/><stop offset="1" stop-color="#14142e" stop-opacity=".38"/></linearGradient></defs>
<rect width="402" height="874" fill="#8a684a"/>${FOLHAS.map(([d], i) => `<g filter="url(#s)"><path d="${d}" fill="url(#w${i})" stroke="#fff3e2" stroke-opacity=".75" stroke-width="1.1"/></g>`).join('')}<rect width="402" height="874" fill="url(#v)"/></svg>`;
const SO = process.argv.slice(2).filter((a) => /^[a-z]+$/.test(a));      // nomes para desenhar só alguns
app.disableHardwareAcceleration();
app.on('window-all-closed', () => {});      // uma janela por desenho: só sai no fim
app.whenReady().then(async () => {
  const foto = async (html, w, h, k, nome) => {
    const win = new BrowserWindow({ show: false, width: w, height: h, useContentSize: true, frame: false, webPreferences: { offscreen: { deviceScaleFactor: k } } });
    await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(`<body style="margin:0;overflow:hidden;background:#000">${html}</body>`));
    await new Promise((r) => setTimeout(r, 250));
    const img = await win.webContents.capturePage();
    fs.writeFileSync(path.join(__dirname, nome), img.resize({ width: w * k, height: h * k, quality: 'best' }).toPNG()); win.destroy();
  };
  for (const [n, s] of Object.entries(ICONES)) if (!SO.length || SO.includes(n)) await foto(`<svg style="position:absolute" width="184" height="184" viewBox="0 0 180 180">${s}</svg>`, 180, 180, 2, n + '.png');
  if (!SO.length || SO.includes('wallpaper')) await foto(fundo, 402, 874, 2, 'wallpaper.png');
  app.quit();
});
