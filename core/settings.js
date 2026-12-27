// Ajustes do app em tela: nome, identificador, versão, ícone, permissões e bibliotecas. Escreve só o que mudou, no arquivo certo de cada tipo de projeto.
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { capture, start } from './exec.js';
import { MOTOR_DIR, wslArgs } from './isim.js';
import { ASKS, expoFacts, iconOf, native, plistValue, png } from './publish.js';
import { addPackage, packages, removePackage, setOption, update } from './xcode.js';

const EXAMPLE = { NSCameraUsageDescription: 'Usamos a câmera para você tirar fotos dos produtos.', NSPhotoLibraryUsageDescription: 'Usamos suas fotos para você escolher a imagem do perfil.', NSLocationWhenInUseUsageDescription: 'Usamos sua localização para mostrar as lojas perto de você.', NSMicrophoneUsageDescription: 'Usamos o microfone para gravar suas mensagens de voz.', NSFaceIDUsageDescription: 'Usamos o Face ID para você entrar sem digitar a senha.', NSContactsUsageDescription: 'Usamos seus contatos para você convidar amigos.', NSCalendarsFullAccessUsageDescription: 'Usamos o calendário para marcar seus horários.', NSBluetoothAlwaysUsageDescription: 'Usamos o Bluetooth para conectar ao aparelho.', NSUserTrackingUsageDescription: 'Usamos estes dados para mostrar anúncios do seu interesse.' };
const text = (f) => readFile(f, 'utf8').catch(() => null);
const folders = async (dir) => (await readdir(dir, { withFileTypes: true }).catch(() => [])).filter((d) => d.isDirectory()).map((d) => d.name);
const hasXcode = async (dir) => (await folders(dir)).some((n) => n.endsWith('.xcodeproj') && n !== 'Pods.xcodeproj');
async function where(project) {
  const { dir, kind } = project;
  if (kind === 'xcode') return { sub: '' };
  if (await hasXcode(path.join(dir, 'ios'))) return { sub: 'ios', app: kind === 'expo' };
  return kind === 'expo' ? { expo: true } : { missing: true };
}
async function catalogs(dir, depth = 0) {
  if (depth > 5) return []; const out = [];
  for (const n of await folders(dir)) { if (/^(node_modules|Pods|build|android|DerivedData|\..*)$/.test(n)) continue; if (n.endsWith('.xcassets')) out.push(n); else out.push(...(await catalogs(path.join(dir, n), depth + 1)).map((x) => `${n}/${x}`)); }
  return out;
}
export async function readSettings(project) {
  const { dir, kind } = project, w = await where(project), f = w.missing ? { usage: {} } : w.expo ? await expoFacts(dir, await readdir(dir)) : await native(dir, w.sub), out = { missing: !!w.missing, kind };
  Object.assign(out, { name: f.name ?? '', id: f.id ?? '', version: f.version ?? '', build: f.build ?? '', ipad: !!f.ipad });
  if (w.expo && f.dynamic && !f.file) out.locked = f.dynamic;
  if (kind === 'flutter') { const [, v, b] = /^version:\s*([\w.-]+)(?:\+(\w+))?/m.exec(await text(path.join(dir, 'pubspec.yaml')) ?? '') ?? []; out.version = v ?? ''; out.build = b ?? ''; }
  out.permissions = Object.entries(ASKS).map(([key, [label]]) => ({ key, label, text: typeof f.usage[key] === 'string' ? f.usage[key] : '', example: EXAMPLE[key] }));
  if (!w.missing) { const icon = await iconOf(dir, w.expo ? f : {}, w.expo ? [] : await catalogs(dir)), size = icon && await png(icon); if (size?.w) out.icon = { path: path.relative(dir, icon).replaceAll('\\', '/'), w: size.w, h: size.h, data: (await readFile(icon)).toString('base64') }; }
  out.libraries = await libraries(project); return out;
}
export async function libraries({ dir, kind }) {
  if (kind === 'xcode') { const list = []; await update(dir, (t) => { list.push(...packages(t).map((p) => ({ id: p.id, name: p.url.replace(/^https:\/\/github\.com\//, '').replace(/\.git$/, ''), version: p.version, about: p.products.join(', ') }))); return t; }); return list; }
  if (kind === 'flutter') return [...(/^dependencies:\s*\r?\n((?:[ \t#].*\r?\n|\s*\r?\n)*)/m.exec(`${await text(path.join(dir, 'pubspec.yaml')) ?? ''}\n`)?.[1] ?? '').matchAll(/^ {2}(\w+):[ \t]*(\S.*)?$/gm)].filter((m) => m[1] !== 'flutter').map((m) => ({ id: m[1], name: m[1], version: (m[2] ?? '').trim() }));
  const pkg = JSON.parse((await text(path.join(dir, 'package.json')) ?? '{}').replace(/^\uFEFF/, '')); return Object.entries(pkg.dependencies ?? {}).map(([name, version]) => ({ id: name, name, version, base: ['expo', 'react', 'react-native'].includes(name) }));
}

const xml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export function setPlist(raw, key, value) {
  const crlf = raw.includes('\r\n'), t = raw.replaceAll('\r\n', '\n'), have = new RegExp(`(\\n?[ \\t]*<key>${key}</key>\\s*)(<string>[\\s\\S]*?</string>|<string\\s*/>)`); let out;
  if (value === null) out = t.replace(have, ''); else if (have.test(t)) out = t.replace(have, (_, a) => `${a}<string>${xml(value)}</string>`); else out = t.replace(/\n?([ \t]*)<\/dict>\s*<\/plist>\s*$/, (s, i) => `\n${i}\t<key>${key}</key>\n${i}\t<string>${xml(value)}</string>\n${s.replace(/^\n/, '')}`);
  return crlf ? out.replaceAll('\n', '\r\n') : out;
}
const same = (raw, j) => { const out = JSON.stringify(j, null, raw.match(/^[ \t]+(?=")/m)?.[0] ?? 2) + (/\n$/.test(raw) ? '\n' : ''); return raw.includes('\r\n') ? out.replaceAll('\n', '\r\n') : out; };
const clean = (v) => String(v ?? '').replace(/[\r\n\t]+/g, ' ').trim();
function checked(patch) {
  const p = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined).map(([k, v]) => [k, typeof v === 'string' ? clean(v) : v]));
  if ('name' in p && !p.name) throw new Error('O app precisa de um nome.');
  if ('id' in p && !/^[A-Za-z][A-Za-z0-9-]*(\.[A-Za-z0-9-]+)+$/.test(p.id)) throw new Error('O identificador deve ser como br.com.suaempresa.app, só com letras, números, hífen e ponto.');
  if ('version' in p && !/^\d+(\.\d+){0,2}$/.test(p.version)) throw new Error('A versão deve ser como 1.0.0.');
  if ('build' in p && !/^\d+(\.\d+){0,2}$/.test(p.build)) throw new Error('O número da compilação deve ser só números, como 1.');
  return p;
}
export async function writeSettings(project, patch) {
  const { dir, kind } = project, p = checked(patch), w = await where(project), usage = Object.entries(p.permissions ?? {}).filter(([k]) => Object.hasOwn(ASKS, k)).map(([k, v]) => [k, clean(v) || null]), done = new Set();
  if (kind === 'flutter' && ('version' in p || 'build' in p)) {
    const f = path.join(dir, 'pubspec.yaml'), raw = await readFile(f, 'utf8'), [, v, b] = /^version:\s*([\w.-]+)(?:\+(\w+))?/m.exec(raw) ?? [], line = `version: ${p.version ?? v ?? '1.0.0'}+${p.build ?? b ?? 1}`;
    await writeFile(f, /^version:.*$/m.test(raw) ? raw.replace(/^version:[^\r\n]*/m, line) : raw.replace(/^name:[^\r\n]*/m, (s) => `${s}\n${line}`)); done.add('pubspec.yaml');
  }
  if (w.expo || w.app) {
    const f = path.join(dir, 'app.json'), raw = await text(f);
    if (raw === null && w.expo) throw new Error('Os ajustes deste app ficam em um arquivo que é um programa (app.config). Mude direto nele.');
    if (raw !== null) {
      const j = JSON.parse(raw.replace(/^\uFEFF/, '')), a = j.expo ?? j, ios = () => (a.ios ??= {});
      if ('name' in p) a.name = p.name; if ('version' in p) { if (a.ios?.version) a.ios.version = p.version; else a.version = p.version; } if ('id' in p) ios().bundleIdentifier = p.id; if ('build' in p) ios().buildNumber = p.build; if ('ipad' in p) ios().supportsTablet = !!p.ipad;
      for (const [k, v] of usage) {
        const opt = (a.plugins ?? []).find((x) => Array.isArray(x) && typeof x[1]?.[ASKS[k][3]] === 'string');
        if (opt) { if (v === null) delete opt[1][ASKS[k][3]]; else opt[1][ASKS[k][3]] = v; } else if (v === null) { if (a.ios?.infoPlist) { delete a.ios.infoPlist[k]; if (!Object.keys(a.ios.infoPlist).length) delete a.ios.infoPlist; } } else (ios().infoPlist ??= {})[k] = v;
      }
      const next = same(raw, j); if (next !== raw) { await writeFile(f, next); done.add('app.json'); }
    }
  }
  if (!w.expo && !w.missing) {
    const facts = await native(dir, w.sub), file = facts.file && path.join(dir, facts.file); let plist = file ? await text(file) : null; const before = plist;
    const names = { name: 'CFBundleDisplayName', version: 'CFBundleShortVersionString', build: 'CFBundleVersion' }, keep = (k) => kind === 'flutter' && (k === 'version' || k === 'build');
    await update(dir, (t, rel) => {
      if (w.sub && rel(`${w.sub}/x`) !== 'x') return t; let out = t;
      if ('id' in p) out = setOption(out, 'PRODUCT_BUNDLE_IDENTIFIER', p.id, { prefix: true });
      if ('ipad' in p) out = setOption(out, 'TARGETED_DEVICE_FAMILY', p.ipad ? '1,2' : '1');
      for (const k of ['name', 'version', 'build']) if (k in p && !keep(k)) {
        const now = plistValue(plist, names[k]), ref = typeof now === 'string' && /^\$[({](\w+)[)}]$/.exec(now)?.[1];
        if (typeof now === 'string' && (!ref || ref === 'PRODUCT_NAME' || ref === 'TARGET_NAME')) plist = setPlist(plist, names[k], p[k]);
        else if (ref) out = setOption(out, ref, p[k], { follow: true });
        else if (k === 'name') { if (/GENERATE_INFOPLIST_FILE = YES/.test(out)) out = setOption(out, 'INFOPLIST_KEY_CFBundleDisplayName', p.name); else if (plist) plist = setPlist(plist, names[k], p.name); }
        else out = setOption(out, k === 'version' ? 'MARKETING_VERSION' : 'CURRENT_PROJECT_VERSION', p[k], { follow: true });
      }
      for (const [k, v] of usage) { if (plist !== null && (plistValue(plist, k) !== undefined || !/GENERATE_INFOPLIST_FILE = YES/.test(out))) plist = setPlist(plist, k, v); else out = setOption(out, `INFOPLIST_KEY_${k}`, v); }
      if (out !== t) done.add('project.pbxproj'); return out;
    });
    if (plist !== before) { await writeFile(file, plist); done.add(facts.file); }
  }
  return [...done];
}

// PNG de 1024 por 1024 sem transparência, como a Apple pede. rgb: os pontos, três bytes cada.
export function encode(rgb, size = 1024) {
  if (rgb.length !== size * size * 3) throw new Error('A imagem do ícone chegou incompleta.');
  const rows = Buffer.alloc((size * 3 + 1) * size); for (let y = 0; y < size; y += 1) rgb.copy(rows, y * (size * 3 + 1) + 1, y * size * 3, (y + 1) * size * 3);
  const part = (type, data) => { const b = Buffer.concat([Buffer.from(type, 'latin1'), data]), len = Buffer.alloc(4), crc = Buffer.alloc(4); len.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(b)); return Buffer.concat([len, b, crc]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(size, 0); head.writeUInt32BE(size, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', head), part('IDAT', deflateSync(rows, { level: 9 })), part('IEND', Buffer.alloc(0))]);
}
// trash: manda o ícone antigo para a Lixeira, para dar para voltar atrás.
export async function writeIcon(project, rgb, trash) {
  const { dir } = project, image = encode(rgb), w = await where(project); if (w.missing) throw new Error('O projeto não tem a parte do iPhone');
  if (w.expo || w.app) {
    const f = path.join(dir, 'app.json'), raw = await text(f); if (raw === null && w.expo) throw new Error('Os ajustes deste app ficam em um arquivo que é um programa (app.config). Mude direto nele.');
    if (raw !== null) {
      const j = JSON.parse(raw.replace(/^\uFEFF/, '')), a = j.expo ?? j, own = typeof a.ios?.icon === 'string' ? a.ios.icon : null, now = own ?? a.icon; let rel = typeof now === 'string' && /\.png$/i.test(now) ? now : './assets/icon.png';
      const full = path.resolve(dir, rel); if (!full.startsWith(path.resolve(dir) + path.sep)) throw new Error('O ícone fica fora da pasta do projeto.');
      if (await readFile(full).catch(() => null)) await trash(full); await mkdir(path.dirname(full), { recursive: true }); await writeFile(full, image);
      if (now !== rel) { if (a.ios?.icon) a.ios.icon = rel; else a.icon = rel; await writeFile(f, same(raw, j)); }
    }
  }
  if (!w.expo) {
    const sets = (await catalogs(path.join(dir, w.sub))).filter((s) => !/Tests?\//.test(s)); let at = null;
    for (const s of sets) if ((await folders(path.join(dir, w.sub, s))).includes('AppIcon.appiconset')) { at = path.join(dir, w.sub, s, 'AppIcon.appiconset'); break; }
    if (!at) { if (!sets[0]) throw new Error('Não encontrei a pasta de imagens (Assets.xcassets) do projeto.'); at = path.join(dir, w.sub, sets[0], 'AppIcon.appiconset'); await mkdir(at); }
    for (const n of await readdir(at)) if (/\.(png|jpe?g)$/i.test(n)) await trash(path.join(at, n));
    await writeFile(path.join(at, 'AppIcon.png'), image);
    await writeFile(path.join(at, 'Contents.json'), `${JSON.stringify({ images: [{ filename: 'AppIcon.png', idiom: 'universal', platform: 'ios', size: '1024x1024' }], info: { author: 'xcode', version: 1 } }, null, 2)}\n`);
  }
}

/* ---------- Bibliotecas ---------- */
async function tool(args, run = start) {
  const r = await capture(run, 'wsl.exe', wslArgs(['bash', 'library.sh', ...args], MOTOR_DIR), { timeout: 240000 }), bad = r.out.match(/^NOMAC-FALHA (.*)$/m)?.[1], ok = r.out.match(/^NOMAC-OK (.*)$/m)?.[1];
  if (bad || !ok) throw new Error(bad || 'Não foi possível mexer nas bibliotecas.'); return JSON.parse(ok);
}
export async function library(project, { add, remove, products }, run) {
  const { dir, kind } = project;
  if (kind === 'xcode') {
    if (remove) { if (!/^\w{24}$/.test(remove)) throw new Error('Biblioteca desconhecida.'); await update(dir, (t) => removePackage(t, remove)); return {}; }
    const url = /^[\w.-]+\/[\w.-]+$/.test(add?.trim() ?? '') ? `https://github.com/${add.trim()}` : String(add ?? '').trim(); if (!/^https:\/\/[\w.-]+\/[\w./~-]+$/.test(url)) throw new Error('Escreva o endereço do pacote, como https://github.com/dono/pacote.');
    const found = await tool(['swift', url], run); if (!found.produtos.length) throw new Error('Esse pacote não oferece nada para usar em apps.');
    const chosen = products?.length ? found.produtos.filter((x) => products.includes(x)) : found.produtos; if (!products && found.produtos.length > 1) return { choose: found.produtos };
    let hit = false; await update(dir, (t) => { hit = true; return addPackage(t, { url, version: found.versao, products: chosen }); }); if (!hit) throw new Error('Não encontrei o app dentro do projeto do Xcode.'); return { version: found.versao, products: chosen };
  }
  const name = String(add ?? remove ?? '').trim(), flutter = kind === 'flutter';
  if (!(flutter ? /^[a-z_][a-z0-9_]*$/ : /^(@[a-z0-9~-][\w.~-]*\/)?[a-z0-9~-][\w.~-]*$/i).test(name)) throw new Error('Esse nome de biblioteca não é válido.');
  if (remove && ['expo', 'react', 'react-native', 'flutter'].includes(name)) throw new Error('O app não funciona sem essa biblioteca.');
  return tool([flutter ? 'pub' : 'npm', dir, add ? 'por' : 'tirar', name], run);
}
