// Git na janela: o que mudou, salvar versão (commit), ramos, histórico e GitHub. Usa o Git do Windows, com a conta que a pessoa já tem nele.
import { spawn } from 'node:child_process';
import { access, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const FAIL = [
  [/not a git repository/i, 'Este projeto ainda não tem Git.'],
  [/Please tell me who you are|unable to auto-detect email|empty ident name/i, 'O Git ainda não sabe seu nome e e-mail.'],
  [/nothing to commit|nothing added to commit|no changes added/i, 'Não há mudanças para salvar.'],
  [/would be overwritten by (?:checkout|merge)/i, 'Há mudanças que se perderiam. Salve uma versão ou descarte as mudanças antes.'],
  [/you need to resolve your current index|unmerged files|unresolved conflict|not possible because you have unmerged/i, 'Resolva os conflitos antes.'],
  [/already exists/i, 'Já existe um ramo com esse nome.'],
  [/not a valid branch name/i, 'Esse nome de ramo não é aceito pelo Git.'],
  [/\(fetch first\)|non-fast-forward|\[rejected\]/i, 'O GitHub tem versões que não estão aqui. Clique em Receber e envie de novo.'],
  [/could not read Username|Authentication failed|terminal prompts disabled|Permission denied \(publickey\)|403/i, 'O GitHub não aceitou o acesso. Entre na sua conta quando a janela do Git abrir, ou confira se você pode mudar esse repositório.'],
  [/Repository not found|does not appear to be a git repository|not found/i, 'Repositório não encontrado. Confira o endereço e se sua conta tem acesso.'],
  [/Could not resolve host|unable to access|Connection (?:timed out|refused)/i, 'Sem conexão com o servidor do Git.'],
  [/refusing to merge unrelated histories/i, 'O repositório do GitHub começou separado deste. Use um repositório vazio.'],
  [/dubious ownership/i, 'O Git não confia nesta pasta porque ela é de outro usuário do Windows.'],
];
export const explain = (text) => FAIL.find(([re]) => re.test(text))?.[1] ?? (text.split('\n').map((l) => l.replace(/^(fatal|error|hint): /, '').trim()).filter(Boolean)[0] || 'O Git não conseguiu fazer isso.');

// Saída de "git status --porcelain=v2 --branch -z"
export function parseStatus(out) {
  const r = { branch: null, upstream: null, ahead: 0, behind: 0, files: [] }, list = out.split('\0');
  for (let i = 0; i < list.length; i += 1) {
    const l = list[i];
    if (l.startsWith('# branch.head ')) { const b = l.slice(14); r.branch = b === '(detached)' ? null : b; }
    else if (l.startsWith('# branch.upstream ')) r.upstream = l.slice(18);
    else if (l.startsWith('# branch.ab ')) { const m = l.match(/\+(\d+) -(\d+)/); r.ahead = +m[1]; r.behind = +m[2]; }
    else if (l[0] === '?') r.files.push({ path: l.slice(2), kind: 'novo' });
    else if (l[0] === 'u') r.files.push({ path: l.split(' ').slice(10).join(' '), kind: 'conflito' });
    else if (l[0] === '1' || l[0] === '2') {
      const p = l.split(' '), xy = p[1], file = p.slice(l[0] === '1' ? 8 : 9).join(' '), f = { path: file, kind: xy.includes('D') && xy[1] !== 'M' ? 'apagado' : xy[0] === 'A' ? 'novo' : 'mudou' };
      if (l[0] === '2') { f.from = list[i += 1]; f.kind = 'renomeado'; }
      r.files.push(f);
    }
  }
  return r;
}
export function remoteUrl(text) {
  const t = String(text ?? '').trim();
  if (/^https:\/\/[\w.-]+(:\d+)?\/[^\s@]+$/.test(t) || /^(ssh:\/\/)?git@[\w.-]+[:/][^\s]+$/.test(t)) return t;
  if (/^[\w.-]+\/[\w.-]+$/.test(t)) return `https://github.com/${t}.git`;
  throw new Error('Escreva o endereço do repositório, como https://github.com/voce/meu-app.');
}

export class Git {
  constructor({ bin = 'git', limit = 30000 } = {}) { Object.assign(this, { bin, limit }); }
  // dir: a pasta do projeto. Os caminhos entram e saem relativos a ela.
  run(dir, args, { input, limit = this.limit, ok = [0], max = 40e6 } = {}) {
    return new Promise((done, fail) => {
      const p = spawn(this.bin, ['--literal-pathspecs', '-c', 'core.fsmonitor=false', '-c', 'core.quotepath=false', ...args], { cwd: dir, windowsHide: true, env: { ...process.env, LC_ALL: 'C', LANGUAGE: '', GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0', GIT_EDITOR: 'true' } });
      const out = [], err = []; let size = 0, late = false;
      const timer = setTimeout(() => { late = true; p.kill(); }, limit);
      p.stdout.on('data', (b) => { size += b.length; if (size > max) p.kill(); else out.push(b); }); p.stderr.on('data', (b) => err.push(b));
      p.on('error', (e) => { clearTimeout(timer); fail(new Error(e.code === 'ENOENT' ? 'O Git não está instalado neste computador.' : e.message)); });
      p.on('close', (code) => { clearTimeout(timer); const o = Buffer.concat(out).toString('utf8'), e = Buffer.concat(err).toString('utf8'); if (ok.includes(code)) return done(o); const x = new Error(late ? 'O Git demorou demais para responder.' : explain(`${e}\n${o}`)); x.raw = e + o; fail(x); });
      p.stdin.on('error', () => {}); p.stdin.end(input ?? '');
    });
  }
  async status(dir) {
    let prefix;
    try { prefix = (await this.run(dir, ['rev-parse', '--show-prefix'])).trim(); } catch (e) {
      if (/não está instalado/.test(e.message)) return { state: 'sem-git' };
      if (/ainda não tem Git/.test(e.message)) return { state: 'sem-repo' };
      throw e;
    }
    const [text, remotes, merging, last] = await Promise.all([
      this.run(dir, ['status', '--porcelain=v2', '--branch', '-z', '--untracked-files=all', '--', '.']), this.run(dir, ['remote', '-v']),
      this.run(dir, ['rev-parse', '-q', '--verify', 'MERGE_HEAD'], { ok: [0, 1, 128] }), this.run(dir, ['rev-parse', '-q', '--verify', 'HEAD'], { ok: [0, 1, 128] })]);
    const r = parseStatus(text), cut = (p) => (p?.startsWith(prefix) ? p.slice(prefix.length) : p);
    const url = remotes.match(/^\S+\t(\S+) \(push\)/m)?.[1]?.replace(/\/\/[^@/]+@/, '//') ?? null;
    return { state: 'ok', ...r, files: r.files.map((f) => ({ ...f, path: cut(f.path), ...(f.from ? { from: cut(f.from) } : {}) })), remote: url, merging: !!merging.trim(), empty: !last.trim() };
  }
  async init(dir) {
    await this.run(dir, ['init', '-b', 'main']);
    const f = path.join(dir, '.gitignore');
    if (!await access(f).then(() => true, () => false)) await writeFile(f, ['node_modules/', 'build/', 'DerivedData/', '.dart_tool/', '.expo/', 'Pods/', 'xcuserdata/', '.env*.local', '*.p8', '*.p12', '*.mobileprovision', '.DS_Store', ''].join('\n'));
  }
  // Os dois lados de um arquivo. Sem "commit": a última versão salva e o arquivo de agora.
  async sides(dir, { path: file, from, commit }) {
    const show = async (rev, p) => { try { return await this.run(dir, ['show', `${rev}:./${p}`], { max: 3e6 }); } catch { return ''; } };
    const old = commit ? `${commit}^` : 'HEAD', [before, after] = await Promise.all([show(old, from ?? file), commit ? show(commit, file) : readFile(path.join(dir, file), 'utf8').catch(() => '')]);
    if (before.includes('\0') || after.includes('\0')) return { binary: true };
    if (before.length + after.length > 4e6) throw new Error('Arquivo grande demais para comparar aqui.');
    return { before, after };
  }
  async commit(dir, { message, files }) {
    const text = String(message ?? '').trim(); if (!text) throw new Error('Escreva o que mudou nesta versão.');
    const s = await this.status(dir), chosen = s.files.filter((f) => files.includes(f.path)); if (!chosen.length) throw new Error('Escolha os arquivos que entram nesta versão.');
    const paths = chosen.flatMap((f) => (f.from ? [f.path, f.from] : [f.path]));
    if (s.merging) {
      if (chosen.length !== s.files.length) throw new Error('Para terminar a junção, todos os arquivos precisam entrar.');
      for (const f of chosen.filter((x) => x.kind === 'conflito')) if (/^<{7} /m.test(await readFile(path.join(dir, f.path), 'utf8').catch(() => ''))) throw new Error('Ainda há conflito em algum arquivo. Escolha o que fica e apague as marcas <<<<<<< e >>>>>>>.');
    }
    const list = `${paths.join('\0')}\0`, from = ['--pathspec-from-file=-', '--pathspec-file-nul'];
    // de uma vez só: a lista de arquivos vai pela entrada, sem limite de tamanho
    await this.run(dir, ['add', '-A', ...from], { input: list }).catch(async () => { for (const p of paths) await this.run(dir, ['add', '-A', '--', p]).catch(() => {}); });
    if (s.merging) await this.run(dir, ['commit', '-F', '-'], { input: text, limit: 120000 });
    else await this.run(dir, ['commit', '-m', text, '--only', ...from], { input: list, limit: 120000 });
  }
  async identity(dir, { name, email }) {
    if (!String(name ?? '').trim() || !/^\S+@\S+$/.test(email ?? '')) throw new Error('Escreva seu nome e e-mail.');
    await this.run(dir, ['config', 'user.name', name.trim()]); await this.run(dir, ['config', 'user.email', email.trim()]);
  }
  // Volta ao que estava na última versão salva. Os arquivos novos ficam por conta de quem chama (Lixeira).
  async discard(dir, files) {
    const s = await this.status(dir), chosen = s.files.filter((f) => files.includes(f.path)), fresh = chosen.filter((f) => f.kind === 'novo' || f.kind === 'renomeado').map((f) => f.path), old = chosen.flatMap((f) => (f.kind === 'novo' ? [] : [f.from ?? f.path]));
    if (fresh.length && !s.empty) await this.run(dir, ['reset', '-q', '--', ...fresh]).catch(() => {});
    if (old.length) await this.run(dir, ['restore', '--source=HEAD', '--staged', '--worktree', '--', ...old]);
    return fresh;
  }
  async branches(dir) {
    const out = await this.run(dir, ['for-each-ref', '--sort=-committerdate', '--format=%(refname)%00%(HEAD)%00%(committerdate:unix)', 'refs/heads', 'refs/remotes']);
    const all = out.split('\n').filter(Boolean).map((l) => { const [ref, head, when] = l.split('\0'); return { ref, now: head === '*', when: +when }; });
    const local = all.filter((b) => b.ref.startsWith('refs/heads/')).map((b) => ({ name: b.ref.slice(11), now: b.now, when: b.when })), names = new Set(local.map((b) => b.name));
    const far = all.filter((b) => b.ref.startsWith('refs/remotes/') && !b.ref.endsWith('/HEAD')).map((b) => ({ name: b.ref.slice(13).replace(/^[^/]+\//, ''), remote: true, when: b.when })).filter((b) => !names.has(b.name));
    return [...local, ...far];
  }
  async change(dir, { name, create }) {
    if (!name || /^-/.test(name)) throw new Error('Esse nome de ramo não é aceito pelo Git.');
    await this.run(dir, ['switch', ...(create ? ['-c'] : []), name]);
  }
  async merge(dir, name) { if (!name || /^-/.test(name)) throw new Error('Esse nome de ramo não é aceito pelo Git.'); await this.join(dir, ['merge', '--no-edit', name]); }
  async join(dir, args, limit) {
    try { await this.run(dir, args, { limit }); } catch (e) { if (/CONFLICT|Automatic merge failed/.test(e.raw ?? '')) throw new Error('Os dois lados mudaram as mesmas linhas. Abra os arquivos em conflito, escolha o que fica e salve uma versão.'); throw e; }
  }
  async abort(dir) { await this.run(dir, ['merge', '--abort']); }
  async log(dir, count = 40) {
    const out = await this.run(dir, ['log', `-${count}`, '--format=%H%x00%an%x00%at%x00%s%x00%D%x01'], { ok: [0, 128] });
    return out.split('\x01').map((l) => l.trim().split('\0')).filter((l) => l.length === 5).map(([id, who, when, text, refs]) => ({ id, who, when: +when, text, refs: refs.split(', ').filter(Boolean).map((r) => r.replace('HEAD -> ', '')).filter((r) => r !== 'HEAD' && !r.endsWith('/HEAD')) }));
  }
  async files(dir, commit) {
    if (!/^[0-9a-f]{7,64}$/.test(commit ?? '')) throw new Error('Versão desconhecida.');
    const out = (await this.run(dir, ['show', '--format=', '--diff-merges=first-parent', '-M', '--name-status', '-z', '--relative', commit])).split('\0'), list = [];
    for (let i = 0; i < out.length - 1; i += 1) { const k = out[i][0]; if (k === 'R' || k === 'C') { list.push({ path: out[i + 2], from: out[i + 1], kind: 'renomeado' }); i += 2; } else { list.push({ path: out[i + 1], kind: { A: 'novo', D: 'apagado' }[k] ?? 'mudou' }); i += 1; } }
    return list;
  }
  // O texto que a IA lê para sugerir a mensagem: só o que a pessoa marcou.
  async changes(dir, files, max = 24000) {
    const s = await this.status(dir), chosen = s.files.filter((f) => files.includes(f.path)); if (!chosen.length) throw new Error('Escolha os arquivos que entram nesta versão.');
    const secret = (p) => /(^|\/)\.env|\.(p8|p12|pem|key|keystore|jks|mobileprovision)$|credential|secret/i.test(p), old = chosen.filter((f) => f.kind !== 'novo' && !secret(f.path)).map((f) => f.path);
    let text = `${chosen.map((f) => `${f.kind}: ${f.path}`).join('\n')}\n\n`;
    if (old.length && !s.empty) text += (await this.run(dir, ['diff', '--no-ext-diff', '--no-textconv', 'HEAD', '--', ...old.slice(0, 200)])).slice(0, max);
    for (const f of chosen.filter((x) => x.kind === 'novo' && !secret(x.path)).slice(0, 12)) { if (text.length > max) break; const t = await readFile(path.join(dir, f.path), 'utf8').catch(() => ''); if (!t.includes('\0')) text += `\n+++ ${f.path}\n${t.slice(0, 2500)}`; }
    return text.slice(0, max);
  }
  async fetch(dir) { await this.run(dir, ['fetch', '--prune'], { limit: 120000 }); }
  async pull(dir) { await this.join(dir, ['pull', '--no-rebase', '--no-edit'], 180000); }
  async push(dir) {
    const s = await this.status(dir); if (!s.branch) throw new Error('Crie um ramo antes de enviar.'); if (!s.remote) throw new Error('Ligue este projeto a um repositório do GitHub primeiro.');
    const name = (await this.run(dir, ['remote'])).split('\n')[0].trim();
    await this.run(dir, s.upstream ? ['push'] : ['push', '-u', name, s.branch], { limit: 300000 });
  }
  async remote(dir, url) {
    const u = remoteUrl(url), has = (await this.run(dir, ['remote'])).split('\n').includes('origin');
    await this.run(dir, ['remote', has ? 'set-url' : 'add', 'origin', u]);
  }
}
