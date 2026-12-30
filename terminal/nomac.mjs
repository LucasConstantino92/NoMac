// Dois papéis: o comando "nomac run", que abre no iPhone o projeto da pasta atual, e os comandos da Apple que o Expo
// procura quando a pessoa aperta "i". Destes, só o que o Expo usa; o resto termina com erro, como se não existisse.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [tool, ...args] = process.argv.slice(2), here = path.dirname(fileURLToPath(import.meta.url));
const LINUX = process.platform === 'linux', DATA = path.join(LINUX ? process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config') : process.env.APPDATA ?? os.homedir(), 'nomac'), BRIDGE = path.join(DATA, 'ponte.json');
const say = (text) => process.stdout.write(`${text}\n`), wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const fail = (text, code = 1) => { process.stderr.write(`${text}\n`); process.exit(code); };
const json = (file) => { try { return JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); } catch { return null; } };

async function call(bridge, name, body) {
  const r = await fetch(`http://127.0.0.1:${bridge.port}/api/${name}`, { method: body ? 'POST' : 'GET', headers: { 'x-token': bridge.token }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(60000) });
  const data = await r.json();
  if (!r.ok) fail(`NoMac: ${data.error}`);
  return data;
}
const alive = async () => { const b = json(BRIDGE); if (!b?.port) return null; try { await fetch(`http://127.0.0.1:${b.port}/`, { signal: AbortSignal.timeout(1500) }); return b; } catch { return null; } };
function launch(...more) {
  const exe = path.resolve(here, '..', '..', '..', LINUX ? 'nomac' : 'NoMac.exe'), [file, ...rest] = existsSync(exe) ? [exe] : json(path.join(DATA, 'onde.json'))?.launch ?? [];
  if (!file || !existsSync(file)) fail('Não encontrei o NoMac neste computador.');
  spawn(file, [...rest, ...more], { detached: true, stdio: 'ignore', env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined } }).unref();
}
// Com o NoMac fechado, abre só o iPhone, sem a janela do editor.
async function nomac() {
  const now = await alive();
  if (now) return now;
  launch('--iphone');
  for (let i = 0; i < 100; i += 1) { await wait(200); const b = await alive(); if (b) return b; }
  return fail('O NoMac demorou para abrir.');
}
// O Expo roda na pasta do projeto, mas pode ter sido chamado de uma pasta de dentro.
function project() {
  for (let d = process.cwd(); ; d = path.dirname(d)) {
    const pkg = json(path.join(d, 'package.json'));
    if (pkg?.dependencies?.expo || pkg?.dependencies?.['react-native']) return d;
    if (d === path.dirname(d)) return process.cwd();
  }
}
// O app aberto pelo NoMac faz o papel do Expo Go. O Expo confere a versão dele: respondemos a que ele espera.
async function container(app) {
  const dir = path.join(DATA, 'apps', app.replace(/[^\w.-]/g, '_')), file = path.join(dir, 'Info.plist');
  let version = '1.0';
  if (app === 'host.exp.Exponent') {
    let sdk = null;
    for (let d = project(); !sdk; d = path.dirname(d)) { sdk = json(path.join(d, 'node_modules', 'expo', 'package.json'))?.version; if (d === path.dirname(d)) break; }
    sdk = `${String(sdk ?? '').split('.')[0]}.0.0`;
    const saved = json(path.join(dir, 'versao.json'));
    version = saved?.sdk === sdk && Date.now() - saved.at < 864e5 ? saved.version : null;
    if (!version) {
      const all = await fetch('https://api.expo.dev/v2/versions/latest', { signal: AbortSignal.timeout(8000) }).then((r) => r.json()).then((r) => r.data ?? r).catch(() => null);
      version = all?.sdkVersions?.[sdk]?.iosClientVersion ?? all?.iosVersion ?? saved?.version ?? '1.0';
      mkdirSync(dir, { recursive: true });
      if (all) writeFileSync(path.join(dir, 'versao.json'), JSON.stringify({ sdk, version, at: Date.now() }));
    }
  }
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0"><dict><key>CFBundleIdentifier</key><string>${app.replace(/[^\w.-]/g, '')}</string><key>CFBundleShortVersionString</key><string>${version}</string></dict></plist>\n`);
  return dir;
}
async function simctl([cmd, ...rest]) {
  if (!cmd || cmd === 'help') return say('usage: simctl <list|boot|openurl|launch|shutdown> (NoMac)');
  if (cmd === 'list') {
    const { phones } = await call(await nomac(), 'terminal/phones');
    const devices = phones.map((p) => ({ name: p.name, udid: p.udid, state: p.on ? 'Booted' : 'Shutdown', isAvailable: true, deviceTypeIdentifier: `com.apple.CoreSimulator.SimDeviceType.${p.name.replaceAll(' ', '-')}` }));
    return say(JSON.stringify({ devices: { 'com.apple.CoreSimulator.SimRuntime.iOS-26-0': devices } }, null, 2));
  }
  const [id, value] = rest;
  if (cmd === 'boot') {
    // o Expo grava aqui quais links o app pode abrir; sem a pasta, mostraria um aviso a cada vez
    if (/^[\w-]+$/.test(id ?? '')) mkdirSync(path.join(os.homedir(), 'Library', 'Developer', 'CoreSimulator', 'Devices', id, 'data', 'Library', 'Preferences'), { recursive: true });
    return void await call(await nomac(), 'terminal/boot', { udid: id });
  }
  if (cmd === 'shutdown') return void await call(await nomac(), 'terminal/off', {});
  if (cmd === 'get_app_container') return say(await container(value ?? ''));
  if (cmd === 'openurl') return void await call(await nomac(), 'terminal/open', { url: value, dir: project() });
  if (cmd === 'launch') return void await call(await nomac(), 'terminal/show', {});
  if (cmd === 'install' || cmd === 'uninstall' || cmd === 'terminate') return undefined;
  return fail(`NoMac: "simctl ${cmd}" ainda não existe aqui.`);
}

// Pasta do app: a mais próxima com package.json do React Native, pubspec.yaml ou projeto do Xcode (a pasta ios/ de dentro de um deles não conta).
function appFolder(start) {
  let xcode = null;
  for (let d = path.resolve(start); ; d = path.dirname(d)) {
    const pkg = json(path.join(d, 'package.json'));
    if (pkg?.dependencies?.expo || pkg?.dependencies?.['react-native']) return { dir: d, js: true };
    if (existsSync(path.join(d, 'pubspec.yaml'))) return { dir: d };
    let names = []; try { names = readdirSync(d); } catch { /* sem acesso */ }
    if (names.some((n) => /\.(xcodeproj|xcworkspace)$/.test(n))) xcode ??= d;
    if (d === path.dirname(d)) return xcode ? { dir: xcode } : null;
  }
}
// O Metro que já estiver aberto para este mesmo projeto é o que vale.
async function metro(dir, asked) {
  if (asked) return asked;
  const r = await fetch('http://localhost:8081/status', { signal: AbortSignal.timeout(1500) }).catch(() => null), root = r?.headers.get('x-react-native-project-root');
  try { return root && path.resolve(decodeURI(root)).toLowerCase() === dir.toLowerCase() ? 8081 : null; } catch { return null; }
}
const NOISE = /^isim shell: |^[\d-]+ [\d:.]+ SpringBoard\[|^objective_c ajustes|isim: launch screen/;
async function run(rest) {
  const at = rest.indexOf('--port'), port = at < 0 ? null : +rest.splice(at, 2)[1], app = appFolder(rest.find((a) => !a.startsWith('-')) ?? process.cwd());
  if (at >= 0 && !(port > 0 && port < 65536)) fail('Use --port com o número da porta, como --port 8081.');
  if (!app) fail('Não encontrei um app aqui. Entre na pasta do projeto (Expo, React Native, Flutter ou Xcode) e tente de novo.');
  const bridge = await nomac(), tty = process.stdin.isTTY && process.stdout.isTTY; let { next } = await call(bridge, 'terminal/log', {}), over = false;
  const go = async () => call(bridge, 'terminal/run', { dir: app.dir, port: app.js ? await metro(app.dir, port) ?? undefined : undefined });
  say(`NoMac: abrindo ${path.basename(app.dir)} no iPhone.`); await go();
  if (tty) {
    process.stdin.setRawMode(true); process.stdin.resume();
    process.stdin.on('data', (k) => {
      const c = k.toString();
      if (c === 'r' || c === 'R') call(bridge, 'terminal/log', {}).then((s) => (s.task ? say('NoMac: ainda está compilando.') : go())).catch(() => {});
      if (c === 'q' || c === '\x03') { over = true; call(bridge, 'terminal/off', {}).catch(() => {}).finally(() => process.exit(0)); }
    });
  }
  for (let began = false, told = false; !over;) {
    const s = await call(bridge, 'terminal/log', { from: next }).catch(() => fail('O NoMac foi fechado.', 0)); next = s.next; s.lines.filter((l) => !NOISE.test(l)).forEach(say);
    if (s.task) { began = true; told = false; }
    else if (began && !told) {
      told = true;
      if (s.error) { process.stderr.write(`NoMac: ${s.error}\n`); if (!tty) process.exit(1); }
      else { say(s.live ? 'NoMac: app aberto. Salve um arquivo e ele muda na hora.' : 'NoMac: app aberto.'); if (rest.includes('--no-follow')) return; }
      if (tty) say('r: executar de novo   q: fechar o iPhone');
    }
    if (began && !s.task && s.device === 'off' && !s.error) { say('NoMac: o iPhone foi desligado.'); process.exit(0); }
    await wait(400);
  }
}
const HELP = 'nomac run [pasta] [--port 8081]   abre no iPhone o app desta pasta (Expo, React Native, Flutter ou Xcode)\nnomac devices                     mostra os iPhones\nnomac stop                        fecha o iPhone\n\nNo package.json: "ios": "nomac run", e depois npm run ios.';
const devices = async () => { const { phones } = await call(await nomac(), 'terminal/phones'); phones.forEach((p) => say(`${p.on ? '*' : ' '} ${p.name}`)); };

if (tool === 'nomac') {
  // no Linux o programa e o comando têm o mesmo nome: sozinho, abre o programa
  if (LINUX && !args[0]) launch();
  else if (args[0] === 'run') await run(args.slice(1)); else if (args[0] === 'devices') await devices(); else if (args[0] === 'stop') { const b = await alive(); if (b) await call(b, 'terminal/off', {}); }
  else if (!args[0] || /^(-h|--help|help)$/.test(args[0])) say(HELP); else fail(`Comando desconhecido: ${args[0]}\n\n${HELP}`);
}
// Só responde quando a pessoa não tem o Flutter no Windows: esta pasta é a última do Path.
else if (tool === 'flutter') { if (args[0] === 'run') await run(args.slice(1).filter((a, i, all) => a !== '-d' && all[i - 1] !== '-d' && !a.startsWith('--debug'))); else if (args[0] === 'devices') await devices(); else fail('Sem o Flutter instalado no Windows, o NoMac responde a "flutter run" e "flutter devices". Para os outros comandos, instale o Flutter: https://docs.flutter.dev/get-started'); }
else if (tool === 'xcodebuild') { if (args[0] === '-version') say('Xcode 26.0\nBuild version NoMac'); else fail('O NoMac só responde a "xcodebuild -version". Para compilar, abra o projeto no NoMac.'); }
else if (tool === 'xcrun') { if (args[0] === '--version') say('xcrun version 70 (NoMac).'); else if (args[0] === 'simctl') await simctl(args.slice(1)); else fail(`xcrun: error: unable to find utility "${args[0] ?? ''}", not a developer tool`, 72); }
else if (tool === 'osascript') { const text = args.join(' '); if (/id of app "Simulator"/.test(text)) say('com.apple.iphonesimulator'); else fail('osascript: só existe no macOS.'); }
else if (tool === 'lsappinfo') { if (args.includes('bundleid=com.apple.iphonesimulator') && await alive()) say('ASN:0x0-0x1-"Simulator":'); }
else if (tool === 'open') { if (args.includes('Simulator')) await call(await nomac(), 'terminal/show', {}); else fail('open: só existe no macOS.'); }
else fail(`Comando desconhecido: ${tool}`);
