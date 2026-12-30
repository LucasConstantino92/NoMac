import { spawn, spawnSync } from 'node:child_process';
import { readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, dialog, Menu, nativeTheme, safeStorage, screen, shell as os } from 'electron';
import { find } from './core/assist.js';
import { LINUX } from './core/exec.js';
import { createIsim } from './core/isim.js';
import { ITUNES } from './core/itunes.js';
import { Session } from './core/session.js';
import { createStore } from './core/store.js';
import { dropBridge, setPath, showTerminal, writeBridge } from './core/terminal.js';
import { createServer } from './server.js';
import { BUTTON, hasButton } from './ui/iphone.js';
import { complete, pick } from './ui/themes.js';

let win = null, phone = null, origin, token, external = false, quitting = false;
const here = path.dirname(fileURLToPath(import.meta.url)), ICON = path.join(here, LINUX ? 'icon.png' : 'icon.ico');
if (LINUX) app.setPath('userData', path.join(app.getPath('appData'), 'nomac'));      // o comando nomac procura aqui
if (!app.requestSingleInstanceLock()) app.exit();
app.setAppUserModelId('br.nomac.app');
app.on('second-instance', (_, argv) => { if (argv.includes('--iphone')) return arrange({ external: true, focus: true }); if (!win) return openMain(); if (win.isMinimized()) win.restore(); win.focus(); });

const engine = createIsim();
const session = new Session(engine);
const shell = {
  pick: async (title) => (await dialog.showOpenDialog(win, { title, properties: ['openDirectory', 'createDirectory'] })).filePaths[0] ?? null,
  media: async () => (await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'JPG, PNG, HEIC, MP4, MOV', extensions: ['jpg', 'jpeg', 'png', 'webp', 'heic', 'gif', 'mp4', 'mov', 'm4v', 'webm', 'mkv', 'avi'] }] })).filePaths[0] ?? null,
  p8: async () => (await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'AuthKey (.p8)', extensions: ['p8'] }] })).filePaths[0] ?? null,
  // A chave da Apple, cifrada pelo Windows para esta conta deste computador. Nunca vai para o disco em aberto.
  vault: {
    file: () => path.join(app.getPath('userData'), 'conta-apple.bin'),
    async read() { const b = await readFile(this.file()).catch(() => null); if (!b) return null; try { return JSON.parse(safeStorage.decryptString(b)); } catch { throw new Error('O Windows não conseguiu abrir a chave guardada. Ligue a conta da Apple de novo.'); } },
    async write(v) { if (!v) return rm(this.file(), { force: true }); if (!safeStorage.isEncryptionAvailable() || (LINUX && safeStorage.getSelectedStorageBackend() === 'basic_text')) throw new Error('O Windows não está cifrando dados nesta conta, então o NoMac não guarda a chave.'); await writeFile(this.file(), safeStorage.encryptString(JSON.stringify(v))); },
  },
  ipa: async () => (await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'iPhone (.ipa)', extensions: ['ipa'] }] })).filePaths[0] ?? null,
  reveal: (dir) => os.openPath(dir),
  trash: (file) => os.trashItem(file).catch(() => { throw new Error('Não foi possível mandar para a Lixeira. Nada foi apagado.'); }),
  browse: (url) => os.openExternal(url),
  // Instalar, ou entrar pelo terminal: numa janela visível, com o programa oficial de cada um. O winget confere a assinatura do que baixa.
  login: async (who) => {
    const file = await find(who), [id, pkg] = { claude: ['Anthropic.ClaudeCode', '@anthropic-ai/claude-code'], codex: ['OpenAI.Codex', '@openai/codex'] }[who];
    if (LINUX) return showTerminal(file ? `'${file.replaceAll("'", `'\\''`)}' ${who === 'claude' ? 'auth login' : 'login'}` : who === 'claude' ? 'curl -fsSL https://claude.ai/install.sh | bash' : `npm install -g ${pkg}`, app.getPath('home'));
    const line = file ? `& '${file.replaceAll("'", "''")}' ${who === 'claude' ? 'auth login' : 'login'}` : `if (Get-Command winget -ErrorAction SilentlyContinue) { winget install --id ${id} -e --source winget } else { npm install -g ${pkg} }`;
    showTerminal(line, app.getPath('home'));
  },
  // O iTunes traz o que fala com o iPhone no cabo: baixado do site dela pelo winget, numa janela à vista. O Windows pede a permissão.
  support: () => {
    if (LINUX) return showTerminal('sudo apt-get install -y usbmuxd', app.getPath('home'));
    const line = `if (Get-Command winget -ErrorAction SilentlyContinue) { winget ${ITUNES.join(' ')} } else { Start-Process 'https://www.apple.com/itunes/download/win64' }`;
    showTerminal(line, app.getPath('home'));
  },
  photos: () => path.join(app.getPath('pictures'), 'NoMac'),
  // O programa oficial da Expo, num terminal à vista: é nele que a pessoa entra nas contas dela. Sem Git, ele envia a pasta como está.
  cloud: (dir, { git }) => {
    const words = { pt: 'Falta o Node.js. Instale em https://nodejs.org e tente de novo.', en: 'Node.js is missing. Install it from https://nodejs.org and try again.', es: 'Falta Node.js. Instálalo desde https://nodejs.org e inténtalo de nuevo.' };
    if (LINUX) return showTerminal(`if command -v npx >/dev/null; then ${git ? '' : 'EAS_NO_VCS=1 '}npx --yes eas-cli@latest build --platform ios --profile production --auto-submit; else echo '${words[session.lang] ?? words.en}'; fi`, dir);
    const line = `if (Get-Command npx -ErrorAction SilentlyContinue) { ${git ? '' : "$env:EAS_NO_VCS='1'; "}npx --yes eas-cli@latest build --platform ios --profile production --auto-submit } else { Write-Host '${words[session.lang] ?? words.en}' }`;
    showTerminal(line, dir);
  },
  home: LINUX ? path.join(app.getPath('userData'), 'dados') : path.join(process.env.LOCALAPPDATA ?? app.getPath('userData'), 'NoMac'),
  // Só a instalação do WSL precisa de administrador: o Windows mostra a pergunta dele. Devolve false se a pessoa recusar.
  elevate: (file, args) => new Promise((resolve) => {
    spawn('powershell.exe', ['-NoProfile', '-Command', `try { $p = Start-Process ${file} -ArgumentList '${args.join(' ')}' -Verb RunAs -Wait -PassThru -ErrorAction Stop; exit 0 } catch { exit 1 }`], { windowsHide: true, stdio: 'ignore' })
      .on('error', () => resolve(false)).on('close', (code) => resolve(code === 0));
  }),
  // Reinicia o Windows a pedido da pessoa e abre o NoMac de novo, para continuar de onde parou.
  restart: () => {
    if (app.isPackaged) spawnSync('reg.exe', ['add', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\RunOnce', '/v', 'NoMac', '/d', `"${process.execPath}"`, '/f'], { windowsHide: true });
    spawn('shutdown.exe', ['/r', '/t', '5'], { detached: true, stdio: 'ignore' }).unref();
  },
};

let store = null, stopIde = () => {};
const look = () => complete(pick(store.theme(), store.themes(), nativeTheme.shouldUseDarkColors));
const overlay = () => ({ color: look().lado, symbolColor: look().tinta, height: 47 });
const paint = () => { win?.setTitleBarOverlay(overlay()); win?.setBackgroundColor(look().fundo); };
Object.assign(shell, { paint, dark: () => nativeTheme.shouldUseDarkColors });
nativeTheme.on('updated', paint);

/* ---------- Janelas ---------- */
const secure = { sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false };
const guard = (w) => {
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(`${origin}/`)) e.preventDefault(); });
};
function openMain() {
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 980, minHeight: 620, show: false, icon: ICON,
    titleBarStyle: 'hidden', titleBarOverlay: overlay(), backgroundColor: look().fundo, webPreferences: secure,
  });
  win.once('ready-to-show', () => win?.show());
  win.on('closed', () => { win = null; if (external) arrange(); else app.quit(); });
  guard(win);
  win.loadURL(`${origin}/#${token}`);
  arrange();
}
// O iPhone fica fixo na janela do NoMac ou solto na área de trabalho. Sem a janela do NoMac (chamado pelo terminal), fica solto.
const EDGE = { w: 20, h: 60 };      // moldura e faixa dos botões; ver device.css
let ratio = 0.46;
const area = () => screen.getDisplayMatching(phone?.getBounds() ?? win?.getBounds() ?? screen.getPrimaryDisplay().bounds).workArea;
function fit() {
  const a = area(), long = Math.round(Math.min(Math.max(store.get('altura') ?? a.height * 0.82, 380), a.height - EDGE.h));
  if (hasButton(session.model)) {      // o comprimento vale para o corpo inteiro, com as bordas largas
    const thin = Math.min(ratio, 1 / ratio), body = (long + 16) * Math.min(1, (a.width - 4) / (long + 16)), short = body / (1 / thin + 2 * BUTTON.end) * (1 + 2 * BUTTON.side);
    return ratio < 1 ? { width: Math.round(short) + 4, height: Math.round(body) + 44 } : { width: Math.round(body) + 4, height: Math.round(short) + 44 };
  }
  let [w, h] = ratio < 1 ? [long * ratio, long] : [long, long / ratio];
  const k = Math.min(1, (a.width - EDGE.w) / w); w *= k; h *= k;
  return { width: Math.round(w) + EDGE.w, height: Math.round(h) + EDGE.h };
}
function openPhone() {
  const a = area(), size = fit();
  phone = new BrowserWindow({
    ...size, x: a.x + a.width - size.width - 40, y: a.y + Math.max(0, Math.round((a.height - size.height) / 2)), show: false, title: 'iPhone', icon: ICON,
    transparent: true, frame: false, hasShadow: false, resizable: false, maximizable: false, fullscreenable: false, thickFrame: false, backgroundColor: '#00000000', webPreferences: secure,
  });
  phone.setAlwaysOnTop(!!store.get('topo'));
  phone.once('ready-to-show', () => phone?.show());
  phone.on('close', (e) => { if (!quitting && session.state.device !== 'off' && !phone.leaving) { e.preventDefault(); session.stop().then(() => session.stopDevice()); } });
  phone.on('closed', () => { phone = null; });
  guard(phone);
  phone.loadURL(`${origin}/device.html#${token}`);
}
// Vários tamanhos de iPhone lado a lado (ui/sizes.html). Fechar a janela desliga os que estão ao lado do principal.
let sizes = null;
function openSizes() {
  if (sizes) { if (sizes.isMinimized()) sizes.restore(); sizes.focus(); return; }
  const a = area(), width = Math.min(1180, a.width - 40), height = Math.min(860, a.height - 40);
  sizes = new BrowserWindow({ width, height, minWidth: 520, minHeight: 420, show: false, title: 'NoMac', icon: ICON, backgroundColor: look().fundo, webPreferences: { ...secure, partition: 'tamanhos' } });      // partição própria: o Chromium só abre seis conexões por vez em cada uma
  sizes.once('ready-to-show', () => sizes?.show());
  sizes.on('closed', () => { sizes = null; try { session.tamanhos.pick([]); } catch { /* já desligado */ } });
  guard(sizes);
  sizes.loadURL(`${origin}/sizes.html#${token}`);
}
let leave;
function arrange(o = {}) {
  if (quitting || !origin) return;
  if (o.external) external = true;
  const solto = !!store.get('solto') || !win, on = session.state.device !== 'off';
  if (session.state.solto !== solto) session.set({ solto });
  if (solto && on && !phone) openPhone();
  else if (phone && (!solto || !on)) { phone.leaving = true; phone.close(); }
  if (sizes && !on) sizes.close();
  if (o.focus) { const w = solto ? phone : win; if (w?.isMinimized()) w.restore(); w?.show(); }
  // aberto só pelo terminal: desligou o iPhone, o NoMac termina
  clearTimeout(leave);
  if (!win && !on) leave = setTimeout(() => { if (!win && session.state.device === 'off' && !session.state.task) app.quit(); }, phone || external ? 4000 : 60000);
}
session.on('event', (e) => { if (e.type === 'state' && store) arrange(); });
Object.assign(shell, {
  arrange, sizes: openSizes,
  unsaved: () => win?.webContents.executeJavaScript('window.nomacUnsaved?.() ?? false').catch(() => false) ?? false,
  shape(b) {
    if (typeof b.top === 'boolean') { store.put('topo', b.top); phone?.setAlwaysOnTop(b.top); return; }
    if (b.ratio > 0.2 && b.ratio < 5) ratio = b.ratio;
    const now = store.get('altura') ?? area().height * 0.82;
    if (b.step !== undefined) store.put('altura', b.step === 0 ? null : Math.round(Math.max(380, Math.min(now * (b.step > 0 ? 1.1 : 1 / 1.1), area().height - EDGE.h))));
    if (Number.isFinite(b.height)) store.put('altura', Math.round(Math.max(380, ratio < 1 ? b.height - EDGE.h : (b.height - EDGE.h) * ratio)));
    if (!phone) return;
    const old = phone.getBounds(), size = fit();
    // girar mantém o centro; mudar o tamanho mantém o canto de cima
    const [x, y] = b.ratio ? [old.x + (old.width - size.width) / 2, old.y + (old.height - size.height) / 2] : [old.x, old.y];
    phone.setBounds({ x: Math.round(x), y: Math.round(Math.max(area().y, y)), ...size });
  },
  terminal: (on) => setPath(path.join(here, 'terminal'), on),
});

const bridgeFile = () => path.join(app.getPath('userData'), 'ponte.json');
app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  store = createStore(path.join(app.getPath('userData'), 'nomac.json'));
  const made = createServer({ session, engine, store, shell });
  token = made.token; stopIde = () => { made.ide.stop(); made.conta.cancel(); };
  made.server.listen(0, '127.0.0.1', () => {
    const { port } = made.server.address();
    origin = `http://127.0.0.1:${port}`;
    writeBridge(bridgeFile(), { port, token, pid: process.pid });
    if (!app.isPackaged) writeBridge(path.join(app.getPath('userData'), 'onde.json'), { launch: [process.execPath, here] });
    if (process.argv.includes('--iphone')) arrange(); else openMain();
    // instalado: os comandos do terminal já ficam prontos; dá para desligar na tela inicial
    if (app.isPackaged && !process.execPath.includes('-unpacked') && store.get('terminal') === null) shell.terminal(true).then(() => store.put('terminal', true), () => {});
    if (process.env.NOMAC_TESTE) import(`file://${process.env.NOMAC_TESTE}`).then((m) => m.default({ app, win, session, phone: () => phone }));
  });
});
app.on('window-all-closed', () => { if (external && !quitting) arrange(); else app.quit(); });
let done = false;
app.on('before-quit', (e) => {
  quitting = true;
  if (done) return;
  e.preventDefault(); done = true; dropBridge(bridgeFile()); stopIde();
  session.stop().then(() => session.stopDevice()).finally(() => app.quit());
});
