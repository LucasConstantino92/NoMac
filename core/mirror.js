import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import qrcode from 'qrcode-generator';
import { DEVICES } from './isim.js';
import { address } from './phone.js';
import { table } from '../ui/strings.js';

// O app aberto no iPhone de verdade, sem instalar nada: a tela do simulador vai para o navegador do iPhone, e os dedos voltam.
// O iPhone pede cada quadro quando acabou de receber o anterior. Assim nada se acumula no caminho: numa rede lenta caem quadros, e o dedo não atrasa.
// Tudo fica embaixo de uma chave no endereço, que só quem lê o código na tela do NoMac conhece.
export const PORT = 47047;
const UI = new URL('../ui/', import.meta.url), WAIT = 15000, MOST = 4;
const KEYS = new Set(['backspace', 'return', 'escape', 'up', 'down', 'left', 'right']), HEAD = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY' };
const CSP = "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'";
const FILES = { 'remote.js': 'text/javascript', 'icon.png': 'image/png' };

// O que o iPhone pode mandar: dedos, texto, algumas teclas, Início, girar e a pinça. Nenhum outro comando do simulador passa.
export function orders(b) {
  const out = [];
  if (Array.isArray(b?.t) && b.t.length < 200) out.push(['touch', b.t.filter((t) => typeof t === 'string' && /^[dmu]( -?\d+(\.\d+)?){2}$/.test(t))]);
  if (typeof b?.text === 'string') { const t = b.text.slice(0, 500).replace(/[\s\u0000-\u001f\u007f]+/g, ' ').replace(/;/g, '\\;'); if (t) out.push(['input', `type ${t}`]); }
  if (KEYS.has(b?.key)) out.push(['input', `key ${b.key}`]);
  if (b?.go === 'home') out.push(['input', 'home']); if (b?.go === 'rotate') out.push(['input', 'rotate left']);
  if (Array.isArray(b?.pinch) && b.pinch.length === 3 && b.pinch.every(Number.isFinite)) { const [x, y, k] = b.pinch; out.push(['input', `pinch ${x.toFixed(1)} ${y.toFixed(1)} ${Math.min(Math.max(k, 0.4), 2.5).toFixed(3)} 0.12`]); }
  return out;
}

export class Mirror {
  constructor({ session, store = {}, host, port = PORT, wait = WAIT }) { Object.assign(this, { session, store, host, port, wait, phones: new Map() }); }
  async open() {
    if (this.server) return;
    const host = this.host ?? address(); if (!host) throw new Error('Este computador não está em nenhuma rede.');
    // a chave continua a mesma, para o ícone salvo na Tela de Início do iPhone abrir de novo
    let key = this.store.get?.('espelho'); if (!/^[\da-f]{32}$/.test(key ?? '')) { key = randomBytes(16).toString('hex'); this.store.put?.('espelho', key); }
    const server = http.createServer((req, res) => this.answer(req, res, key).catch(() => { if (!res.headersSent) res.writeHead(500, HEAD); res.end(); })), listen = (port) => new Promise((ok, no) => { server.once('error', no); server.listen(port, host, () => { server.off('error', no); ok(); }); });
    this.server = server;
    try { await listen(this.port).catch((e) => { if (e.code !== 'EADDRINUSE' && e.code !== 'EACCES') throw e; return listen(0); }); } catch (e) { this.server = null; throw new Error(`Não foi possível abrir a rede: ${e.message}`); }
    this.push = (ys) => this.changed(ys); this.session.on('frame', this.push); this.beat = setInterval(() => this.count(), 4000);
    const url = `http://${host}:${server.address().port}/${key}/`, qr = qrcode(0, 'M'); qr.addData(url); qr.make();
    this.session.set({ espelho: { url, qr: qr.createDataURL(6, 12), on: false } });
  }
  close() {
    const { server } = this; if (!server) return; this.server = null; clearInterval(this.beat); this.session.off('frame', this.push);
    for (const p of this.phones.values()) this.reply(p, true); this.phones.clear(); server.close(); server.closeAllConnections(); this.session.set({ espelho: null });
  }
  // Código novo: o antigo e o ícone salvo param de abrir.
  async renew() { this.close(); this.store.put?.('espelho', null); await this.open(); }
  count() {
    for (const [id, p] of this.phones) if (!p.res && Date.now() - p.seen > this.wait) this.phones.delete(id);
    const { espelho } = this.session.state, on = this.phones.size > 0; if (espelho && espelho.on !== on) { this.session.set({ espelho: { ...espelho, on } }); if (on) this.session.line('iPhone conectado.'); }
  }
  changed(ys) { for (const p of this.phones.values()) { for (const y of ys) p.late.add(y); this.reply(p); } }
  reply(p, now) {
    const { session: { tela, state } } = this, { res } = p; if (!res) return;
    if (tela.size && (tela.size !== p.size || tela.turn !== p.turn)) { p.size = tela.size; p.turn = tela.turn; p.late = new Set(tela.parts.keys()); }      // iPhone novo ou girado: tudo
    const on = state.device === 'on'; if (!now && (!on || !p.late.size)) return;
    p.res = null; p.seen = Date.now(); clearTimeout(p.timer);
    if (!on || !p.late.size) { res.writeHead(204, { ...HEAD, 'x-iphone': on ? 'on' : 'off' }); res.end(); return; }
    const ys = [...p.late]; p.late.clear(); const body = tela.pack(ys).subarray(4);
    res.writeHead(200, { ...HEAD, 'Content-Type': 'application/octet-stream', 'Content-Length': body.length, 'x-canto': String(DEVICES.find(([id]) => id === state.modelo)?.[2] ?? 0) }); res.end(body);
  }
  async answer(req, res, key) {
    const url = new URL(req.url, 'http://x'), [, k, name = null, more] = url.pathname.split('/'), send = (code, type, body) => { res.writeHead(code, { ...HEAD, ...(type && { 'Content-Type': type }) }); res.end(body); };
    if (k !== key || name === null || more !== undefined) return send(404);
    if (req.method === 'POST' && name === 'i') {
      let text = ''; for await (const c of req) { text += c; if (text.length > 8000) { send(413); req.destroy(); return; } }
      let b; try { b = JSON.parse(text); } catch { return send(400); }
      if (this.session.state.device === 'on') for (const [fn, v] of orders(b)) this.session[fn](v);
      return send(204);
    }
    if (req.method !== 'GET') return send(405);
    if (name === 's') {
      const id = url.searchParams.get('c') ?? ''; if (!/^[\da-z]{6,20}$/.test(id)) return send(400);
      let p = this.phones.get(id); if (p?.res) this.reply(p, true);
      if (!p || url.searchParams.has('n')) { p = { late: new Set(), size: '', turn: -1, seen: 0 }; this.phones.delete(id); this.phones.set(id, p); }
      while (this.phones.size > MOST) { const [old, q] = this.phones.entries().next().value; this.reply(q, true); this.phones.delete(old); }
      p.res = res; p.seen = Date.now(); res.on('close', () => { if (p.res === res) { p.res = null; clearTimeout(p.timer); } }); this.count();
      p.timer = setTimeout(() => this.reply(p, true), this.session.state.device === 'on' ? this.wait : Math.min(this.wait, 1500)); return this.reply(p);
    }
    if (name === '') {
      const lang = this.session.lang ?? 'en', at = { en: 0, es: 1 }[lang], tr = (s) => (at === undefined ? s : table[s]?.[at] ?? s);
      const page = (await readFile(new URL('remote.html', UI), 'utf8')).replace(/\{\{(.+?)\}\}/g, (_, s) => tr(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`));
      res.writeHead(200, { ...HEAD, 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': CSP }); return res.end(page.replace('<html>', `<html lang="${lang}">`));
    }
    return Object.hasOwn(FILES, name) ? send(200, FILES[name], await readFile(new URL(name, UI))) : send(404);
  }
}
