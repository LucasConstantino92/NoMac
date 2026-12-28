import { icon as drawIcon, ICONS, load as loadIcons } from './icons.js';
import { complete, css, pick, THEMES } from './themes.js';
import { createFiles } from './files.js';
import { createDebugger } from './debugger.js';
import { createGit } from './git.js';
import { createIde } from './ide.js';
import { createSettings } from './settings.js';
import { createPreview } from './preview.js';
import { createPerf } from './performance.js';
import { createSimulator } from './simulate.js';
import { createPhone, hasButton } from './iphone.js';
import { createCloud } from './cloud.js';
import { createCable } from './cable.js';
import { createListing } from './listing.js';
import { createPrefs } from './prefs.js';
import { createHandset } from './handset.js';
import { createNewApp } from './create.js';
import { LANGS, current as lang, guess, localize, setLang, tr } from '/strings.js';
const $ = (id) => document.getElementById(id);
const all = (s) => [...document.querySelectorAll(s)];
const token = location.hash.slice(1);
let state = { project: null, task: null, device: 'off', error: null, problems: [], tests: null };
let devices = [], recent = [], ready = false, notice = null, current = null;
const tabs = new Map();          // caminho -> { model, version, saved, view }

async function api(path, body) {
  const r = await fetch(`/api/${path}`, { method: body ? 'POST' : 'GET', headers: { 'x-token': token }, body: body && JSON.stringify(body) });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error);
  return data;
}
const attempt = (fn) => async (ev) => {
  ev?.preventDefault?.();
  notice = null;
  try { await fn(ev); } catch (e) { notice = e.message; }
  render();
};
const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls ?? '', textContent: text ?? '' });
const click = (id, fn) => { $(id).onclick = attempt(fn); };

/* ---------- Editor ---------- */
window.require.config({ paths: { vs: '/vs' } });
const monaco = await new Promise((r) => window.require(['vs/editor/editor.main'], (m) => r(m ?? window.monaco)));
const dark = matchMedia('(prefers-color-scheme: dark)');
let tree = [], icons = 'material';
const closed = new Set();
const icon = (style, name, o) => drawIcon(style, name, { ...o, light: !complete(pick(themeId, myThemes, dark.matches)).dark });
let themeId = 'auto', myThemes = [];
function theme() {
  const spec = pick(themeId, myThemes, dark.matches), t = complete(spec), on = document.documentElement, h = (c) => c.slice(1);
  on.style.cssText = css(spec);
  const [keyword, string, comment, number, type] = t.code.map(h);
  monaco.editor.defineTheme('nomac', { base: t.dark ? 'vs-dark' : 'vs', inherit: true,
    rules: [{ token: '', foreground: h(t.tinta) }, ...Object.entries({ keyword, string, comment, number, type }).map(([token, foreground]) => ({ token, foreground }))],
    colors: { 'editor.background': t.fundo, 'editor.foreground': t.tinta, 'editorCursor.foreground': t.acao, 'editorLineNumber.foreground': t.fraca, 'editorLineNumber.activeForeground': t.tinta, 'editor.lineHighlightBorder': '#00000000', 'editor.lineHighlightBackground': `${t.tinta}0d`,
      'editor.selectionBackground': `${t.acao}4d`, 'editor.wordHighlightBackground': `${t.acao}26`, 'editorIndentGuide.background1': t.linha, 'editorWidget.background': t.lado, 'editorWidget.border': t.linha, 'editorSuggestWidget.selectedBackground': t.sel, 'editorHoverWidget.background': t.lado, 'editorOverviewRuler.border': '#00000000', focusBorder: t.acao,
      'peekView.border': t.acao, 'peekViewEditor.background': t.lado, 'peekViewEditorGutter.background': t.lado, 'peekViewResult.background': t.lado, 'peekViewTitle.background': t.lado, 'peekViewResult.selectionBackground': t.sel, 'peekViewResult.selectionForeground': t.tinta, 'peekViewTitleLabel.foreground': t.tinta, 'peekViewTitleDescription.foreground': t.fraca, 'peekViewResult.lineForeground': t.tinta, 'peekViewResult.fileForeground': t.tinta, 'peekViewEditor.matchHighlightBackground': `${t.acao}4d`, 'peekViewResult.matchHighlightBackground': `${t.acao}4d` } });
  monaco.editor.setTheme('nomac');
  if (tree.length) { renderTree(); renderTabs(); }
}
dark.addEventListener('change', theme);
await Promise.all([document.fonts.load('13px "JetBrains Mono"'), document.fonts.load('13px Inter')]).catch(() => {});
const editor = monaco.editor.create($('editor'), { model: null, automaticLayout: true, fontFamily: '"JetBrains Mono", Consolas, monospace', fontLigatures: true, fontSize: 13, lineHeight: 21,
  minimap: { enabled: false }, scrollBeyondLastLine: false, padding: { top: 10 }, tabSize: 4, insertSpaces: true, renderLineHighlight: 'line', fixedOverflowWidgets: true });
const LANG = { swift: 'swift', dart: 'dart', yaml: 'yaml', yml: 'yaml', m: 'objective-c', h: 'objective-c', mm: 'objective-c', c: 'cpp', cpp: 'cpp', json: 'json', md: 'markdown', plist: 'xml', xml: 'xml', storyboard: 'xml', xib: 'xml', entitlements: 'xml', js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript', ts: 'typescript', tsx: 'typescript' };
// O editor não enxerga o node_modules: confere a escrita, não os tipos.
const ts = monaco.typescript ?? monaco.languages.typescript;
for (const d of [ts.javascriptDefaults, ts.typescriptDefaults]) {
  d.setDiagnosticsOptions({ noSemanticValidation: true, noSuggestionDiagnostics: true });
  d.setCompilerOptions({ ...d.getCompilerOptions(), jsx: ts.JsxEmit.Preserve, allowJs: true, allowNonTsExtensions: true });
}
let opened = 0, git, preview;
const ide = createIde({ monaco, api, tr, editor, pathOf: (m) => paths.get(m), modelOf, openFile, saveAll, onProblems: () => { marks(); render(); } });
// O que se sabe agora vale mais do que a última compilação.
const allProblems = () => [...ide.problems(), ...state.problems.filter((p) => !ide.live.has(p.file))];
const dirty = (t) => t.model.getAlternativeVersionId() !== t.saved;

// Arquivos que o editor precisou ler sem abrir uma aba (para mostrar onde um nome é usado).
const shadow = new Map(), paths = new WeakMap();
async function modelOf(path, edit) {
  if (tabs.has(path) || edit) return (await loadTab(path)).model;
  const f = await api('read', { path });
  if (tabs.has(path)) return tabs.get(path).model;
  const old = shadow.get(path);
  if (old) { old.version = f.version; if (old.model.getValue() !== f.text) old.model.setValue(f.text); return old.model; }
  const model = monaco.editor.createModel(f.text, LANG[path.split('.').pop()] ?? 'plaintext', monaco.Uri.from({ scheme: 'app', authority: String(++opened), path: `/${path}` }));
  paths.set(model, path); shadow.set(path, { model, version: f.version });
  return model;
}
async function loadTab(path) {
  if (tabs.has(path)) return tabs.get(path);
  const model = await modelOf(path), { version } = shadow.get(path) ?? {};
  if (tabs.has(path)) return tabs.get(path);
  shadow.delete(path);
  const t = { model, version, saved: model.getAlternativeVersionId() };
  model.onDidChangeContent(() => renderTabs());
  tabs.set(path, t); renderTabs();
  return t;
}
async function openFile(path, line, column, length = 0) {
  git?.closeDiff();
  const t = await loadTab(path);
  if (current !== path) {
    if (current && tabs.has(current)) tabs.get(current).view = editor.saveViewState();
    current = path;
    editor.setModel(t.model);
    if (t.view) editor.restoreViewState(t.view);
  }
  if (line) { editor.setPosition({ lineNumber: line, column: column ?? 1 }); editor.revealLineInCenter(line); if (length) editor.setSelection(new monaco.Range(line, column, line, column + length)); }
  editor.focus();
  marks(); renderTabs(); renderTree();
}
function closeFile(path, sure) {
  const t = tabs.get(path);
  if (!sure && dirty(t) && !confirm(tr('Fechar {0} sem salvar as mudanças?', path.split('/').pop()))) return;
  const keys = [...tabs.keys()], next = keys[keys.indexOf(path) + 1] ?? keys[keys.indexOf(path) - 1];
  tabs.delete(path);
  if (current === path) { current = null; editor.setModel(null); if (next && !sure) openFile(next); }
  t.model.dispose(); ide.closed(path);
  renderTabs(); renderTree();
}
async function saveAll() {
  const changed = [];
  for (const [path, t] of tabs) {
    if (!dirty(t)) continue;
    const id = t.model.getAlternativeVersionId();
    t.version = (await api('write', { path, text: t.model.getValue(), version: t.version })).version;
    t.saved = id;
    changed.push(path);
  }
  renderTabs();
  if (changed.length) { checkPublish(); git?.stale(); }
  return changed;
}
function marks() {
  for (const [path, t] of tabs) monaco.editor.setModelMarkers(t.model, 'swift', ide.markers(path) ?? state.problems.filter((p) => p.file === path).map((p) => {
    const w = t.model.getWordAtPosition({ lineNumber: Math.min(p.line, t.model.getLineCount()), column: p.column });
    return { startLineNumber: p.line, endLineNumber: p.line, startColumn: p.column, endColumn: w?.endColumn ?? p.column + 1, message: p.message, severity: p.kind === 'error' ? 8 : 4 };
  }));
}
function renderTabs() {
  $('abas').replaceChildren(...[...tabs].map(([path, t]) => {
    const d = el('div', `aba${path === current ? ' atual' : ''}${dirty(t) ? ' suja' : ''}`);
    const name = el('button', '', path.split('/').pop()), x = el('button', '', '×');
    name.title = path; name.setAttribute('role', 'tab'); name.setAttribute('aria-selected', path === current); x.ariaLabel = tr('Fechar {0}', path);
    name.onclick = attempt(() => openFile(path)); x.onclick = () => closeFile(path);
    name.prepend(icon(icons, name.textContent) ?? '');
    d.append(name, x);
    return d;
  }));
  $('vazio').hidden = !!current;
}

/* ---------- Arquivos ---------- */
async function loadTree() { tree = (await api('tree')).items; renderTree(); }
function renderTree() {
  const make = (items, depth) => items.flatMap((i) => {
    const b = el('button', i.children ? 'dir' : i.path === current ? 'atual' : '', i.name);
    b.style.paddingLeft = `${8 + depth * 14 + (i.children ? 0 : 14)}px`;
    b.setAttribute('role', 'treeitem'); if (!i.bundle) { b.dataset.path = i.path; b.draggable = true; b.title = i.path; }
    b.prepend(icon(icons, i.name, { dir: !!i.children || i.bundle, open: !!i.children && !closed.has(i.path) }) ?? '');
    if (!i.children) { b.disabled = i.bundle; b.onclick = attempt(() => openFile(i.path)); return [b]; }
    const box = el('div');
    box.append(...make(i.children, depth + 1));
    b.setAttribute('aria-expanded', !closed.has(i.path));
    b.onclick = () => { closed.has(i.path) ? closed.delete(i.path) : closed.add(i.path); renderTree(); };
    return [b, box];
  });
  $('arvore').replaceChildren(...make(tree, 0));
}
async function enterProject() {
  for (const t of [...tabs.values(), ...shadow.values()]) t.model.dispose();
  shadow.clear(); ide.reset();
  tabs.clear(); current = null; editor.setModel(null); renderTabs(); filesUi.reset();
  $('scheme').replaceChildren(...(state.project.schemes ?? []).map((s) => new Option(s, s)));
  $('scheme').hidden = !state.project.schemes?.length;
  await loadTree(); pub = null; cloud.reset(); checkPublish(); debug.reset(); git?.reset(); preview?.reset();
  const flat = (l) => l.flatMap((i) => (i.children ? flat(i.children) : [i.path]));
  const first = state.project.kind === 'flutter' ? 'lib/main.dart' : state.project.live ? flat(tree).find((p) => /^(src\/)?(App|app\/(\(tabs\)\/)?index)\.[jt]sx?$/.test(p)) : flat(tree).find((p) => p.endsWith('ContentView.swift')) ?? flat(tree).find((p) => p.endsWith('.swift'));
  if (first && flat(tree).includes(first)) await openFile(first);
}

/* ---------- iPhone ---------- */
const screen = $('tela');
const { send, readScreen, photo, record, still } = createPhone({ screen, api, token, radius: () => devices.find(([id]) => id === state.modelo)?.[2], onShape: (r) => { $('aparelho').style.setProperty('--razao', r); $('aparelho').classList.toggle('deitado', r > 1); } });
let locked = false, night = false;
all('[data-cmd]').forEach((b) => { b.onclick = () => send(b.dataset.cmd); });
const named = (id, text) => { $(id).title = tr(text); $(id).setAttribute('aria-label', tr(text)); };
$('bloquear').onclick = () => { locked = !locked; send(locked ? 'lock' : 'unlock'); render(); };
$('tema').onclick = () => { night = !night; send(`appearance ${night ? 'dark' : 'light'}`); render(); };

$('foto').onclick = () => photo(state.project?.name ?? 'iPhone');
let filming = null, filmClock = null;
function film() {
  if (filming) return filming.stop();
  const t0 = Date.now(), tell = () => { const s = Math.floor((Date.now() - t0) / 1000); $('gravar').lastChild.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  filming = record(state.project?.name ?? 'iPhone', () => { clearInterval(filmClock); filming = null; $('gravar').lastChild.textContent = ''; $('gravar').classList.remove('gravando'); named('gravar', 'Gravar um vídeo da tela'); });
  $('gravar').classList.add('gravando'); named('gravar', 'Parar a gravação'); tell(); filmClock = setInterval(tell, 500);
}
$('gravar').onclick = film; click('tamanhos', () => api('sizes/open', {}));

/* ---------- Painel ---------- */
let panel = 'problemas', shown = panel;
// Largura da barra lateral: arrasta, usa as setas ou volta ao normal com dois cliques. Fica guardada.
const side = (w, keep) => { const n = w && Math.round(Math.max(170, Math.min(w, innerWidth * 0.45))); if (n) $('oficina').style.setProperty('--lateral', `${n}px`); else $('oficina').style.removeProperty('--lateral'); if (keep) api('lateral', { width: n || null }).catch(() => {}); };
const sideNow = () => $('puxador-lado').parentElement.getBoundingClientRect();
$('puxador-lado').onpointerdown = (e) => { const t = e.currentTarget; let moved = false; t.setPointerCapture(e.pointerId); t.classList.add('on'); t.onpointermove = (m) => { if (Math.abs(m.clientX - e.clientX) > 2) moved = true; if (moved) side(m.clientX - sideNow().left); }; t.onlostpointercapture = () => { t.onpointermove = null; t.classList.remove('on'); if (moved) side(sideNow().width, true); }; };
$('puxador-lado').ondblclick = () => side(null, true);
$('puxador-lado').onkeydown = (e) => { const d = { ArrowLeft: -16, ArrowRight: 16 }[e.key]; if (d) { e.preventDefault(); side(sideNow().width + d, true); } };
$('puxador').onpointerdown = (e) => { e.target.setPointerCapture(e.pointerId); e.target.onpointermove = (m) => { const r = $('centro').getBoundingClientRect(); $('centro').style.setProperty('--painel', `${Math.round(Math.max(110, Math.min(r.bottom - m.clientY, r.height - 120)))}px`); }; e.target.onlostpointercapture = () => { e.target.onpointermove = null; }; };
const show = (p) => { panel = p; render(); if (p === 'publicar') checkPublish(); };
all('[data-painel]').forEach((b) => { b.onclick = () => show(b.dataset.painel); });
function addLog(text) {
  const log = $('registro'), follow = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
  log.append(`${tr(text)}\n`);
  while (log.childNodes.length > 3000) log.firstChild.remove();
  if (follow) log.scrollTop = log.scrollHeight;
}
const row = (cls, label, text, side, go) => {
  const b = el('button', 'linha');
  b.append(el('i', cls, label), el('span', '', text), el('small', '', side));
  if (go) b.onclick = attempt(go); else b.disabled = false;
  return b;
};

/* ---------- Publicar ---------- */
let pub = null, pubError = null;
const say = ([t, ...parts]) => tr(t, ...parts.map((p) => (Array.isArray(p) ? say(p) : p)));
const LEVEL = { falta: 'Falta', rever: 'Revisar', voce: 'Com você' };
const checkPublish = async () => { try { pub = await api('publish'); pubError = null; } catch (e) { pubError = e.message; } renderPublish(); };
const cloud = createCloud({ api, tr, say, el, attempt, openFile: (...a) => openFile(...a), reloadFiles: () => loadTree(), scheme: () => $('scheme').value, showPanel: () => $('ver-git').click(), redraw: () => renderPublish() });
const cable = createCable({ api, tr, say, el, box: $('cabo'), scheme: () => $('scheme').value, project: () => state.project?.name, accounts: (key) => prefs.account(key), progress: (n) => { $('no-iphone').style.setProperty('--andou', `${n ?? 0}%`); $('no-iphone').classList.toggle('indo', n !== null); }, showGit: () => $('ver-git').click(), light: () => handset.open(), madeFile: async (p) => { $('cabo').close(); await loadTree(); await openFile(p); } }), handset = createHandset({ api, tr, box: $('celular'), button: $('no-iphone'), cable: () => cable.open(), note: (e) => attempt(() => { throw e; })() });
const fixText = (list) => `${tr('Corrija para o app ser aceito na App Store. Se precisar de algo que só eu sei, pergunte em vez de inventar.')}\n${list.map((i) => `- ${say(i.title)}. ${say(i.why)}${i.key ? ` (${i.key})` : ''}${i.file ? ` [${i.file}${i.line ? `:${i.line}` : ''}]` : ''}`).join('\n')}`;
const askFix = (list) => attempt(async () => { document.body.classList.add('com-ia'); renderIa(); await askIa(fixText(list)); });
function renderPublish() {
  const box = $('publicar'), at = box.scrollTop, items = pub?.items ?? [], count = (l) => items.filter((i) => i.level === l).length, ai = helper()?.state === 'pronto' ? helper().name : null, fixable = items.filter((i) => i.fix);
  $('n-publicar').textContent = count('falta') || '';
  if (pubError || !pub) { box.replaceChildren(el('p', pubError ? 'erro' : 'nada', tr(pubError ?? 'Conferindo…'))); return; }
  const top = el('div', 'pub-topo'), again = el('button', '', tr('Conferir de novo')); again.onclick = checkPublish;
  top.append(el('b', '', count('falta') ? tr('Falta {0} para a App Store, e {1} para revisar', count('falta'), count('rever')) : count('rever') ? tr('Nada impede no projeto. Há {0} para revisar', count('rever')) : tr('O projeto está pronto. O resto é com você')));
  if (ai && fixable.length > 1) { const b = el('button', '', tr('Corrigir tudo com o {0}', ai)); b.disabled = ia.busy; b.onclick = askFix(fixable); top.append(b); }
  const shop = el('button', '', tr('Imagens da App Store')); shop.onclick = () => loja.open(state.project.dir); top.append(shop, again);
  const good = items.filter((i) => i.level === 'ok');
  box.replaceChildren(top, ...items.filter((i) => i.level !== 'ok').map((i) => {
    const r = el('div', 'pub'), mid = el('div'), side = el('div'), add = (text, fn) => { const b = el('button', '', text); b.onclick = fn; side.append(b); };
    mid.append(el('b', '', say(i.title)), el('p', '', say(i.why)));
    if (i.file) add(`${i.file.split('/').pop()}${i.line ? `:${i.line}` : ''}`, attempt(() => openFile(i.file, i.line ?? 1, 1)));
    if (i.fix && ai) { add(tr('Corrigir com o {0}', ai), askFix([i])); side.lastChild.disabled = ia.busy; }
    if (i.key === 'ficha' || i.id === 'ficha') add(tr('Criar com a IA'), () => loja.open(state.project.dir));
    if (i.link) add(tr('Ver a regra'), attempt(() => api('publish/link', { id: i.link })));
    if (i.cloud) { add(tr(cloud.open ? 'Fechar' : 'Ver os passos'), cloud.toggle); const steps = cloud.draw(); if (steps) mid.append(steps); }
    r.append(el('i', i.level, tr(LEVEL[i.level])), mid, side); return r;
  }));
  if (good.length) { const r = el('div', 'pub'), mid = el('div'); mid.append(el('p', '', good.map((i) => say(i.title)).join(' · '))); r.append(el('i', 'ok', tr('Certo')), mid); box.append(r); }
  box.scrollTop = at;
}

/* ---------- Estado na tela ---------- */
function render() {
  renderSetup();
  const { project: p, task, device, tests } = state, problems = allProblems();
  document.body.classList.toggle('sem-projeto', !p);
  document.body.classList.toggle('solto', !!state.solto);
  document.body.classList.toggle('so-aparelho', !p && device !== 'off' && !state.solto);
  $('soltar').textContent = state.solto ? tr('Fixar iPhone') : tr('Soltar iPhone');
  if (state.solto !== wasLoose) { wasLoose = state.solto; (state.solto ? document.querySelector('#painel .barra') : document.querySelector('#oficina aside')).append($('no-iphone'), $('opcao-salvar')); }
  const error = notice ?? state.error;
  const errors = problems.filter((x) => x.kind === 'error').length;
  $('status').textContent = task === 'building' ? `${tr(state.stage ?? 'Compilando')}…` : task === 'testing' ? tr('Testando… {0}', tests?.length || '') : p && error ? tr(error)
    : p && !p.runnable ? tr(p.reason) : p && !ready ? tr('Falta preparar este computador') : device !== 'on' ? '' : state.espera ? `${tr(state.espera)}…` : p ? tr('{0} rodando', p.name) : tr('iPhone ligado');
  $('status').title = $('status').textContent;
  $('status').classList.toggle('erro', !task && !!p && !!error);
  $('erro-inicio').hidden = !!p || !error; $('erro-inicio').textContent = tr(error ?? '');
  $('run').disabled = $('test').disabled = !!task || !p?.runnable || !ready;
  $('test').disabled ||= !p?.schemes?.length;
  $('stop').disabled = !task && device === 'off';
  $('power').disabled = !!task || !ready || device === 'starting';
  $('power').textContent = device === 'off' ? tr('Ligar iPhone') : tr('Desligar iPhone');
  $('power').title = device === 'off' ? tr('Ligar o iPhone sem abrir um app') : tr('Desligar o iPhone');
  $('so-iphone').disabled = $('power').disabled;
  $('aparelho').classList.toggle('tem-botao', hasButton(state.modelo)); $('aparelho').hidden = device !== 'on'; $('gravar').disabled = device !== 'on'; $('tamanhos').disabled = device !== 'on' || !p?.runnable || !!task;
  if (filming && device !== 'on') filming.stop();
  $('aparelho').style.setProperty('--r', devices.find(([id]) => id === (state.device === 'on' ? state.modelo : $('device').value))?.[2] ?? 0);
  $('aviso').textContent = device === 'on' ? '' : device === 'starting' ? tr('Ligando o iPhone…') : task === 'building' ? `${tr(state.stage ?? 'Compilando')}…`
    : !p ? '' : !p.runnable ? tr('Este tipo de projeto ainda não roda aqui.') : errors ? tr('Corrija os erros e execute de novo.') : p.live ? tr('Clique em Executar. A primeira vez leva alguns minutos. Depois, cada arquivo salvo aparece na hora.') : tr('Clique em Executar para abrir o app aqui.');
  handset.render(state);
  all('#controles button').forEach((b) => { b.disabled = device !== 'on'; }); preview?.show();
  named('bloquear', locked ? 'Desbloquear' : 'Bloquear');
  named('tema', night ? 'Claro' : 'Escuro');
  if (!p) return;
  $('nome').textContent = $('paleta-nome').textContent = p.name;
  if (panel !== shown) { shown = panel; document.body.classList.remove('sem-painel'); $('ver-painel').setAttribute('aria-pressed', true); }
  const warns = problems.length - errors; $('pe-problemas').textContent = [errors && (errors === 1 ? tr('1 erro') : tr('{0} erros', errors)), warns && (warns === 1 ? tr('1 aviso') : tr('{0} avisos', warns))].filter(Boolean).join(', ') || tr('Sem problemas'); $('pe-problemas').classList.toggle('erro', !!errors);
  all('.conteudo').forEach((c) => c.classList.toggle('atual', c.id === panel));
  all('[data-painel]').forEach((b) => b.classList.toggle('atual', b.dataset.painel === panel));
  $('n-problemas').textContent = problems.length || '';
  $('problemas').replaceChildren(...(problems.length ? [...problems].sort((a, b) => (a.kind > b.kind) - (a.kind < b.kind)).map((x) =>
    row(x.kind, x.kind === 'error' ? tr('Erro') : tr('Aviso'), x.message, `${x.name}:${x.line}`, x.file && (() => openFile(x.file, x.line, x.column)))) : [el('p', 'nada', tr('Nenhum problema.'))]));
  if (problems.length && helper()?.state === 'pronto') {
    const b = el('button', 'corrigir', tr('Corrigir com o {0}', helper().name)); b.disabled = ia.busy;
    b.onclick = attempt(async () => { document.body.classList.add('com-ia'); await askIa(tr('Corrija os problemas que aparecem agora e me diga o que era.')); });
    $('problemas').prepend(b);
  }
  $('n-testes').textContent = tests?.length ? `${tests.filter((t) => t.ok).length}/${tests.length}` : '';
  $('testes').replaceChildren(...(tests?.length ? tests.map((t) => row(t.ok ? 'passou' : 'falhou', t.ok ? tr('Passou') : tr('Falhou'), t.name, `${t.seconds.toFixed(2)} s`)) : [el('p', 'nada', task === 'testing' ? tr('Rodando os testes…') : tr('Os testes ainda não rodaram.'))]));
}
function renderHome() {
  $('recentes').hidden = !recent.length;
  $('recentes').querySelector('ul').replaceChildren(...recent.map((r) => {
    const li = el('li'), b = el('button'); b.append(el('b', '', r.name), el('span', '', r.dir)); b.onclick = attempt(() => open(r.dir)); li.append(b); return li;
  }));
}
const STEPS = { wsl: 'Ligando o WSL do Windows', linux: 'Baixando o Linux do NoMac', tools: 'Instalando o motor e o compilador Swift', react: 'Preparando Expo e React Native', flutter: 'Preparando o Flutter', itunes: 'Instalando o iTunes. Aceite a permissão do Windows' };
let checkedSetup = false, wasLoose;
function renderSetup() {
  const s = state.setup, on = !!s?.running;
  $('preparar').disabled = $('verificar').disabled = $('extras').disabled = on;
  $('parar-preparo').hidden = !on; $('relatar-preparo').hidden = !s?.error;
  $('preparar').textContent = s?.restart ? tr('Reiniciar agora') : s?.error ? tr('Tentar de novo') : tr('Instalar tudo');
  $('passo').hidden = !s || !!s.done;
  if (!s) return;
  $('passo').classList.toggle('erro', !!s.error);
  $('passo').textContent = setupText(s);
  if (on) checkedSetup = false;
  else if (!checkedSetup) { checkedSetup = true; attempt(doctor)(); }
}
function setupText(s) {
  const n = s.steps.indexOf(s.step) + 1;
  return s.error ? tr(s.error) : s.restart ? tr('O Windows precisa reiniciar para ligar o WSL. Salve seus trabalhos; o NoMac continua sozinho depois.')
    : `${tr('{0} de {1}', n, s.steps.length)}: ${tr(STEPS[s.step] ?? '')}${s.pct ? ` ${s.pct}%` : '…'}`;
}
let told = '';
const tell = attempt(async () => {
  const r = await api('report'); told = r.title;
  $('relato-que').value = ''; $('relato-dados').value = r.text; $('relato').querySelector('.erro').hidden = true; $('relato').showModal(); $('relato-que').focus();
});
$('relatar').onclick = $('relatar-preparo').onclick = tell; $('relato-fechar').onclick = () => $('relato').close();
$('relato-copiar').onclick = async () => { await navigator.clipboard.writeText(`${$('relato-que').value}\n\n${$('relato-dados').value}`.trim()); $('relato-copiar').textContent = tr('Copiado'); setTimeout(() => { $('relato-copiar').textContent = tr('Copiar'); }, 1500); };
$('relato').querySelector('form').onsubmit = async (e) => {
  e.preventDefault(); const say = $('relato').querySelector('.erro'), what = $('relato-que').value.trim();
  try { await api('report', { title: what.split('\n')[0].slice(0, 100) || told, what, text: $('relato-dados').value }); $('relato').close(); } catch (x) { say.textContent = tr(x.message); say.hidden = false; }
};
async function doctor() {
  const d = await api('doctor');
  ready = d.ready;
  $('ambiente').hidden = ready;
  $('doctor').replaceChildren(...d.items.map((i) => { const li = el('li'); li.append(el('b', '', tr(i.title)), el('span', i.ok ? '' : 'falta', tr(i.detail))); return li; }));
}

/* ---------- Assistente ---------- */
let ia = { busy: false, messages: [] }, helpers = [], who = 'claude', iaError = null;
const helper = () => helpers.find((h) => h.id === who);
// Texto com `código`, **negrito** e blocos ```; tudo montado como texto, nunca como HTML.
function rich(text) {
  const inline = (s) => { const p = el('p'); p.append(...s.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/).filter(Boolean).map((x) => (/^`.+`$/.test(x) ? el('code', '', x.slice(1, -1)) : /^\*\*.+\*\*$/.test(x) ? el('strong', '', x.slice(2, -2)) : document.createTextNode(x)))); return p; };
  return text.split(/```/).flatMap((part, i) => {
    if (i % 2) { const pre = el('pre'); pre.append(el('code', '', part.replace(/^[\w+-]*\n/, '').trimEnd())); return [pre]; }
    return part.trim().split(/\n{2,}/).filter(Boolean).map(inline);
  });
}
function talk(m, i) {
  const d = el('div', `fala ${m.from === 'voce' ? 'voce' : ''}`);
  if (m.from === 'voce') { d.append(el('p', '', m.text)); return d; }
  d.append(el('b', '', m.name), ...rich(m.text));
  if (m.step) d.append(el('p', 'passo', `${tr(m.step)}…`));
  if (m.error) d.append(el('p', 'erro', tr(m.error)));
  if (m.files?.length) {
    const box = el('div', 'mudou');
    box.append(el('span', '', m.undone ? tr('Mudanças desfeitas') : m.files.length === 1 ? tr('Mudou 1 arquivo') : tr('Mudou {0} arquivos', m.files.length)));
    if (!m.undone) {
      box.append(...m.files.slice(0, 12).map((f) => { const b = el('button', '', f.split('/').pop()); b.title = f; b.onclick = attempt(() => openFile(f)); return b; }));
      if (m.undo) { const u = el('button', '', tr('Desfazer')); u.disabled = ia.busy; u.onclick = iaTry(async () => { await saveAll(); const { files } = await api('assist/undo', { index: i }); await changedOutside(files); }); box.append(u); }
    }
    d.append(box);
  }
  return d;
}
const iaTry = (fn) => async (e) => { e?.preventDefault?.(); iaError = null; try { await fn(e); } catch (x) { iaError = x.message; } renderIa(); };
// Histórico: clicar reabre a conversa e dá para continuar de onde parou.
function chatRow(c) {
  const b = el('button', 'antiga'), t = el('b', '', c.title), w = new Date(c.when), now = new Date(), same = w.toDateString() === now.toDateString();
  t.title = c.title; b.append(t, el('small', '', same ? w.toLocaleTimeString(lang(), { timeStyle: 'short' }) : w.toLocaleDateString(lang(), { day: '2-digit', month: 'short', ...(w.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) })));
  if (c.id === ia.chat) b.setAttribute('aria-current', 'true');
  b.disabled = ia.busy && c.id !== ia.chat; b.onclick = iaTry(async () => { if (c.id !== ia.chat) await api('assist/chat', { id: c.id }); $('conversas').hidePopover(); requestAnimationFrame(() => { $('conversa').scrollTop = $('conversa').scrollHeight; }); }); return b;
}
let chatSearch = '', dropping = null;
function drawChats() {
  const box = $('conversas'), i = Object.assign(el('input'), { value: chatSearch, placeholder: tr('Buscar conversa'), spellcheck: false }), had = document.activeElement?.parentElement === box, list = el('div'), hit = (ia.chats ?? []).filter((c) => c.title.toLowerCase().includes(chatSearch.toLowerCase()));
  i.ariaLabel = tr('Buscar conversa'); i.oninput = () => { chatSearch = i.value; drawChats(); };
  list.append(...hit.map((c) => { const r = el('div', 'linha-antiga'), x = el('button', `tira${dropping === c.id ? ' certeza' : ''}`, dropping === c.id ? tr('Apagar?') : '×'); x.title = tr('Apagar esta conversa'); x.ariaLabel = `${x.title}: ${c.title}`; x.onclick = iaTry(async () => { if (dropping !== c.id) { dropping = c.id; return; } dropping = null; await api('assist/chat/drop', { id: c.id }); }); r.append(chatRow(c), x); return r; }), ...(hit.length ? [] : [el('p', 'fraco', tr('Nenhuma conversa.'))]));
  const at = box.querySelector('div')?.scrollTop ?? 0; box.replaceChildren(...((ia.chats?.length ?? 0) > 6 || chatSearch ? [i] : []), list); list.scrollTop = at; if (had && i.isConnected) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
}
function renderIa() {
  const box = $('conversa'), follow = box.scrollHeight - box.scrollTop - box.clientHeight < 60, h = helper(), off = h && h.state !== 'pronto';
  $('ver-ia').setAttribute('aria-pressed', document.body.classList.contains('com-ia'));
  document.querySelector('#ia .troca').replaceChildren(...helpers.map((x) => { const b = el('button', '', x.name); b.type = 'button'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', x.id === who); b.onclick = () => { who = x.id; iaError = null; renderIa(); }; return b; }));
  if (off) {
    box.replaceChildren(renderLogin(h));
  } else if (!ia.messages.length) {
    const d = el('div', 'sugestoes'); d.append(el('h2', '', tr('O que você quer mudar no app?')), ...['Explique o que esta tela faz', 'Deixe esta tela mais bonita, no estilo do iPhone', 'Crie uma tela nova e ligue ela no app'].map((s) => tr(s)).map((t) => { const b = el('button', '', t); b.onclick = () => { $('ia-texto').value = t; $('ia-texto').focus(); }; return b; }));
    if (ia.chats?.length) { d.append(el('h3', '', tr('Conversas anteriores')), ...ia.chats.slice(0, 5).map(chatRow)); if (ia.chats.length > 5) { const b = el('button', '', tr('Ver todas')); b.onclick = () => $('ia-historico').click(); d.append(b); } } box.replaceChildren(d);
  } else box.replaceChildren(...ia.messages.map(talk));
  if (follow) box.scrollTop = box.scrollHeight;
  $('ia-texto').placeholder = tr('Peça ao {0}', h?.name ?? tr('assistente'));
  $('ia-enviar').textContent = ia.busy ? tr('Parar') : tr('Enviar'); $('ia-enviar').classList.toggle('primario', !ia.busy); $('ia-enviar').disabled = !h || (off && !ia.busy);
  renderModels(); if (h?.state === 'pronto') loadModels(h.id).catch(() => {});
  $('ia-nova').disabled = !ia.messages.length; $('ia-historico').disabled = !ia.chats?.length; if ($('conversas').matches(':popover-open')) drawChats();
  $('ia-erro').hidden = !iaError; $('ia-erro').textContent = tr(iaError ?? '');
}
// Modelo e esforço: a lista vem do programa oficial e vale para a conta da pessoa. A escolha fica guardada por assistente.
const models = {}; let chosen = {};
const EFFORT = { minimal: 'Mínimo', low: 'Baixo', medium: 'Médio', high: 'Alto', xhigh: 'Extra', max: 'Máx', ultra: 'Ultra' };
function pickNow() {
  const list = models[who] ?? [], want = chosen[who] ?? {}, m = list.find((x) => x.model === (want.model ?? null)) ?? list.find((x) => !x.model) ?? list[0];
  return m && { m, effort: m.efforts.includes(want.effort) ? want.effort : m.efforts.includes(m.best) ? m.best : null };
}
async function loadModels(id) { if (models[id]) return; models[id] = []; try { models[id] = (await api('assist/models', { who: id })).items; } finally { if (!models[id].length) delete models[id]; } renderModels(); }
// A engrenagem ao lado de Claude e Codex: modelo, esforço e conta de quem está escolhido.
function renderModels() {
  const h = helper(), b = $('ia-ajustes'), box = $('modelos'), now = pickNow(); b.hidden = h?.state !== 'pronto';
  if (b.hidden) { if (box.matches(':popover-open')) box.hidePopover(); return; }
  b.title = [now?.m.name, now?.effort && tr(EFFORT[now.effort])].filter(Boolean).join(' · ') || tr('Modelo, esforço e conta');
  const item = (text, on, go, note, cls) => { const x = el('button', '', text); x.type = 'button'; if (on !== null) { x.setAttribute('role', 'radio'); x.setAttribute('aria-checked', on); } if (note) x.append(el('small', cls, note)); x.onclick = go; return x; };
  const group = (label, ...kids) => { const g = el('div'); g.setAttribute('role', 'radiogroup'); g.setAttribute('aria-label', label); g.append(...kids); return g; }, parts = [];
  if (now) {
    const choose = (c) => iaTry(async () => { const id = who, next = { model: now.m.model, effort: now.effort, ...c }; await api('assist/model', { who: id, model: next.model ?? undefined, effort: next.effort ?? undefined }); chosen[id] = next; });
    const row = (m) => item(m.name, m === now.m, choose({ model: m.model }), !m.model && tr('Padrão')), list = models[who], more = list.filter((m) => m.more), rest = el('details');
    rest.open = more.includes(now.m) || (box.dataset.who === who && !!box.querySelector('details')?.open); rest.append(el('summary', '', tr('Mais modelos')), ...more.map(row));
    parts.push(el('h3', '', tr('Modelo')), group(tr('Modelo'), ...list.filter((m) => !m.more).map(row), ...(more.length ? [rest] : [])));
    if (now.m.efforts.length) parts.push(el('h3', '', tr('Esforço')), el('p', '', tr('Mais esforço dá respostas mais completas, mas demora mais e gasta seu limite mais rápido.')),
      group(tr('Esforço'), ...now.m.efforts.map((e) => item(tr(EFFORT[e]), e === now.effort, choose({ effort: e }), e === now.m.best ? tr('Recomendado') : /^(max|ultra)$/.test(e) ? tr('Gasta muito mais') : '', e === now.m.best ? '' : 'gasta'))));
  }
  const leave = (next) => leaveIa(h, next);
  const account = el('div', 'conta'); account.append(el('h3', '', tr('Conta do {0}', h.name)), el('p', '', [h.email, h.plan].filter(Boolean).join(' · ') || tr('Conta ligada.')), item(tr('Trocar de conta'), null, leave(true)), item(tr('Sair da conta'), null, leave(false)));
  box.dataset.who = who; box.replaceChildren(...parts, account);
}
$('modelos').addEventListener('toggle', (e) => { if (e.newState !== 'open') return; const r = $('ia-ajustes').getBoundingClientRect(), p = $('modelos'); p.style.left = `${Math.max(8, Math.min(r.left, innerWidth - 298))}px`; p.style.top = `${r.bottom + 6}px`; p.style.maxHeight = `${innerHeight - r.bottom - 18}px`; });
const leaveIa = (h, next) => iaTry(async () => { if (!confirm(tr('Sair da conta do {0}? É a mesma do VS Code e do terminal: lá também vai sair.', h.name))) return; $('modelos').hidePopover(); await api('assist/logout', { who: h.id }); delete models[h.id]; await loadHelpers(true); if (next) await api('assist/login', { who: h.id }); });
// Entrar na conta: pelo navegador, como no VS Code, ou pelo terminal. O programa oficial faz o login; aqui só aparece o andamento.
let login = null, watching = 0;
function renderLogin(h) {
  const d = el('div', 'sugestoes entrar'), missing = h.state === 'ausente', mine = login?.who === h.id ? login : null;
  const button = (text, fn, cls = '') => { const b = el('button', cls, text); b.type = 'button'; b.onclick = iaTry(fn); return b; };
  const terminal = async () => { await api('assist/login', { who: h.id, terminal: true }); watch(); };
  if (missing) d.append(el('h2', '', tr('O {0} não está neste computador', h.name)), el('p', '', tr('Abre um terminal e instala o programa oficial. Quando terminar, o NoMac percebe sozinho.')), button(tr('Instalar o {0}', h.name), terminal, 'primario'));
  else if (!mine) d.append(el('h2', '', tr('Entre na sua conta do {0}', h.name)), el('p', '', h.id === 'claude' ? tr('Abre a página da Anthropic no seu navegador: entre com Google, e-mail ou a conta da empresa. O NoMac não vê sua senha.') : tr('Abre a página da OpenAI no seu navegador: entre com Google, e-mail ou a conta da empresa. O NoMac não vê sua senha.')),
    button(tr('Entrar pelo navegador'), () => api('assist/login', { who: h.id }), 'primario'), button(tr('Entrar pelo terminal'), terminal));
  else {
    d.append(el('h2', '', mine.step === 'conferindo' ? tr('Conferindo…') : mine.step === 'esperando' ? tr('Termine o login no navegador') : tr('Abrindo o navegador…')), el('p', '', tr('Quando terminar lá, volte: o NoMac continua sozinho.')));
    if (mine.code && mine.step === 'esperando') {
      const f = el('form'), i = el('input'); i.placeholder = tr('A página mostrou um código? Cole aqui'); i.setAttribute('aria-label', i.placeholder); i.autocomplete = 'off'; i.spellcheck = false;
      f.append(i, el('button', '', tr('Usar'))); f.onsubmit = iaTry(() => api('assist/code', { code: i.value })); d.append(f);
    }
    if (mine.link) d.append(button(tr('O navegador não abriu? Abrir a página'), () => api('assist/browser', {})));
    d.append(button(tr('Cancelar'), () => api('assist/cancel', {})));
  }
  return d;
}
// Instalou ou entrou pelo terminal: confere de tempos em tempos até a conta aparecer.
function watch() { clearInterval(watching); const until = Date.now() + 10 * 60_000; watching = setInterval(async () => { if (Date.now() > until || helper()?.state === 'pronto') return clearInterval(watching); if (!$('ia-form').contains(document.activeElement)) await loadHelpers(true).catch(() => {}); }, 5000); }
addEventListener('focus', () => { if (helpers.length && helper()?.state !== 'pronto' && !login) loadHelpers(true).catch(() => {}); });
async function loadHelpers(stay) { ({ items: helpers, login } = await api('assist')); if (stay === true) return renderIa(); if (helper()?.state !== 'pronto') who = helpers.find((h) => h.state === 'pronto')?.id ?? who; renderIa(); }
async function askIa(text) {
  if (!text.trim()) return;
  await saveAll();
  const now = pickNow();
  await api('assist/ask', { who, model: now?.m.model ?? undefined, effort: now?.effort ?? undefined, text, edit: $('ia-edita').checked, lang: lang(), file: current ?? undefined });
}
// Arquivos mudados pelo assistente: recarrega as abas abertas e, com o iPhone ligado, mostra o resultado.
async function changedOutside(files) {
  for (const path of files) {
    const t = tabs.get(path);
    if (!t || dirty(t)) continue;
    const f = await api('read', { path }).catch(() => null);
    if (!f) { closeFile(path); continue; }
    t.model.setValue(f.text); t.version = f.version; t.saved = t.model.getAlternativeVersionId();
  }
  api('ide/changed', { files }).catch(() => {});
  await loadTree(); renderTabs(); marks(); checkPublish();
  if (state.device === 'on' && $('ao-salvar').checked && !$('run').disabled && needsRun(files)) await run();
}
$('ia-form').onsubmit = iaTry(async () => { if (ia.busy) return api('assist/stop', {}); const t = $('ia-texto').value; await askIa(t); $('ia-texto').value = ''; });
$('ia-texto').onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!ia.busy && !$('ia-enviar').disabled) $('ia-form').requestSubmit(); } };
$('conversas').addEventListener('beforetoggle', (e) => { if (e.newState === 'open') { chatSearch = ''; dropping = null; drawChats(); const r = $('ia-historico').getBoundingClientRect(), p = $('conversas'); p.style.left = `${Math.max(8, Math.min(r.right - 320, innerWidth - 328))}px`; p.style.top = `${r.bottom + 6}px`; } });
$('ia-nova').onclick = iaTry(() => api('assist/reset', {}));
const applyLang = (l) => { setLang(l); document.documentElement.lang = l === 'pt' ? 'pt-BR' : l; localize(document.body); $('lingua').value = l; $('pe-lingua').textContent = LANGS.find(([id]) => id === l)[1]; $('versao').textContent = tr('Versão {0}', $('versao').dataset.v ?? ''); };
$('lingua').replaceChildren(...LANGS.map(([id, name]) => { return new Option(name, id); }));
$('lingua').onchange = attempt(async () => { applyLang($('lingua').value); renderIa(); await api('lang', { lang: lang() }); await doctor(); if (state.device !== 'off') notice = 'O idioma do iPhone muda na próxima vez que ele ligar.'; });
const toggleIa = () => { document.body.classList.toggle('com-ia'); renderIa(); };
$('ver-ia').onclick = toggleIa; document.body.classList.add('com-ia');

/* ---------- Temas ---------- */
function renderThemes() {
  const card = (id, name, spec, mine) => {
    const d = el('div', 'tema'), b = el('button'), mini = el('div', 'mini');
    mini.style.cssText = css(spec); mini.append(el('i'), el('i'), el('i'), el('i')); b.style.setProperty('--marca', 'var(--acao)');
    b.type = 'button'; b.setAttribute('aria-pressed', themeId === id); b.append(mini, el('span', '', name)); d.append(b);
    b.onclick = attempt(async () => { await api('theme', { id }); themeId = id; theme(); all('.tema>button:first-child').forEach((x) => x.setAttribute('aria-pressed', x === b)); });
    if (mine) { const x = el('button', 'apagar', '×'); x.type = 'button'; x.title = tr('Apagar este tema'); x.onclick = attempt(async () => { ({ theme: themeId, themes: myThemes } = await api('theme/delete', { id })); theme(); renderThemes(); }); d.append(x); }
    return d;
  };
  document.querySelector('#temas .grade').replaceChildren(card('auto', tr('Igual ao Windows'), pick('auto', [], dark.matches)), ...myThemes.map((t) => card(t.id, t.name, t, true)), ...THEMES.map((t) => card(t.id, tr(t.name), t)));
}
function renderIcons() {
  const sample = [['src', true, true], ['assets', true], ['App.swift'], ['index.ts']];
  $('icones').replaceChildren(...ICONS.map(([id, name]) => {
    const b = el('button'), box = el('div', 'amostra');
    box.append(...sample.map(([n, dir, open], i) => { const r = el('div', '', n); r.style.paddingLeft = i > 1 ? '14px' : '0'; r.prepend(icon(id, n, { dir, open }) ?? ''); return r; }));
    b.type = 'button'; b.setAttribute('aria-pressed', icons === id); b.append(box, el('span', '', tr(name)));
    b.onclick = attempt(async () => { await loadIcons(id); await api('icons', { id }); icons = id; renderIcons(); renderTree(); renderTabs(); });
    return b;
  }));
}
const inventor = () => [helper(), ...helpers].find((h) => h?.state === 'pronto');
const showLooks = () => { renderThemes(); renderIcons(); Promise.all(ICONS.map(([id]) => loadIcons(id))).then(renderIcons); const h = inventor(); $('tema-criar').disabled = !h; $('tema-estado').className = ''; $('tema-estado').textContent = h ? tr('Quem cria é o {0}, com a sua conta.', h.name) : tr('Entre no Claude ou no Codex, no Assistente, para criar temas.'); };
$('criar-tema').onsubmit = async (e) => {
  e.preventDefault();
  const h = inventor(), say = $('tema-estado'), go = $('tema-criar');
  if (!h || go.disabled) return;
  go.disabled = true; say.className = ''; say.textContent = tr('Criando o tema…');
  try {
    ({ theme: themeId, themes: myThemes } = await api('theme/new', { who: h.id, text: $('tema-texto').value }));
    theme(); renderThemes(); document.querySelector('#temas .grade').scrollTop = 0; $('tema-texto').value = ''; say.textContent = tr('Pronto: {0}.', myThemes[0].name);
  } catch (x) { say.className = 'erro'; say.textContent = tr(x.message); }
  go.disabled = false;
};

/* ---------- Ações ---------- */
function ask(title, button, fields, submit) {
  const d = $('dialogo'), error = d.querySelector('.erro');
  d.querySelector('h2').textContent = title; d.querySelector('.primario').textContent = button; error.hidden = true;
  const inputs = fields.map(([label, value, placeholder, choices]) => { const l = el('label', '', label), i = el(choices ? 'select' : 'input'); if (choices) i.append(...choices.map((c) => new Option(c || tr('Pasta do projeto'), c))); i.value = value ?? ''; i.placeholder = placeholder ?? ''; l.append(i); return [l, i]; });
  d.querySelector('.campos').replaceChildren(...inputs.map(([l]) => l));
  d.querySelector('form').onsubmit = async (e) => {
    if (e.submitter?.value !== 'ok') return;
    e.preventDefault();
    e.submitter.disabled = true;
    try { await submit(...inputs.map(([, i]) => i.value.trim())); d.close(); } catch (x) { error.textContent = tr(x.message); error.hidden = false; }
    e.submitter.disabled = false;
  };
  d.showModal();
}
const unsaved = () => [...tabs.values()].some(dirty);
const open = async (dir) => { if (unsaved() && !confirm(tr('Há arquivos sem salvar. Abrir outro projeto mesmo assim?'))) return; await api('open', { dir }); await enterProject(); };
const choices = () => ({ device: $('device').value, scheme: $('scheme').value || undefined });
const run = async () => { await saveAll(); preview?.toggle(false); locked = night = false; await api('run', choices()); };
const test = async () => { await saveAll(); await api('test', choices()); panel = 'testes'; };
all('.abrir').forEach((b) => { b.onclick = attempt(async () => { const { dir } = await api('pick', { title: tr('Escolha a pasta do projeto') }); if (dir) await open(dir); }); });
const newApp = createNewApp({ api, tr, el, done: enterProject, leave: () => !unsaved() || confirm(tr('Há arquivos sem salvar. Abrir outro projeto mesmo assim?')), progress: () => (state.setup ? setupText(state.setup) : null) });
$('novo').onclick = newApp.show;
const filesUi = createFiles({ api, tr, el, icon: (name) => icon(icons, name), ask, attempt, tabs, dirty, tree: () => tree, current: () => current, editor, openFile, dropTab: (p) => closeFile(p, true), saveAll, loadTree, changed: changedOutside, onSide: (m) => { showSide(); git?.side(m); } });
git = createGit({ monaco, api, tr, el, icon: (name) => icon(icons, name), ask, attempt, saveAll, openFile, who: () => who, langOf: (p) => LANG[p.split('.').pop()] ?? 'plaintext', reload: () => changedOutside([...tabs.keys()]) });
// Barra de ícones: clicar no que já está aberto esconde a lateral, como no VS Code.
const toggle = (cls, id) => { const off = document.body.classList.toggle(cls); $(id).setAttribute('aria-pressed', !off); };
const showSide = () => { document.body.classList.remove('sem-lado'); $('ver-lado').setAttribute('aria-pressed', true); };
for (const id of ['ver-arquivos', 'ver-busca', 'ver-git']) $(id).addEventListener('click', (e) => { if (e.isTrusted && $(id).getAttribute('aria-checked') === 'true') { e.stopImmediatePropagation(); toggle('sem-lado', 'ver-lado'); } }, true);
$('ver-lado').onclick = () => toggle('sem-lado', 'ver-lado'); $('ver-painel').onclick = () => toggle('sem-painel', 'ver-painel');
$('paleta').onclick = () => filesUi.openQuick(); $('pe-ramo').onclick = () => $('ver-git').click();
$('pe-problemas').onclick = () => { shown = null; show('problemas'); };
editor.onDidChangeCursorPosition(({ position: c }) => { $('pe-linha').textContent = tr('Linha {0}, coluna {1}', c.lineNumber, c.column); }); editor.onDidChangeModel(() => { if (!editor.getModel()) $('pe-linha').textContent = ''; });
const prefs = createPrefs({ api, tr, el, box: $('prefs'), helpers: () => helpers, leave: (h) => leaveIa(h)(), renderLogin, reload: () => loadHelpers(true), opened: showLooks, changed: () => cable.again() });
const loja = createListing({ api, tr, el, box: $('loja'), lang, helper: inventor, live: () => state.device === 'on', still, tap: (x, y) => send(`tap ${Math.round(x * screen.width / 2)} ${Math.round(y * screen.height / 2)}`), project: () => state.project?.name ?? 'App', accounts: () => prefs.open('contas') });
$('abrir-prefs').onclick = () => prefs.open(); $('pe-lingua').onclick = () => prefs.open('geral');
$('novo-arquivo').onclick = () => {
  const { live, name } = state.project, base = current?.includes('/') ? current.slice(0, current.lastIndexOf('/') + 1) : live ? '' : `${name}/`;
  ask(tr('Novo arquivo'), tr('Criar'), [[tr('Caminho no projeto'), `${base}${live ? 'NovaTela.js' : 'NovaView.swift'}`]], async (path) => { await api('create', { path }); await loadTree(); await openFile(path); });
};
click('pasta', () => api('reveal', {}));
click('run', run); click('test', test); click('stop', () => api('stop', {}));
const power = async () => { locked = night = false; await (state.device === 'off' ? api('power', choices()) : api('stop', {})); };
for (const b of [$('terminal-liga'), $('pref-liga')]) b.onchange = attempt(async () => { const on = b.checked; b.disabled = true; try { await api('terminal/path', { on }); $('terminal-nota').hidden = !on; $('terminal-liga').checked = $('pref-liga').checked = on; } catch (e) { b.checked = !on; throw e; } finally { b.disabled = false; } });
click('soltar', () => api('solto', { on: !state.solto })); click('power', power); click('so-iphone', power);
click('preparar', () => (state.setup?.restart ? api('restart', {}) : api('prepare', { react: $('quer-react').checked, flutter: $('quer-flutter').checked, itunes: $('quer-itunes').checked }))); click('parar-preparo', () => api('prepare/stop', {})); click('verificar', doctor);
$('device').onchange = () => { render(); preview.refresh(); };
// Com edição ao vivo, o app aberto já recebe o arquivo salvo; só a parte nativa pede nova compilação.
const needsRun = (paths) => paths.length > 0 && (!state.project.live || state.device !== 'on' || paths.some((p) => /^(package\.json|app\.json|app\.config\.\w+|pubspec\.yaml|ios\/.*)$/.test(p)));
addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === ',') { e.preventDefault(); return prefs.open(); }
  if (!(e.ctrlKey || e.metaKey) || !state.project) return;
  if (e.shiftKey && e.key.toLowerCase() === 'f') { e.preventDefault(); e.stopPropagation(); return filesUi.openSearch(); }
  const act = { p: () => filesUi.openQuick(), s: async () => { if (needsRun(await saveAll()) && $('ao-salvar').checked && !$('run').disabled && !preview.on) await run(); }, r: () => !$('run').disabled && run(), u: () => !$('test').disabled && test(), i: toggleIa, b: () => $('ver-lado').click(), j: () => $('ver-painel').click(), '.': () => api('stop', {}) }[e.key.toLowerCase()];
  if (act) { e.preventDefault(); e.stopPropagation(); attempt(act)(); }
}, true);
addEventListener('beforeunload', (e) => { if (unsaved()) e.preventDefault(); });
window.nomacUnsaved = unsaved;
const askAssistant = async (text) => { document.body.classList.add('com-ia'); renderIa(); await askIa(text); };
const perf = createPerf({ api, tr, el, attempt, state: () => state, openFile, ask: attempt(askAssistant) });
const simulator = createSimulator({ api, tr, el, attempt, state: () => state, openFile, showPanel: show, askAssistant });
createSettings({ api, tr, el, attempt, saveAll, busy: () => !!state.task, done: async (list) => { await changedOutside(list); git?.stale(); }, notify: (t) => { notice = t; render(); } });
preview = createPreview({ api, tr, el, attempt, state: () => state, editor, monaco, current: () => current, choices, radius: () => devices.find(([id]) => id === $('device').value)?.[2] ?? 0, saveAll, openFile, render });
const debug = createDebugger({ monaco, editor, api, tr, el, attempt, ask, state: () => state, current: () => current, pathOf: (m) => paths.get(m), openFile, showPanel: show });

attempt(async () => {
  const init = await api('init'); if (init.lateral) side(init.lateral);
  ({ state, devices, recent, theme: themeId, themes: myThemes, icons } = init); await loadIcons(icons); theme();
  $('device').replaceChildren(...devices.map(([id, name]) => new Option(name, id))); $('device').value = init.device;
  $('terminal').hidden = init.terminal === undefined; $('pref-terminal').hidden = init.terminal === undefined; $('terminal-liga').checked = $('pref-liga').checked = !!init.terminal; $('versao').dataset.v = init.version ?? '';
  applyLang(init.lang ?? guess(navigator.language));
  if (!init.lang) await api('lang', { lang: lang() });
  init.log.forEach(addLog); ia = init.assist; chosen = init.ia;
  new EventSource(`/api/events?token=${token}`).onmessage = ({ data }) => {
    const e = JSON.parse(data);
    if (e.type === 'log') return addLog(e.text);
    if (e.type === 'ide') { if (tabs.has(e.path)) ide.event(e); return; }
    if (e.type === 'cabo') return cable.step(e);
    if (e.type === 'github') return prefs.event(e);
    if (e.type === 'clear') { $('registro').textContent = ''; return; }
    if (e.type === 'login') { login = e.login; delete models[e.who]; if (e.error) iaError = e.error; else if (e.login || e.ok) iaError = null; renderIa(); prefs.draw(); if (e.ok) loadHelpers(true).then(prefs.draw, () => {}); return; }
    if (e.type === 'assist') {
      const was = ia; ia = e; renderIa();
      if (was.busy !== ia.busy) renderPublish();
      if (was.busy && !ia.busy) { if (/^Entre na sua conta/.test(ia.messages.at(-1)?.error ?? '')) loadHelpers(true).catch(() => {}); render(); const last = ia.messages.at(-1); if (last?.files?.length) attempt(() => changedOutside(last.files))(); }
      return;
    }
    const before = state;
    state = e.state;
    // outro projeto aberto pelo terminal (npx expo start)
    if (state.project && state.project.dir !== before.project?.dir && state.origem === 'terminal') { attempt(async () => { ({ recent } = await api('init')); await enterProject(); })(); }
    if (state.modelo && state.modelo !== before.modelo) $('device').value = state.modelo;
    newApp.setup(state.setup);
    if (before.problems.length !== state.problems.length) marks();
    debug.update(); simulator.update(); perf.update();
    if (before.task && !state.task) { preview.refresh(); ide.again(); marks(); if (before.task === 'building' && state.problems.some((p) => p.kind === 'error')) panel = 'problemas'; else if (state.error && !state.problems.length && before.task === 'building') panel = 'registro'; }
    render();
  };
  readScreen();
  api('news').then(({ version: v }) => { if (!v) return; $('baixar-nova').textContent = tr('NoMac {0} disponível', v); $('baixar-nova').title = tr('Abrir a página para baixar'); $('novidade').hidden = false; $('baixar-nova').onclick = () => api('news', {}); $('esconder-nova').onclick = () => { $('novidade').hidden = true; api('news', { hide: v }); }; }, () => {});
  renderHome(); render();
  if (state.project) await enterProject();
  renderIa();
  await Promise.all([doctor(), loadHelpers()]);
  // o Windows reiniciou no meio da preparação: continua com o que já tinha sido escolhido
  if (init.setup && !state.setup) { $('quer-react').checked = init.setup.react; $('quer-flutter').checked = init.setup.flutter; $('quer-itunes').checked = !!init.setup.itunes; await api('prepare', init.setup); }
})();
