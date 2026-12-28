import { Tela } from './screen.js';

export const MAX = 4;
// Outros tamanhos de iPhone ao lado do principal, todos com o mesmo app. O principal continua sendo o do NoMac: é nele que ficam o registro e o depurador.
export class Tamanhos {
  constructor(session, engine) { Object.assign(this, { session, engine, on: new Map(), app: null }); }
  get view() { return [...this.on].map(([id, p]) => ({ id, on: p.on })); }
  tell() { this.session.set({ tamanhos: this.view }); }
  tela(id) { return this.on.get(id)?.tela; }
  pick(ids) {
    const { session } = this;
    if (ids.length && (session.state.device === 'off' || !this.app)) throw new Error('Execute o app antes de abrir outros tamanhos.');
    const want = [...new Set(ids)].filter((id) => id !== session.model);
    if (want.length > MAX) throw new Error('Dá para abrir até quatro tamanhos de uma vez.');
    for (const id of this.on.keys()) if (!want.includes(id)) this.drop(id);
    for (const id of want) if (!this.on.has(id)) this.start(id);
    this.tell();
  }
  start(id) {
    const { session } = this, one = { tela: new Tela(), on: false };
    one.phone = this.engine.device(id, this.app, { lang: session.lang, extra: true, ajuste: session.ajustes, onLine: () => {}, onFrame: (f) => {
      if (this.on.get(id) !== one) return;
      const ys = one.tela.add(f); if (!one.on) { one.on = true; this.tell(); }
      session.emit(`frame:${id}`, ys);
    } });
    this.on.set(id, one);
    one.phone.done.then(() => { if (this.on.get(id) === one) { this.on.delete(id); this.tell(); } });
  }
  drop(id) { const p = this.on.get(id); if (!p) return; this.on.delete(id); p.phone.end(); const late = setTimeout(() => p.phone.kill(), 5000); p.phone.done.then(() => clearTimeout(late)); }
  // O app foi compilado de novo.
  launch(app) { this.app = app; for (const id of [...this.on.keys()]) if (id === this.session.model) this.drop(id); else this.on.get(id).phone.send({ app }); if (this.session.state.tamanhos?.length) this.tell(); }
  close() { this.app = null; if (!this.on.size) return; for (const id of [...this.on.keys()]) this.drop(id); this.tell(); }
  send(id, o) { this.on.get(id)?.phone.send(o); }
}
