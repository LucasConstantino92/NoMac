// library.mjs PASTA por|tirar NOME PROVISORIA : usado por library.sh (npm, yarn e pnpm).
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
const [dir, what, name, tmp] = process.argv.slice(2), here = (f) => path.join(dir, f), there = (f) => path.join(tmp, f);
const fail = (t) => { console.log(`NOMAC-FALHA ${t}`); process.exit(1); };
const load = (f) => { const raw = readFileSync(f, 'utf8').replace(/^\uFEFF/, ''); return { data: JSON.parse(raw), save: (to, data) => { const out = JSON.stringify(data, null, raw.match(/^[ \t]+(?=")/m)?.[0] ?? 2) + (raw.endsWith('\n') ? '\n' : ''); writeFileSync(to, raw.includes('\r\n') ? out.replaceAll('\n', '\r\n') : out); } }; };
const get = async (u) => { const r = await fetch(u, { signal: AbortSignal.timeout(15000) }).catch(() => fail('Sem conexão com a internet.')); return r.ok ? r.json() : null; };
const run = (cmd, args) => { try { return execFileSync(cmd, args, { cwd: tmp, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 170000 }); } catch (e) { const lines = `${e.stderr}\n${e.stdout}`.split('\n').filter((l) => /ERR|rror/.test(l) && !/log of this run|npm (help|error code)/.test(l)).map((l) => l.replace(/^npm (ERR!|error) ?/, '').trim()).filter(Boolean); fail(/ERESOLVE/.test(e.stderr) ? `Essa biblioteca não combina com as versões do projeto. ${lines.filter((l) => /peer|Found/.test(l)).slice(0, 2).join(' ')}` : lines.slice(0, 2).join(' ') || 'Não foi possível instalar.'); } };

const pkg = load(here('package.json')), p = pkg.data, deps = p.dependencies ??= {};
let version = null, plugin = false;
if (what === 'tirar') { if (!deps[name] && !p.devDependencies?.[name]) fail('Essa biblioteca não está no projeto.'); delete deps[name]; delete p.devDependencies?.[name]; }
else {
  const info = await get(`https://registry.npmjs.org/${name.replace('/', '%2F')}/latest`); if (!info) fail('Não encontrei uma biblioteca com esse nome.');
  const sdk = deps.expo?.match(/\d+/)?.[0], known = sdk && (await get(`https://api.expo.dev/v2/sdks/${sdk}.0.0/native-modules`))?.data?.find((m) => m.npmPackage === name);
  version = known ? known.versionRange : `^${info.version}`;
  deps[name] = version; p.dependencies = Object.fromEntries(Object.entries(deps).sort(([a], [b]) => (a < b ? -1 : 1)));
}
pkg.save(there('package.json'), p);
const lock = ['pnpm-lock.yaml', 'yarn.lock', 'package-lock.json'].find((f) => existsSync(here(f)));
for (const f of [lock, '.npmrc']) if (f && existsSync(here(f))) copyFileSync(here(f), there(f));
if (lock === 'pnpm-lock.yaml') run('npx', ['--yes', 'pnpm@9', 'install', '--lockfile-only', '--ignore-scripts']);
else if (lock === 'yarn.lock') run('npx', ['--yes', 'yarn@1', 'install', '--ignore-scripts', '--non-interactive']);
else run('npm', ['install', '--package-lock-only', '--ignore-scripts', '--no-audit', '--no-fund']);
if (what === 'por' && deps.expo && existsSync(here('app.json'))) {      // como o "expo install": o que precisa de ajuste nativo entra em plugins
  const file = run('npm', ['pack', `${name}@${version}`, '--silent', '--ignore-scripts']).trim().split('\n').at(-1);
  plugin = /package\/app\.plugin\.js/.test(run('tar', ['tzf', file]));
}
copyFileSync(there('package.json'), here('package.json')); if (lock) copyFileSync(there(lock), here(lock));
if (deps.expo && existsSync(here('app.json'))) {
  const app = load(here('app.json')), e = app.data.expo ?? app.data, list = e.plugins ?? [], has = list.findIndex((x) => (Array.isArray(x) ? x[0] : x) === name);
  if (what === 'por' && plugin && has < 0) { e.plugins = [...list, name]; app.save(here('app.json'), app.data); }
  if (what === 'tirar' && has >= 0) { list.splice(has, 1); if (!list.length) delete e.plugins; app.save(here('app.json'), app.data); }
}
console.log(`NOMAC-OK ${JSON.stringify({ versao: version, plugin })}`);
