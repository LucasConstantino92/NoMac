import { spawn } from 'node:child_process';
import { capture, start } from './exec.js';
import { MOTOR_DIR, wslArgs } from './isim.js';

const LANG = { swift: 'swift', dart: 'dart', ts: 'typescript', tsx: 'typescriptreact', js: 'javascript', jsx: 'javascriptreact' };
const OWN = { xcode: ['swift'], flutter: ['dart'], expo: ['ts', 'tsx', 'js', 'jsx'], 'react-native': ['ts', 'tsx', 'js', 'jsx'] };
const ext = (p) => String(p).split('.').pop();
const REQUESTS = { completion: 'completion', hover: 'hover', definition: 'definition', references: 'references', signature: 'signatureHelp', symbols: 'documentSymbol', actions: 'codeAction', format: 'formatting', rename: 'rename' };
const CAPABILITIES = {
  textDocument: { completion: { completionItem: { snippetSupport: true, documentationFormat: ['plaintext'] } }, hover: { contentFormat: ['markdown'] }, publishDiagnostics: { codeActionsInline: true }, signatureHelp: {},
    codeAction: { codeActionLiteralSupport: { codeActionKind: { valueSet: ['quickfix'] } } }, documentSymbol: { hierarchicalDocumentSymbolSupport: true }, rename: {}, synchronization: { didSave: true } },
  workspace: { didChangeWatchedFiles: { dynamicRegistration: true } },
};

// Blocos "Content-Length: N" do protocolo LSP, mesmo picados.
export function messageReader(onMessage) {
  let buf = Buffer.alloc(0);
  return (d) => {
    buf = Buffer.concat([buf, d]);
    for (;;) {
      const cut = buf.indexOf('\r\n\r\n');
      if (cut < 0) return;
      const size = +/content-length: *(\d+)/i.exec(buf.subarray(0, cut).toString())?.[1];
      if (buf.length < cut + 4 + size) return;
      const text = buf.subarray(cut + 4, cut + 4 + size).toString();
      buf = buf.subarray(cut + 4 + size);
      onMessage(JSON.parse(text));
    }
  };
}

// Inteligência do editor: conversa com o serviço oficial de cada linguagem (sourcekit-lsp, Dart, TypeScript), que roda no Linux.
// A janela só conhece caminhos do projeto ("Views/Tela.swift"); a tradução de endereços fica aqui.
export class Ide {
  constructor(session, { open = (args) => spawn('wsl.exe', wslArgs(args, MOTOR_DIR), { windowsHide: true, env: { ...process.env, WSL_UTF8: '1' } }), run = start } = {}) {
    Object.assign(this, { session, open, run, project: null, server: null, falls: 0 });
    session.typing = new Map();      // problemas de agora, por arquivo; o assistente também os lê
    let before = null, task = null;
    session.on('event', (e) => {
      if (e.type !== 'state') return;
      const { project } = e.state;
      if (project !== before) { before = project; this.stop(); this.falls = 0; this.project = project; }
      // a primeira compilação baixa as bibliotecas que o serviço precisa conhecer
      else if (task === 'building' && !e.state.task && this.server?.waiting) this.stop();
      task = e.state.task;
    });
  }
  handles(file) { return !!OWN[this.project?.kind]?.includes(ext(file)); }
  args(what) {
    const { dir, kind, container, schemes } = this.project;
    const build = kind === 'xcode' ? [container.endsWith('.xcworkspace') ? '-workspace' : '-project', container, ...(schemes?.length ? ['-scheme', schemes[0]] : [])] : [];
    return ['bash', 'ide/ide.sh', ...(what === 'indice' ? ['indice', dir, kind === 'xcode' ? 'swift' : kind] : [kind === 'xcode' ? 'swift' : kind, dir]), ...build];
  }
  start() {
    if (this.server) return this.server.ready;
    if (this.falls >= 3) return Promise.resolve(false);
    const child = this.open(this.args('abrir'));
    const s = this.server = { child, calls: new Map(), docs: new Map(), files: new Set(), next: 0, root: null, cache: null, waiting: false, stale: true, wrong: new Set() };
    s.send = (m) => { if (child.stdin.writable) { const b = Buffer.from(JSON.stringify({ jsonrpc: '2.0', ...m })); child.stdin.write(Buffer.concat([Buffer.from(`Content-Length: ${b.length}\r\n\r\n`), b])); } };
    s.ask = (method, params, ms = 15000) => new Promise((resolve) => {
      const id = ++s.next, timer = setTimeout(() => { s.calls.delete(id); s.send({ method: '$/cancelRequest', params: { id } }); resolve(null); }, ms);
      s.calls.set(id, (r) => { clearTimeout(timer); s.calls.delete(id); resolve(r); });
      s.send({ id, method, params });
    });
    child.stdin.on('error', () => {});
    child.stdout.on('data', messageReader((m) => {
      if (m.method && m.id !== undefined) return s.send({ id: m.id, result: m.method === 'workspace/configuration' ? (m.params?.items ?? []).map(() => null) : null });
      if (m.method === 'textDocument/publishDiagnostics') return this.diagnostics(s, m.params);
      if (m.id !== undefined) s.calls.get(m.id)?.(m.result ?? null);
    }));
    s.ready = new Promise((resolve) => {
      let rest = '';
      child.stderr.on('data', (d) => {
        const lines = (rest + d).split(/\r?\n/); rest = lines.pop();
        for (const l of lines) {
          if (l.startsWith('ARQUIVO:')) s.files.add(l.slice(8));
          else if (l === 'ESPERA') s.waiting = true;
          else if (l.startsWith('RAIZ:')) s.root = l.slice(5);
          else if (l.startsWith('PASTA:')) {
            s.cache = l.slice(6);
            const at = `file://${encodeURI(this.project?.kind === 'xcode' ? s.cache : s.root)}`;
            s.ask('initialize', { processId: null, rootUri: at, workspaceFolders: [{ uri: at, name: 'app' }], capabilities: CAPABILITIES }, 60000)
              .then((r) => { s.pull = !!r?.capabilities?.diagnosticProvider && this.project?.kind !== 'xcode'; if (r) s.send({ method: 'initialized', params: {} }); resolve(!!r && this.server === s); if (r && this.server === s) this.saved(); });
          }
        }
      });
      const ended = () => {
        for (const done of [...s.calls.values()]) done(null);
        resolve(false);
        if (this.server === s && !s.waiting) { this.server = null; this.falls += 1; }
      };
      child.on('error', ended); child.on('close', ended);
    });
    return s.ready;
  }
  stop() {
    clearTimeout(this.timer);
    const s = this.server;
    this.server = null; this.session.typing = new Map();
    if (!s) return;
    s.send({ id: ++s.next, method: 'shutdown' }); s.send({ method: 'exit' }); s.child.stdin.end();
    setTimeout(() => s.child.kill(), 1500).unref();
  }
  uri(s, file) { return `file://${s.root}/${file}`.split('/').map((p, i) => (i < 3 ? p : encodeURIComponent(p))).join('/'); }
  file(s, uri) {
    const full = decodeURIComponent(String(uri).replace(/^file:\/\//, ''));
    return full.startsWith(`${s.root}/`) ? full.slice(s.root.length + 1) : null;
  }
  // Mantém no serviço o texto que está na tela, ainda sem salvar.
  sync(s, file, text) {
    const doc = s.docs.get(file), uri = this.uri(s, file);
    if (!doc) { s.docs.set(file, { version: 1, text }); s.send({ method: 'textDocument/didOpen', params: { textDocument: { uri, languageId: LANG[ext(file)], version: 1, text } } }); }
    else if (doc.text !== text) { doc.version += 1; doc.text = text; s.send({ method: 'textDocument/didChange', params: { textDocument: { uri, version: doc.version }, contentChanges: [{ text }] } }); }
    else return;
    if (s.pull) { clearTimeout(this.pulling); this.pulling = setTimeout(() => this.pull(s), 250); }
  }
  // O serviço do TypeScript só diz os erros quando alguém pergunta.
  async pull(s) {
    for (const file of s.docs.keys()) {
      const uri = this.uri(s, file), r = await s.ask('textDocument/diagnostic', { textDocument: { uri } });
      if (r?.items) this.diagnostics(s, { uri, diagnostics: r.items });
    }
  }
  async change({ path: file, text }) {
    if (!this.handles(file) || typeof text !== 'string' || !await this.start()) return { on: false };
    this.sync(this.server, file, text);
    return { on: true };
  }
  close({ path: file }) {
    const s = this.server;
    this.session.typing?.delete(file);
    if (s?.docs.delete(file)) s.send({ method: 'textDocument/didClose', params: { textDocument: { uri: this.uri(s, file) } } });
    return {};
  }
  async ask({ what, path: file, text, line = 0, character = 0, ...more }) {
    const method = Object.hasOwn(REQUESTS, what) && REQUESTS[what];
    if (!method) throw new Error('Pedido desconhecido.');
    if (!(await this.change({ path: file, text })).on) return null;
    const s = this.server, textDocument = { uri: this.uri(s, file) }, position = { line, character };
    let params = { textDocument, position };
    if (what === 'references') params.context = { includeDeclaration: true };
    if (what === 'symbols') params = { textDocument };
    if (what === 'actions') params = { textDocument, range: more.range, context: { diagnostics: more.diagnostics ?? [], only: ['quickfix'] } };
    if (what === 'format') params = { textDocument, options: { tabSize: +more.tabSize || 4, insertSpaces: true } };
    if (what === 'rename') {
      if (!/^[\p{L}_$][\p{L}\p{N}_$]*$/u.test(more.newName ?? '')) throw new Error('Use um nome só com letras, números e _.');
      if (this.indexing || s.stale) await this.index();
      // a partir da declaração: em "Tela(...)" (Swift) ou no import (TypeScript) o serviço mudaria só este arquivo. O Dart já muda tudo.
      const home = this.project.kind === 'flutter' ? [] : [await s.ask('textDocument/definition', params)].flat().filter(Boolean);
      const at = home.length === 1 && (home[0].targetUri ?? home[0].uri), spot = home[0]?.targetSelectionRange ?? home[0]?.range;
      if (at && !this.file(s, at)) throw new Error('Este nome não é do seu projeto.');
      if (at) {
        if (!s.docs.has(this.file(s, at))) this.sync(s, this.file(s, at), await more.read(this.file(s, at)));
        params = { textDocument: { uri: at }, position: spot.start };
      }
      params.newName = more.newName;
    }
    const r = await s.ask(`textDocument/${method}`, params, what === 'rename' ? 30000 : 8000);
    if (what === 'definition' || what === 'references') {
      return [r].flat().filter(Boolean).map((l) => ({ path: this.file(s, l.targetUri ?? l.uri), range: l.targetSelectionRange ?? l.range })).filter((l) => l.path);
    }
    if (what === 'rename') return this.edits(s, r);
    if (what === 'actions') return (r ?? []).filter((a) => a.edit).map((a) => ({ title: a.title, edits: this.edits(s, a.edit) }));
    return r;
  }
  edits(s, e) {
    const all = [...Object.entries(e?.changes ?? {}), ...(e?.documentChanges ?? []).filter((d) => d.edits).map((d) => [d.textDocument.uri, d.edits])];
    return all.map(([uri, edits]) => ({ path: this.file(s, uri), edits: edits.map(({ range, newText }) => ({ range, newText })) })).filter((x) => x.path);
  }
  diagnostics(s, { uri, diagnostics }) {
    const file = this.file(s, uri);
    if (this.server !== s || !file || !s.docs.has(file)) return;
    // um arquivo de teste, por exemplo, não faz parte do app: o serviço não sabe como ele é compilado
    const known = this.project.kind !== 'xcode' || s.files.has(`${s.root}/${file}`);
    const items = known ? diagnostics.filter((d) => d.severity <= 2).map((d) => ({ kind: d.severity === 1 ? 'error' : 'warning', message: d.message, range: d.range, fixes: (d.codeActions ?? []).filter((a) => a.edit).map((a) => ({ title: a.title, edits: this.edits(s, a.edit) })) })) : [];
    this.session.typing.set(file, items.map((p) => ({ kind: p.kind, file, line: p.range.start.line + 1, message: p.message })));
    s.wrong[items.length ? 'add' : 'delete'](file);
    this.session.emit('event', { type: 'ide', path: file, items });
  }
  // Algo saiu do lugar ou foi apagado: o serviço esquece os arquivos de lá.
  gone(rel) {
    const s = this.server;
    for (const file of s?.docs.keys() ?? []) if (file === rel || file.startsWith(`${rel}/`)) this.close({ path: file });
    (s ? s.removed ??= new Set() : new Set()).add(rel); this.saved();
  }
  // Algo mudou no disco: atualiza a lista de arquivos do app e o índice de usos.
  saved(file, text) {
    if (!this.server || this.server.waiting) return;
    if (text !== undefined && this.server.docs.has(file)) this.sync(this.server, file, text);
    this.server.stale = true;
    if (file) (this.server.changed ??= new Set()).add(file);
    clearTimeout(this.timer); this.timer = setTimeout(() => this.index().catch(() => {}), 800);
  }
  async index() {
    clearTimeout(this.timer);
    const s = this.server;
    if (!s?.root) return;
    while (this.indexing) await this.indexing;
    if (!s.stale) return;
    s.stale = false;
    this.indexing = capture(this.run, 'wsl.exe', wslArgs(this.args('indice'), MOTOR_DIR), { timeout: 60000 });
    const r = await this.indexing; this.indexing = null;
    if (this.server !== s) return;
    const files = r.out.split('\n').filter((l) => l.startsWith('ARQUIVO:')).map((l) => l.slice(8).trim());
    let all = !!s.removed;      // o que saiu do lugar pode criar erro em qualquer arquivo aberto
    const changes = [...s.changed ?? []].map((f) => ({ uri: this.uri(s, f), type: 2 })); s.changed = null;
    for (const f of s.removed ?? []) changes.push({ uri: this.uri(s, f), type: 3 }); s.removed = null;
    if (files.length && (files.length !== s.files.size || files.some((f) => !s.files.has(f)))) {
      s.files = new Set(files); all = true;
      changes.push({ uri: `file://${s.cache}/compile_commands.json`, type: 2 });
    }
    if (changes.length) s.send({ method: 'workspace/didChangeWatchedFiles', params: { changes } });
    // um erro pode ter sumido por causa de outro arquivo: pergunta de novo
    const again = () => { if (this.server === s) for (const file of all ? [...s.docs.keys()] : s.wrong) { const doc = s.docs.get(file); if (doc) { const { text } = doc; doc.text = null; this.sync(s, file, text); } } };
    again();
    if (all) for (const ms of [1200, 3500]) setTimeout(again, ms).unref();      // ele leva um instante para reler a lista de arquivos
  }
}
