import { mkdir, readdir, readFile, realpath, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { aliasesOf, relink } from './imports.js';

const SKIP = new Set(['build', 'DerivedData', 'node_modules', 'Pods', '.git', '.build', '.expo', '.dart_tool', '.DS_Store']);
const MAX = 2_000_000;

// Só deixa mexer dentro da pasta do projeto, mesmo com ".." ou atalhos no caminho.
export async function inside(dir, rel) {
  const root = await realpath(dir);
  const full = path.resolve(root, String(rel ?? ''));
  let probe = full;
  for (;;) {
    const real = await realpath(probe).catch(() => null);
    if (real) {
      const r = path.relative(root, real);
      if (r === '..' || r.startsWith(`..${path.sep}`) || path.isAbsolute(r)) throw new Error('Esse arquivo fica fora do projeto.');
      return full;
    }
    probe = path.dirname(probe);
  }
}

export async function tree(dir, rel = '', depth = 0) {
  const items = await readdir(path.join(dir, rel), { withFileTypes: true });
  const out = [];
  for (const i of items) {
    if (SKIP.has(i.name) || i.isSymbolicLink()) continue;
    const p = rel ? `${rel}/${i.name}` : i.name;
    const bundle = /\.(xcodeproj|xcworkspace|xcassets)$/.test(i.name);
    out.push(i.isDirectory() && !bundle ? { name: i.name, path: p, children: depth < 12 ? await tree(dir, p, depth + 1) : [] }
      : { name: i.name, path: p, bundle });
  }
  return out.sort((a, b) => !!b.children - !!a.children || a.name.localeCompare(b.name, 'pt-BR'));
}

export async function read(dir, rel) {
  const full = await inside(dir, rel);
  const info = await stat(full).catch(() => null);
  if (!info?.isFile()) throw new Error('Arquivo não encontrado.');
  if (info.size > MAX) throw new Error('Arquivo grande demais para o editor.');
  const data = await readFile(full);
  if (data.includes(0)) throw new Error('Este arquivo não é de texto.');
  return { text: data.toString('utf8'), version: info.mtimeMs };
}

export async function write(dir, rel, text, version) {
  const full = await inside(dir, rel);
  const info = await stat(full).catch(() => null);
  if (info && version !== undefined && info.mtimeMs !== version)
    throw new Error('Este arquivo mudou fora do NoMac. Feche a aba e abra de novo para não perder a outra versão.');
  await writeFile(full, String(text));
  return { version: (await stat(full)).mtimeMs };
}

export async function create(dir, rel) {
  if (!/^[^<>:"|?*\\]+$/.test(rel ?? '') || rel.endsWith('/')) throw new Error('Nome de arquivo inválido.');
  const full = await inside(dir, rel);
  await mkdir(path.dirname(full), { recursive: true });
  const name = path.basename(rel, '.swift').replace(/\W/g, '');
  const view = `import SwiftUI\n\nstruct ${name}: View {\n    var body: some View {\n        Text("${name}")\n    }\n}\n\n#Preview {\n    ${name}()\n}\n`;
  await writeFile(full, rel.endsWith('View.swift') ? view : rel.endsWith('.swift') ? 'import Foundation\n' : '', { flag: 'wx' })
    .catch((e) => { throw new Error(e.code === 'EEXIST' ? 'Já existe um arquivo com esse nome.' : e.message); });
  return { path: rel };
}

const flat = (items) => items.flatMap((i) => (i.children ? flat(i.children) : i.bundle ? [] : [i.path]));
const NOISE = /(^|\/)(package-lock\.json|[^/]+\.lock|[^/]+\.pbxproj|[^/]+\.min\.js)$/;
function pattern({ q, exact, word, regex }) {
  if (typeof q !== 'string' || !q) return null;
  const source = regex ? q : q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  try { return new RegExp(word ? `(?<![\\p{L}\\p{N}_])(?:${source})(?![\\p{L}\\p{N}_])` : source, exact ? 'gu' : 'giu'); }
  catch { throw new Error('Essa expressão de busca não é válida.'); }
}
async function* texts(dir, unsaved = {}) {
  for (const p of flat(await tree(dir))) {
    if (NOISE.test(p)) continue;
    if (Object.hasOwn(unsaved, p)) { yield [p, String(unsaved[p])]; continue; }
    const full = path.join(dir, p), info = await stat(full).catch(() => null);
    if (!info || info.size > MAX / 2) continue;
    const data = await readFile(full).catch(() => null);
    // só texto UTF-8 de verdade: trocar em outro formato estragaria o arquivo
    if (data && !data.includes(0) && Buffer.from(data.toString('utf8')).equals(data)) yield [p, data.toString('utf8')];
  }
}
export async function search(dir, options, { limit = 2000, ms = 8000 } = {}) {
  const re = pattern(options), files = [], until = Date.now() + ms;
  let total = 0, more = false;
  if (!re) return { files, total, more };
  for await (const [p, text] of texts(dir, options.unsaved)) {
    const matches = [];
    for (const [n, line] of text.split(/\r?\n/).entries()) {
      for (const m of line.matchAll(re)) {
        if (!m[0]) continue;
        const from = Math.max(0, m.index - 24);
        matches.push({ line: n + 1, column: m.index + 1, length: m[0].length, before: line.slice(from, m.index).replace(/^\s+/, ''), text: m[0].slice(0, 200), after: line.slice(m.index + m[0].length, m.index + m[0].length + 120) });
        if (++total >= limit) { more = true; break; }
      }
      if (more || (more = Date.now() > until)) break;
    }
    if (matches.length) files.push({ path: p, matches });
    if (more) break;
  }
  return { files, total, more };
}
// Troca em todo o projeto; devolve o necessário para desfazer.
export async function replace(dir, options) {
  const re = pattern(options), to = String(options.to ?? ''), done = [];
  let total = 0;
  if (!re) return { done, total };
  for await (const [p, text] of texts(dir)) {
    const out = text.split(/(\r?\n)/).map((line, i) => (i % 2 ? line : line.replace(re, (...a) => {
      if (!a[0]) return a[0];
      total += 1;
      const groups = a.slice(1, a.findIndex((x) => typeof x === 'number'));
      return options.regex ? to.replace(/\$(\$|&|\d)/g, (_, k) => (k === '$' ? '$' : k === '&' ? a[0] : groups[k - 1] ?? '')) : to;
    }))).join('');
    if (out === text) continue;
    await writeFile(path.join(dir, p), out);
    done.push({ path: p, before: text, after: out });
  }
  return { done, total };
}
export async function undoReplace(dir, done) {
  for (const f of done) if (await readFile(path.join(dir, f.path), 'utf8').catch(() => null) !== f.after) throw new Error('Um dos arquivos mudou depois da troca. Nada foi desfeito.');
  for (const f of done) await writeFile(path.join(dir, f.path), f.before);
}

const NAME = /^[^<>:"|?*\\/\x00-\x1f]*[^<>:"|?*\\/\x00-\x1f. ]$/;
// Confere um caminho que vai ser criado, movido ou apagado: dentro do projeto e sem mexer na pasta dele.
export async function target(dir, rel, { fresh = false } = {}) {
  const clean = String(rel ?? '').replace(/^\/+|\/+$/g, '');
  if (!clean || clean.split('/').some((n) => n === '..' || (fresh && !NAME.test(n)))) throw new Error('Nome inválido.');
  if (clean.split('/').some((n) => n === '.git' || /\.(xcodeproj|xcworkspace)$/.test(n))) throw new Error('O NoMac não mexe nesta pasta.');
  const full = await inside(dir, clean);
  if (!fresh && !await stat(full).catch(() => null)) throw new Error('Arquivo não encontrado.');
  return { rel: clean, full };
}
export async function folder(dir, rel) {
  const t = await target(dir, rel, { fresh: true });
  if (await stat(t.full).catch(() => null)) throw new Error('Já existe algo com esse nome.');
  await mkdir(t.full, { recursive: true });
  return { path: t.rel };
}
// Antes de mover: como ficam os arquivos que importam o que vai mudar de lugar.
export async function links(dir, from, to) {
  const all = new Set(flat(await tree(dir))), out = [];
  const pick = async (f) => readFile(path.join(dir, f), 'utf8').catch(() => '');
  const pkg = /^name:\s*['"]?([\w]+)/m.exec(await pick('pubspec.yaml'))?.[1], aliases = aliasesOf(await pick('tsconfig.json'));
  if (!pkg && !all.has('package.json')) return out;
  for await (const [p, text] of texts(dir)) {
    const next = relink(text, p, { from, to, all, aliases, pkg });
    if (next !== text) out.push({ path: p === from || p.startsWith(`${from}/`) ? to + p.slice(from.length) : p, text: next });
  }
  return out;
}
export async function move(dir, from, to) {
  const a = await target(dir, from), b = await target(dir, to, { fresh: true });
  if (a.rel === b.rel) return { path: a.rel };
  if (b.rel.startsWith(`${a.rel}/`)) throw new Error('Uma pasta não pode ir para dentro dela mesma.');
  // no Windows "tela.swift" e "Tela.swift" são o mesmo arquivo: trocar só as maiúsculas pode
  if (a.rel.toLowerCase() !== b.rel.toLowerCase() && await stat(b.full).catch(() => null)) throw new Error('Já existe algo com esse nome.');
  await mkdir(path.dirname(b.full), { recursive: true });
  await rename(a.full, b.full).catch((e) => { throw new Error(['EPERM', 'EBUSY', 'EACCES'].includes(e.code) ? 'Outro programa está usando este arquivo.' : e.message); });
  return { path: b.rel };
}
