import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { access, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { transcript } from './chats.js';
import { start } from './exec.js';
import { inside, tree } from './files.js';

export const ASSISTANTS = [['claude', 'Claude'], ['codex', 'Codex']];
const TONGUE = { pt: 'português do Brasil', en: 'inglês (English)', es: 'espanhol (español)' };
const BASE = `Você está dentro do NoMac, um programa que cria, compila e testa apps de iPhone no ${process.platform === 'linux' ? 'Linux' : 'Windows'}, sem Mac e sem Xcode.
A pasta atual é o projeto aberto. Mexa só nos arquivos dela. Não compile nem instale nada: o NoMac faz isso quando a pessoa clica em Executar.
Quem lê pode não ser programador: responda curto e direto, dizendo o que mudou no app. Escreva só a resposta final, sem narrar o que está pensando ou o que vai fazer.`;

// Procura o programa só no PATH: o cmd do Windows olharia antes na pasta do projeto, que pode ter vindo de qualquer lugar.
export async function find(name, env = process.env) {
  const dirs = [...(env.PATH ?? env.Path ?? '').split(path.delimiter), path.join(os.homedir(), '.local', 'bin'),
    // onde o winget e o npm instalam: vale mesmo que o Path deste programa seja de antes da instalação
    path.join(env.LOCALAPPDATA ?? '', 'Microsoft', 'WinGet', 'Links'), path.join(env.APPDATA ?? '', 'npm')].filter((d) => path.isAbsolute(d));
  for (const d of dirs) for (const ext of process.platform === 'win32' ? ['.exe', '.cmd'] : ['']) {
    const full = path.join(d, name + ext);
    if (await access(full).then(() => true, () => false)) return full;
  }
  return null;
}
// Um .cmd só abre pelo interpretador; os argumentos são sempre fixos daqui, e o pedido da pessoa vai pela entrada.
export function command(file, args, opts) {
  const env = { NoDefaultCurrentDirectoryInExePath: '1' };
  return file.endsWith('.cmd') ? start(`"${file}"`, args, { ...opts, env, shell: true, tree: true }) : start(file, args, { ...opts, env, tree: true });
}
export const EFFORTS = ['minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra'];
export const okModel = (m) => typeof m === 'string' && /^\w[\w.:[\]-]{0,79}$/.test(m);
export function argsFor(who, { thread, edit, model, effort }) {
  if ((model && !okModel(model)) || (effort && !EFFORTS.includes(effort))) throw new Error('Modelo ou esforço desconhecido.');
  if (thread && !/^[\w-]{8,64}$/.test(thread)) throw new Error('Conversa inválida.');
  // Sem ler ajustes: os do projeto podem trazer ganchos que executam programas.
  if (who === 'claude') return ['-p', '--output-format', 'stream-json', '--include-partial-messages', '--verbose', '--strict-mcp-config',
    '--setting-sources=', '--permission-mode', edit ? 'acceptEdits' : 'dontAsk', '--tools', edit ? 'Read,Edit,Write,Glob,Grep' : 'Read,Glob,Grep', ...(model ? ['--model', model] : []), ...(effort ? ['--effort', effort] : []), ...(thread ? ['--resume', thread] : [])];
  const common = ['--json', '--skip-git-repo-check', '-c', `sandbox_mode=${edit ? 'workspace-write' : 'read-only'}`, '-c', 'approval_policy=never', ...(model ? ['-c', `model=${model}`] : []), ...(effort ? ['-c', `model_reasoning_effort=${effort}`] : [])];
  return thread ? ['exec', 'resume', ...common, thread, '-'] : ['exec', ...common, '-'];
}

const base = (p) => String(p ?? '').split(/[\\/]/).pop();
const VERB = { Read: 'Lendo', Edit: 'Mudando', Write: 'Escrevendo', Glob: 'Procurando arquivos', Grep: 'Procurando no código' };
// Uma linha da saída vira { thread, delta, text, step, error }.
export function parse(who, line) {
  let j; try { j = JSON.parse(line); } catch { return {}; }
  if (who === 'claude') {
    if (j.type === 'stream_event') {
      const e = j.event;
      if (e?.type === 'content_block_start' && e.content_block?.type === 'text') return { block: true };
      return e?.type === 'content_block_delta' && e.delta?.type === 'text_delta' ? { delta: e.delta.text } : {};
    }
    if (j.type === 'assistant') {
      const t = j.message?.content?.find((c) => c.type === 'tool_use');
      return t ? { step: [VERB[t.name] ?? 'Trabalhando', base(t.input?.file_path)].filter(Boolean).join(' ') } : {};
    }
    if (j.type === 'result') return { thread: j.session_id, ...(j.is_error || j.subtype !== 'success' ? { error: j.result || 'O Claude não conseguiu terminar.' } : {}) };
    return {};
  }
  if (j.type === 'thread.started') return { thread: j.thread_id };
  if (j.type === 'turn.failed') return { error: j.error?.message ?? 'O Codex não conseguiu terminar.' };
  if (j.item?.type === 'agent_message' && j.type === 'item.completed') return { block: true, delta: j.item.text };
  if (j.type === 'item.started') {
    if (j.item.type === 'file_change') return { step: `Mudando ${j.item.changes?.map((c) => base(c.path)).join(', ')}` };
    if (j.item.type === 'command_execution') return { step: 'Olhando o projeto' };
  }
  return {};
}

const MAX_FILE = 2_000_000, MAX_ALL = 60_000_000;
async function snapshot(dir) {
  const flat = (l) => l.flatMap((i) => (i.children ? flat(i.children) : i.bundle ? [] : [i.path]));
  const out = new Map(); let total = 0;
  for (const p of flat(await tree(dir))) {
    const full = path.join(dir, p), info = await stat(full).catch(() => null);
    if (!info?.isFile() || info.size > MAX_FILE || (total += info.size) > MAX_ALL) continue;
    out.set(p, await readFile(full));
  }
  return out;
}
const equal = (a, b) => (a && b ? a.equals(b) : !a && !b);

// Conversa com o assistente sobre o projeto aberto. Usa o programa e a conta que a pessoa já tem no computador.
export class Assist {
  constructor(session, { run = command, locate = find, chats = null } = {}) { Object.assign(this, { session, run, locate, store: chats, chats: [], id: null, messages: [], threads: {}, proc: null, busy: false }); }
  get view() { return { busy: this.busy, chat: this.id, chats: this.chats.map(({ id, title, when, messages }) => ({ id, title, when, count: messages.length })), messages: this.messages.map(({ undo, ...m }) => ({ ...m, undo: !!undo })) }; }
  push(now) {
    if (!now) { this.timer ??= setTimeout(() => this.push(true), 80); return; }
    clearTimeout(this.timer); this.timer = null;
    this.session.emit('event', { type: 'assist', ...this.view });
  }
  // Projeto aberto: traz as conversas dele e continua na última.
  opened() {
    this.halt(); const dir = this.session.state.project?.dir;
    this.chats = dir ? this.store?.load(dir) ?? [] : []; this.show(this.chats[0]);
  }
  // Começa outra conversa; a anterior continua no histórico.
  reset() { this.halt(); this.show(null); }
  show(c) { this.id = c?.id ?? null; this.messages = c?.messages ?? []; this.threads = c?.threads ?? {}; this.push(true); }
  halt() {
    if (!this.busy) return; const m = this.messages.at(-1); this.stop(); this.turn = null; this.busy = false;
    if (m?.step) { m.step = null; m.error = 'Você parou a resposta.'; } this.keep();
  }
  pick(id) { const c = this.chats.find((x) => x.id === id); if (!c) throw new Error('Essa conversa não existe mais.'); if (this.busy) throw new Error('Espere a resposta terminar.'); this.show(c); }
  drop(id) {
    if (this.busy && id === this.id) throw new Error('Espere a resposta terminar.');
    this.chats = this.chats.filter((c) => c.id !== id); this.write(); if (id === this.id) this.show(null); else this.push(true);
  }
  // Guarda a conversa atual no topo da lista. O título é o primeiro pedido.
  keep() {
    if (!this.messages.length) return; this.id ??= randomUUID();
    const c = { id: this.id, title: this.messages[0].text.replace(/\s+/g, ' ').slice(0, 90), when: Date.now(), threads: this.threads, messages: this.messages };
    this.chats = [c, ...this.chats.filter((x) => x.id !== c.id)]; this.write();
  }
  write() { const dir = this.session.state.project?.dir; try { if (dir) this.store?.save(dir, this.chats); } catch (e) { this.session.line?.(`Não foi possível guardar a conversa: ${e.message}`); } }
  stop() { if (this.busy) { this.stopping = true; this.proc?.kill(); } }
  saved(p) { this.turn?.mine.add(p); }

  async ask({ who, text, edit = true, file, lang = 'pt', model, effort }) {
    const { project } = this.session.state, live = this.session.typing ?? new Map(), name = ASSISTANTS.find(([id]) => id === who)?.[1];
    const problems = [...[...live.values()].flat(), ...this.session.state.problems.filter((p) => !live.has(p.file))];
    if (!project) throw new Error('Abra um projeto primeiro.');
    if (!name) throw new Error('Assistente desconhecido.');
    if (this.busy) throw new Error('Espere a resposta terminar.');
    text = String(text ?? '').trim();
    if (!text) throw new Error('Escreva o que você quer.');
    const exe = await this.locate(who);
    if (!exe) throw new Error(`O ${name} não está instalado neste computador.`);
    if (this.busy) throw new Error('Espere a resposta terminar.');
    this.busy = true; this.stopping = false;
    const answer = { from: who, name, text: '', step: 'Pensando', files: [] }, turn = this.turn = { mine: new Set() };
    const said = transcript(this.messages); this.messages.push({ from: 'voce', text }, answer); this.keep(); this.push(true);
    const dir = project.dir;
    try {
      const before = edit ? await snapshot(dir) : null;
      const context = (fresh) => [fresh && BASE, fresh && said && `Esta conversa já começou. O que foi dito até aqui:\n${said}`, `Responda sempre em ${TONGUE[lang] ?? TONGUE.pt}.`, !edit && 'Nesta mensagem, só converse: não mude nenhum arquivo.', file && `Arquivo aberto no editor: ${file}`,
        problems.length && `Problemas que o NoMac mostra agora:\n${problems.slice(0, 20).map((p) => `- ${p.file ?? p.name}:${p.line} ${p.message}`).join('\n')}`].filter(Boolean).join('\n\n');
      let error = null, tail = '';
      // A memória do assistente pode ter sido apagada por ele mesmo: aí segue numa nova, contando o que já foi dito.
      for (let again = true; again && !this.stopping;) {
        const thread = this.threads[who]; again = false; error = null;
        this.proc = this.run(exe, argsFor(who, { thread, edit, model, effort }), { cwd: dir, input: `${context(!thread)}\n\nPedido: ${text}`, onLine: (l) => {
          if (this.turn !== turn) return;
          const e = parse(who, l);
          if (!l.startsWith('{')) tail = l.trim() || tail;
          if (e.thread) this.threads[who] = e.thread;
          if (e.block && answer.text) answer.text += '\n\n';
          if (e.delta) answer.text += e.delta;
          if (e.step) answer.step = e.step;
          if (e.error) error = e.error;
          if (e.delta || e.step) this.push();
        } });
        const r = await this.proc.done;
        if (r.code !== 0) error ??= r.error ?? (tail || `O ${name} fechou antes de responder.`);
        if (error && thread && !answer.text && /no conversation|not found|no rollout|session id/i.test(`${error} ${tail}`) && this.turn === turn) { delete this.threads[who]; again = true; }
      }
      if (this.turn !== turn) return;
      if (before) {
        const after = await snapshot(dir), undo = [];
        for (const p of new Set([...before.keys(), ...after.keys()])) if (!turn.mine.has(p) && !equal(before.get(p), after.get(p))) undo.push({ path: p, before: before.get(p), after: after.get(p) });
        answer.files = undo.map((u) => u.path); if (undo.length) answer.undo = { dir, items: undo };
      }
      if (this.stopping) answer.error = 'Você parou a resposta.';
      else if (error) answer.error = /log ?in|auth|401|credential/i.test(error) ? `Entre na sua conta do ${name} para usar aqui.` : error;
    } catch (e) { answer.error = e.message; }
    finally { if (this.turn === turn) { this.turn = this.proc = null; this.busy = false; answer.step = null; this.keep(); this.push(true); } }
  }
  // Volta os arquivos como estavam antes da resposta, desde que ninguém os tenha mudado depois.
  async undo(index) {
    const m = this.messages[index], dir = this.session.state.project?.dir;
    if (!m?.undo || m.undo.dir !== dir) throw new Error('Não há o que desfazer.');
    if (this.busy) throw new Error('Espere a resposta terminar.');
    const now = await Promise.all(m.undo.items.map(async (u) => ({ ...u, full: await inside(dir, u.path) })));
    for (const u of now) if (!equal(await readFile(u.full).catch(() => undefined), u.after)) throw new Error(`${base(u.path)} mudou depois dessa resposta. Não desfiz para não perder a outra mudança.`);
    for (const u of now) if (u.before) await writeFile(u.full, u.before); else await rm(u.full);
    m.undo = null; m.undone = true; this.write(); this.push(true);
    return { files: m.files };
  }
}
