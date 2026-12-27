import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomBytes } from 'node:crypto';

// Projetos Xcode antigos listam arquivo por arquivo no project.pbxproj (os novos acompanham a pasta sozinhos).
// Aqui a lista acompanha o que se cria, renomeia, move ou apaga no NoMac. Só as linhas envolvidas mudam.
const quote = (s) => (/^[\w./]+$/.test(s) ? s : `"${s.replace(/["\\]/g, '\\$&')}"`);
const plain = (s) => (s?.startsWith('"') ? s.slice(1, -1).replace(/\\(.)/g, '$1') : s);
const field = (body, k) => plain(new RegExp(`(?:^|[\\s{;])${k} = ("(?:[^"\\\\]|\\\\.)*"|[^;]+);`).exec(body)?.[1]);
const join = (...p) => path.posix.normalize(p.filter(Boolean).join('/')).replace(/^\.\/?/, '');
const at = (full, p) => full === p || full.startsWith(`${p}/`);
const SOURCE = /\.(swift|m|mm|c|cpp)$/, TYPE = { swift: 'sourcecode.swift', m: 'sourcecode.c.objc', mm: 'sourcecode.cpp.objcpp', c: 'sourcecode.c.c', cpp: 'sourcecode.cpp.cpp' };

function parse(text) {
  const items = new Map(), parent = new Map();
  for (const m of text.matchAll(/^\t\t([0-9A-Za-z]{24})(?: \/\*.*?\*\/)? = \{(?:.*\};$|[\s\S]*?^\t\t\};)/gm)) {
    const body = m[0], list = (k) => [...(new RegExp(`\\b${k} = \\(([\\s\\S]*?)\\);`).exec(body)?.[1] ?? '').matchAll(/\b([0-9A-Za-z]{24})\b/g)].map((x) => x[1]);
    const o = { id: m[1], body, isa: field(body, 'isa'), path: field(body, 'path'), tree: field(body, 'sourceTree'), children: list('children'), files: list('files'), phases: list('buildPhases') };
    items.set(o.id, o);
    o.children.forEach((c) => parent.set(c, o.id));
  }
  const full = (id) => {
    const o = items.get(id);
    if (!o) return '';
    if (o.tree === 'SOURCE_ROOT') return join(o.path);
    if (o.tree !== '<group>') return null;
    const up = parent.has(id) ? full(parent.get(id)) : '';
    return up === null ? null : join(up, o.path);
  };
  const files = [...items.values()].filter((o) => /^PBX(FileReference|Group|VariantGroup|FileSystemSynchronizedRootGroup)$/.test(o.isa)).map((o) => ({ ...o, full: full(o.id), up: parent.has(o.id) ? full(parent.get(o.id)) : '' })).filter((o) => o.full !== null);
  return { items, files, parent };
}
// O que fica em "from" ou dentro dele, só o de cima de cada ramo: os de dentro seguem o pai.
const heads = (files, from) => files.filter((o) => o.path && at(o.full, from) && !(o.up && at(o.up, from)));
const set = (body, k, v) => (new RegExp(`\\b${k} = `).test(body) ? body.replace(new RegExp(`(^|[\\s{;])${k} = ("(?:[^"\\\\]|\\\\.)*"|[^;]+);`), (_, a) => `${a}${k} = ${quote(v)};`)
  : body.replace(/(\s)(path = )/, (_, a, b) => (body.includes('\n') ? `${a}${k} = ${quote(v)};\n\t\t\t${b}` : `${a}${k} = ${quote(v)}; ${b}`)));

export function moved(text, from, to) {
  let out = text;
  for (const o of heads(parse(text).files, from)) {
    const now = to + o.full.slice(from.length), old = path.posix.basename(o.full), name = path.posix.basename(now);
    let body = o.body;
    if (path.posix.dirname(o.full) === path.posix.dirname(now)) { body = set(body, 'path', join(path.posix.dirname(o.path), name)); if (field(body, 'name') === old) body = set(body, 'name', name); }
    else { body = set(set(body, 'path', now), 'sourceTree', 'SOURCE_ROOT'); if (name !== now) body = set(body, 'name', name); }
    out = out.replace(o.body, () => body).replace(new RegExp(`${o.id} /\\* .*? \\*/`, 'g'), () => `${o.id} /* ${name} */`);
  }
  // Info.plist, permissões e afins também aparecem nos ajustes do projeto
  return out.replace(/^(\s*(?:INFOPLIST_FILE|CODE_SIGN_ENTITLEMENTS|SWIFT_OBJC_BRIDGING_HEADER|GCC_PREFIX_HEADER|DEVELOPMENT_ASSET_PATHS) = )(.+);$/gm, (line, k, v) => {
    const raw = plain(v), bare = raw.replace(/^"|"$/g, '').replace(/^\$\((?:SRCROOT|PROJECT_DIR)\)\//, '');
    return at(bare, from) ? `${k}${quote(raw.replace(bare, () => to + bare.slice(from.length)))};` : line;
  });
}

export function removed(text, target) {
  const { items, files } = parse(text), gone = new Set(files.filter((o) => o.path && at(o.full, target)).map((o) => o.id));
  if (!gone.size) return text;
  for (const o of items.values()) if (o.isa === 'PBXBuildFile' && gone.has(/fileRef = (\w{24})/.exec(o.body)?.[1])) gone.add(o.id);
  let out = text;
  for (const id of gone) out = out.replace(`${items.get(id).body}\n`, '');
  return out.split('\n').filter((l) => !gone.has(/^\s+(\w{24})(?: \/\*.*\*\/)?,$/.exec(l)?.[1])).join('\n');
}

export function added(text, file) {
  const { items, files, parent } = parse(text);
  if (!SOURCE.test(file) || files.some((o) => o.full === file || (o.isa === 'PBXFileSystemSynchronizedRootGroup' && at(file, o.full)))) return text;
  // o grupo da pasta; ou, quando o grupo não tem pasta própria (React Native), o de um vizinho dela
  const spot = files.flatMap((o) => { const dir = o.isa === 'PBXGroup' ? o.path && o.full : SOURCE.test(o.full) && path.posix.dirname(o.full); return dir && dir !== '.' && at(file, dir) ? [{ dir, group: o.isa === 'PBXGroup' ? o.id : parent.get(o.id) }] : []; }).sort((a, b) => b.dir.length - a.dir.length)[0];
  const near = spot && files.find((o) => o.id === spot.group);
  if (!near) return text;
  // entra no mesmo alvo dos vizinhos; sem vizinhos, no app
  const all = [...items.values()], refs = new Set(files.filter((o) => at(o.full, spot.dir)).map((o) => o.id));
  const uses = (p) => p.files.some((f) => refs.has(/fileRef = (\w{24})/.exec(items.get(f)?.body)?.[1]) && SOURCE.test(files.find((o) => items.get(f).body.includes(o.id))?.full ?? ''));
  const phases = all.filter((o) => o.isa === 'PBXSourcesBuildPhase'), app = all.find((o) => o.isa === 'PBXNativeTarget' && field(o.body, 'productType') === 'com.apple.product-type.application');
  const phase = phases.find(uses) ?? phases.find((p) => app?.phases.includes(p.id));
  if (!phase) return text;
  const id = () => randomBytes(12).toString('hex').toUpperCase(), ref = id(), build = id(), name = path.posix.basename(file);
  const put = (body, k, line) => body.replace(new RegExp(`(\\b${k} = \\((?:[\\s\\S]*?))(\\t*\\);)`), (_, a, b) => `${a}\t\t\t\t${line},\n${b}`);
  return text.replace(near.body, () => put(near.body, 'children', `${ref} /* ${name} */`)).replace(phase.body, () => put(phase.body, 'files', `${build} /* ${name} in Sources */`))
    .replace('/* Begin PBXFileReference section */\n', (s) => `${s}\t\t${ref} /* ${name} */ = {isa = PBXFileReference; lastKnownFileType = ${TYPE[name.split('.').pop()]}; path = ${quote(near.full ? file.slice(near.full.length + 1) : file)}; sourceTree = "<group>"; };\n`)
    .replace('/* Begin PBXBuildFile section */\n', (s) => `${s}\t\t${build} /* ${name} in Sources */ = {isa = PBXBuildFile; fileRef = ${ref} /* ${name} */; };\n`);
}

// Aplica em cada .xcodeproj do projeto (o da raiz e o de ios/). change(texto, relativo) recebe caminhos a partir da pasta do .xcodeproj.
export async function update(dir, change) {
  for (const sub of ['', 'ios', 'macos']) {
    for (const name of (await readdir(path.join(dir, sub)).catch(() => [])).filter((n) => n.endsWith('.xcodeproj') && n !== 'Pods.xcodeproj')) {
      const file = path.join(dir, sub, name, 'project.pbxproj'), raw = await readFile(file, 'utf8').catch(() => null);
      if (!raw) continue;
      const crlf = raw.includes('\r\n'), text = raw.replaceAll('\r\n', '\n');
      const out = change(text, (p) => (sub ? path.posix.relative(sub, p) : p));
      if (out !== text) await writeFile(file, crlf ? out.replaceAll('\n', '\r\n') : out);
    }
  }
}

/* ---------- Ajustes e pacotes ---------- */
// Os blocos de ajustes (Debug, Release…) do app e, em "all", os de todos os alvos.
export function configs(text) {
  const { items } = parse(text), targets = [...items.values()].filter((o) => o.isa === 'PBXNativeTarget');
  const of = (t) => { const l = items.get(field(t.body, 'buildConfigurationList')?.slice(0, 24)); return l ? [...(/buildConfigurations = \(([\s\S]*?)\);/.exec(l.body)?.[1] ?? '').matchAll(/\b([0-9A-Za-z]{24})\b/g)].map((m) => items.get(m[1])).filter(Boolean) : []; };
  const app = targets.find((t) => field(t.body, 'productType') === 'com.apple.product-type.application');
  return { app: app ? of(app) : [], all: targets.flatMap(of), target: app, items };
}
const LINE = (k) => new RegExp(`^(\\t{4}"?${k}"? = )("(?:[^"\\\\]|\\\\.)*"|[^;]+);$`, 'm');
export const option = (body, k) => plain(LINE(k).exec(body)?.[2]);
// Muda um ajuste em cada versão do app; se o valor era igual em outro alvo (um widget, por exemplo), ele acompanha.
export function setOption(text, key, value, { follow = false, prefix = false } = {}) {
  const { app, all } = configs(text), old = new Set(app.map((c) => option(c.body, key)).filter((v) => v !== undefined)); let out = text;
  for (const c of all) {
    const now = option(c.body, key), mine = app.includes(c); let next = mine ? value : undefined;
    if (!mine && now !== undefined && follow && old.has(now)) next = value;
    if (!mine && now !== undefined && prefix) { const base = [...old].find((o) => o && now.startsWith(`${o}.`)); if (base) next = value + now.slice(base.length); else if ([...old].some((o) => o && now.startsWith(o) && /^(Tests|UITests)$/.test(now.slice(o.length)))) next = value + now.slice([...old].find((o) => o && now.startsWith(o)).length); }
    if (next === undefined) continue;
    const body = next === null ? c.body.replace(new RegExp(`${LINE(key).source}\\n`, 'm'), '') : now !== undefined ? c.body.replace(LINE(key), (_, a) => `${a}${quote(String(next))};`) : c.body.replace(/(buildSettings = \{\n)/, (s) => `${s}\t\t\t\t${key} = ${quote(String(next))};\n`);
    out = out.replace(c.body, () => body);
  }
  return out;
}
const section = (text, isa, line) => (text.includes(`/* Begin ${isa} section */\n`) ? text.replace(`/* Begin ${isa} section */\n`, (s) => s + line) : text.replace(/\n\t\};\n\trootObject = /, (s) => `\n\n/* Begin ${isa} section */\n${line}/* End ${isa} section */${s}`));
const listAdd = (body, k, item) => (new RegExp(`\\b${k} = \\(`).test(body) ? body.replace(new RegExp(`(\\b${k} = \\([\\s\\S]*?)(\\n\\t*\\);)`), (_, a, b) => `${a}\n\t\t\t\t${item},${b}`) : body.replace(/\n\t\t\};$/, (s) => `\n\t\t\t${k} = (\n\t\t\t\t${item},\n\t\t\t);${s}`));
export function packages(text) {
  const { items } = parse(text), all = [...items.values()], uses = all.filter((o) => o.isa === 'XCSwiftPackageProductDependency');
  return all.filter((o) => o.isa === 'XCRemoteSwiftPackageReference').map((o) => ({ id: o.id, url: field(o.body, 'repositoryURL'), version: field(o.body, 'minimumVersion') ?? field(o.body, 'version') ?? field(o.body, 'branch'), products: uses.filter((u) => field(u.body, 'package')?.startsWith(o.id)).map((u) => field(u.body, 'productName')) }));
}
export function addPackage(text, { url, version, products }) {
  const same = (u) => String(u).replace(/\.git$/, '').toLowerCase(); if (packages(text).some((p) => same(p.url) === same(url))) throw new Error('Esse pacote já está no projeto.');
  const { target, items } = configs(text), root = [...items.values()].find((o) => o.isa === 'PBXProject'); if (!target || !root) throw new Error('Não encontrei o app dentro do projeto do Xcode.');
  const id = () => randomBytes(12).toString('hex').toUpperCase(), name = same(url).split('/').pop(), ref = id(), tag = `XCRemoteSwiftPackageReference "${name}"`; let out = text, t = target.body, r = listAdd(root.body, 'packageReferences', `${ref} /* ${tag} */`);
  let phase = target.phases.map((p) => items.get(p)).find((p) => p?.isa === 'PBXFrameworksBuildPhase'), fresh = !phase, body = phase?.body;
  if (fresh) { const n = id(); body = `\t\t${n} /* Frameworks */ = {\n\t\t\tisa = PBXFrameworksBuildPhase;\n\t\t\tbuildActionMask = 2147483647;\n\t\t\tfiles = (\n\t\t\t);\n\t\t\trunOnlyForDeploymentPostprocessing = 0;\n\t\t};`; t = listAdd(t, 'buildPhases', `${n} /* Frameworks */`); }
  let builds = '', deps = '';
  for (const p of products) { const d = id(), b = id(); t = listAdd(t, 'packageProductDependencies', `${d} /* ${p} */`); body = listAdd(body, 'files', `${b} /* ${p} in Frameworks */`); builds += `\t\t${b} /* ${p} in Frameworks */ = {isa = PBXBuildFile; productRef = ${d} /* ${p} */; };\n`; deps += `\t\t${d} /* ${p} */ = {\n\t\t\tisa = XCSwiftPackageProductDependency;\n\t\t\tpackage = ${ref} /* ${tag} */;\n\t\t\tproductName = ${quote(p)};\n\t\t};\n`; }
  out = out.replace(target.body, () => t).replace(root.body, () => r); out = fresh ? section(out, 'PBXFrameworksBuildPhase', `${body}\n`) : out.replace(phase.body, () => body);
  out = section(out, 'PBXBuildFile', builds);
  out = section(out, 'XCRemoteSwiftPackageReference', `\t\t${ref} /* ${tag} */ = {\n\t\t\tisa = XCRemoteSwiftPackageReference;\n\t\t\trepositoryURL = "${url}";\n\t\t\trequirement = {\n\t\t\t\tkind = upToNextMajorVersion;\n\t\t\t\tminimumVersion = ${version};\n\t\t\t};\n\t\t};\n`);
  return section(out, 'XCSwiftPackageProductDependency', deps);
}
export function removePackage(text, ref) {
  const { items } = parse(text), gone = new Set([ref]);
  for (const o of items.values()) if (o.isa === 'XCSwiftPackageProductDependency' && field(o.body, 'package')?.startsWith(ref)) gone.add(o.id);
  for (const o of items.values()) if (o.isa === 'PBXBuildFile' && gone.has(/productRef = (\w{24})/.exec(o.body)?.[1])) gone.add(o.id);
  let out = text; for (const id of gone) if (items.has(id)) out = out.replace(`${items.get(id).body}\n`, '');
  return out.split('\n').filter((l) => !gone.has(/^\s+(\w{24})(?: \/\*.*\*\/)?,$/.exec(l)?.[1])).join('\n').replace(/^\t*(packageReferences|packageProductDependencies) = \(\n\t*\);\n/gm, '').replace(/\n*\/\* Begin (\w+) section \*\/\n\/\* End \1 section \*\/\n/g, '\n');
}
