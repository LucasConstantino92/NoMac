import path from 'node:path';

// Quando um arquivo ou pasta muda de lugar, os imports de TypeScript, JavaScript e Dart acompanham. Em Swift não há o que mudar.
const JS = /\.[cm]?[jt]sx?$/, END = /(?:\.(?:ios|android|native|web))?\.(?:d\.ts|[cm]?[jt]sx?|json)$/;
const TAILS = ['', ...['', '.ios', '.native', '.android', '.web'].flatMap((p) => ['.ts', '.tsx', '.d.ts', '.js', '.jsx', '.mjs', '.cjs', '.json'].map((e) => p + e))];
const JS_SPEC = /(\bfrom\s*|\bimport\s*\(?\s*|\brequire(?:\.resolve)?\s*\(\s*|\bjest\.mock\s*\(\s*)(['"])([^'"\n]+)\2/g;
const DART_SPEC = /(^[ \t]*(?:import|export|part(?:[ \t]+of)?)[ \t]+)(['"])([^'"\n]+)\2/gm;
const dirOf = (p) => { const d = path.posix.dirname(p); return d === '.' ? '' : d; };
const join = (...p) => { const r = path.posix.normalize(p.filter(Boolean).join('/')); return r === '.' ? '' : r; };

// all: arquivos do projeto antes da mudança. aliases: [{ prefix: '@/', dir: 'src/' }]. pkg: nome do pacote Dart.
export function relink(text, file, { from, to, all, aliases = [], pkg }) {
  const now = (p) => (p === from || p.startsWith(`${from}/`) ? to + p.slice(from.length) : p), home = now(file);
  const relative = (target) => path.posix.relative(dirOf(home) || '.', target);
  if (file.endsWith('.dart')) {
    return text.replace(DART_SPEC, (whole, head, q, spec) => {
      const own = pkg && spec.startsWith(`package:${pkg}/`) ? `package:${pkg}/` : '';
      if (!own && spec.includes(':')) return whole;
      const was = own ? `lib/${spec.slice(own.length)}` : join(dirOf(file), spec), next = now(was);
      if (!all.has(was) || (own ? next === was : relative(next) === path.posix.relative(dirOf(file) || '.', was))) return whole;
      return `${head}${q}${own && next.startsWith('lib/') ? own + next.slice(4) : relative(next)}${q}`;
    });
  }
  if (!JS.test(file)) return text;
  return text.replace(JS_SPEC, (whole, head, q, spec) => {
    const alias = spec.startsWith('.') ? null : aliases.find((a) => spec.startsWith(a.prefix));
    if (!alias && !spec.startsWith('.')) return whole;
    const base = alias ? join(alias.dir, spec.slice(alias.prefix.length)) : join(dirOf(file), spec);
    const was = [...TAILS.map((t) => base + t), ...TAILS.slice(1).map((t) => join(base, `index${t}`))].find((p) => all.has(p));
    if (!was) return whole;
    const next = now(was), folder = was.slice(base.length).replace(/^\//, '').startsWith('index.') && was !== base;
    if (alias ? next === was : relative(next) === path.posix.relative(dirOf(file) || '.', was)) return whole;
    const short = was === base ? next : folder && /(^|\/)index\.[^/]+$/.test(next) ? dirOf(next) : next.replace(END, '');
    if (alias && (!alias.dir || short.startsWith(alias.dir))) return `${head}${q}${alias.prefix}${short.slice(alias.dir.length)}${q}`;
    const r = relative(short) || '.';
    return `${head}${q}${r.startsWith('.') ? r : `./${r}`}${q}`;
  });
}

// "@/*": ["./src/*"] do tsconfig.json, que pode ter comentários e vírgulas sobrando.
export function aliasesOf(raw) {
  try {
    const clean = String(raw).replace(/"(?:[^"\\]|\\.)*"|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m) => (m[0] === '"' ? m : '')).replace(/,(\s*[}\]])/g, '$1');
    const { baseUrl = '.', paths = {} } = JSON.parse(clean).compilerOptions ?? {};
    return Object.entries(paths).filter(([k, v]) => k.endsWith('*') && k.length > 1 && v?.[0]?.endsWith('*')).map(([k, v]) => ({ prefix: k.slice(0, -1), dir: join(baseUrl, v[0].slice(0, -1)).replace(/\/?$/, '/').replace(/^\/$/, '') }));
  } catch { return []; }
}
