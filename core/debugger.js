import { attachDart } from './debug/dart.js';
import { attachJs } from './debug/js.js';
import { attachSwift } from './debug/swift.js';
import { findMetro } from './metro.js';

const MOVES = ['seguir', 'pausar', 'passar', 'entrar', 'sair'];
const pause = (ms) => new Promise((r) => { setTimeout(r, ms); });

// O depurador do NoMac: guarda os pontos de parada e fala com quem sabe parar cada tipo de app (JavaScript, Dart ou Swift).
// Liga sozinho quando existe algum ponto; sem pontos, o app roda sem nada pendurado nele.
export class Depurador {
  constructor({ session, engine, store = {}, backends = {}, metro = findMetro }) {
    Object.assign(this, { session, engine, store, metro, points: [], app: null, manual: false, off: false, turn: 0 });
    this.with = { js: attachJs, dart: attachDart, swift: attachSwift, ...backends };
    session.debug = this; this.blank();
  }
  blank(patch) { this.set({ status: 'off', reason: null, text: null, frames: [], error: null, ...patch }); }
  set(patch) { this.view = { ...this.view, ...patch, points: this.points }; this.session.set({ dep: this.view }); }
  get kind() { const p = this.session.state.project; return !p ? null : p.kind === 'flutter' ? 'dart' : p.live ? 'js' : 'swift'; }
  get want() { return !this.off && (this.manual || this.points.some((p) => p.on)); }
  active() { return this.points.filter((p) => p.on).map(({ file, line, when }) => ({ file, line, ...(when ? { when } : {}) })); }

  // ---- pontos ----
  opened(project) { this.points = (this.store.get?.('pontos')?.[project.dir] ?? []).map((p) => ({ ...p, ok: null, at: p.line })); this.manual = false; this.off = false; this.blank(); }
  async setPoints(list) {
    if (!Array.isArray(list) || list.length > 500) throw new Error('Pontos inválidos.');
    const old = this.points;
    this.points = list.map((p) => {
      const n = { file: String(p.file), line: Math.max(1, Math.trunc(p.line)), on: p.on !== false, when: p.when ? String(p.when).slice(0, 300) : null }, was = old.find((o) => o.file === n.file && o.line === n.line);
      return { ...n, ok: was?.ok ?? null, at: was?.at ?? n.line };
    });
    const { dir } = this.session.state.project, all = { ...this.store.get?.('pontos') }; delete all[dir];
    if (this.points.length) all[dir] = this.points.map(({ file, line, on, when }) => ({ file, line, on, when }));
    this.store.put?.('pontos', Object.fromEntries(Object.entries(all).slice(-20)));
    if (this.points.some((p) => p.on)) this.off = false;
    this.set({});
    if (this.back) await this.back.points(this.active()); else this.sync();
  }
  placed(list) {
    this.points = this.points.map((p) => { const r = p.on && list.find((x) => x.file === p.file && x.line === p.line); return r ? { ...p, ok: r.ok, at: r.at } : { ...p, ok: null, at: p.line }; });
    this.set({});
  }

  // ---- chamado pela sessão ----
  // Antes de abrir um app Swift: deixa o depurador esperando, para parar até no que roda ao abrir.
  async before(app) {
    await this.drop(); this.app = null; this.url = null; this.off = false;
    if (this.kind !== 'swift' || !this.want) return false;
    try { await this.join(app, true); return true; } catch (e) { this.blank({ error: e.message }); return false; }
  }
  launched(app) { this.app = app; if (this.back?.link) { const { back } = this; back.link().catch((e) => { if (this.back === back) { this.back = null; this.blank({ error: e.message }); } }); } else this.sync(); }
  vm(url) { this.url = url; if (this.app) this.drop().then(() => this.sync()); }
  async closed() { this.app = null; this.url = null; await this.drop(); }

  sync() { if (this.app && this.want && !this.back && !this.joining && !(this.kind === 'dart' && !this.url)) this.join(this.app).catch((e) => { if (this.want && this.app) this.blank({ error: e.message }); else this.blank(); }); }
  async join(app, waiting = false) {
    const mine = this.turn += 1, now = () => mine === this.turn, { kind } = this, { project } = this.session.state;
    this.joining = mine; this.blank({ status: 'ligando' });
    const on = {
      parou: () => !now(),
      parado: (e) => { if (!now()) return; if (e.reason === 'erro' && kind === 'swift') e.text = this.session.fatal() ?? e.text; this.set({ status: 'parado', reason: e.reason, text: e.text, frames: e.frames, error: null }); },
      rodando: () => { if (now()) this.set({ status: 'rodando', reason: null, text: null, frames: [] }); },
      pontos: (l) => { if (now()) this.placed(l); },
      fim: (why) => { if (!now() || this.joining) return; this.back = null; this.blank({ error: why ?? null }); if (kind === 'js') pause(700).then(() => { if (now()) this.sync(); }); },
    };
    try {
      let back;
      if (kind === 'swift') back = await this.with.swift({ start: (o) => this.engine.debug(app, project.dir, o), points: this.active(), waiting, on });
      else if (kind === 'dart') back = await this.with.dart({ url: this.url, name: project.pkg ?? project.name, on });
      else {
        const m = this.session.live?.metro, port = m?.port ?? 8081; let host = m?.host;
        for (let i = 0; !host && now() && i < 60; i += 1) { host = await this.metro(port); if (!host) await pause(500); }      // ocupado montando o app, o Metro demora a responder
        if (!host) throw new Error('O servidor do app não respondeu ao depurador.');
        back = await this.with.js({ base: `http://${host.includes(':') ? `[${host}]` : host}:${port}`, on });
      }
      if (!now()) { back.end().catch(() => {}); throw new Error('O depurador foi desligado.'); }
      this.back = back; if (this.view.status === 'ligando') this.set({ status: 'rodando' });
      if (kind !== 'swift') await back.points(this.active());
    } finally { if (this.joining === mine) this.joining = null; }
  }
  async drop() { this.turn += 1; this.joining = null; const { back } = this; this.back = null; this.blank(); await back?.end().catch(() => {}); }

  // ---- pedidos da janela ----
  async turnOn() { this.manual = true; this.off = false; if (!this.app) throw new Error('Execute o app primeiro.'); this.sync(); }
  async turnOff() { this.manual = false; this.off = true; await this.drop(); }
  need() { if (!this.back) throw new Error('O depurador não está ligado.'); return this.back; }
  async go(what) {
    if (!MOVES.includes(what)) throw new Error('Passo desconhecido.');
    const b = this.need(), before = this.view;
    if (what !== 'pausar') { if (before.status !== 'parado') throw new Error('O app não está parado.'); this.set({ status: 'rodando', reason: null, text: null, frames: [] }); }
    try { await b.go(what); } catch (e) { if (this.view.status === 'rodando' && what !== 'pausar') this.set(before); throw e; }
  }
  vars(frame) { return this.need().vars(Math.trunc(frame) || 0); }
  expand(ref) { return this.need().expand(String(ref)); }
  evaluate(frame, text) { return this.need().evaluate(this.view.status === 'parado' ? Math.trunc(frame) || 0 : null, String(text).slice(0, 2000)); }
}
