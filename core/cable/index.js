import { rm } from 'node:fs/promises';
import path from 'node:path';
import { block, facts } from './ipa.js';
import { install, list, Phone, revealDevMode } from './usb.js';

// O iPhone de verdade, pelo cabo: quem está ligado, o app escolhido e a instalação.
export class Cable {
  constructor({ notify = () => {}, port, signer = null, builds = null, patience = 60000 } = {}) { Object.assign(this, { notify, port, signer, builds, patience, making: null, app: null, busy: false }); }
  // O número que identifica o aparelho não vai para a tela.
  async look(d, signer) {
    const phone = new Phone(d, this.port);
    try { await phone.open(); return { id: d.id, state: 'ok', ...await phone.info(), block: this.app && block(this.app, { signer, udid: d.udid, ios: await phone.value('ProductVersion') }) }; }
    catch (e) { return { id: d.id, state: e.code === 'locked' || e.code === 'trust' ? e.code : 'erro', why: e.message }; }
    finally { phone.close(); }
  }
  async status() {
    const { app } = this, apple = await this.signer?.state().catch((e) => ({ ready: false, why: e.message })) ?? { ready: false }, seen = app && { file: path.basename(app.file), name: app.name, version: app.version, team: app.team, development: app.development, block: block(app, { signer: apple.ready }) };
    if (this.busy) return { busy: true, apple, app: seen, phones: this.last ?? [] };
    try { this.last = await Promise.all((await list(this.port)).map((d) => this.look(d, apple.ready))); return { apple, app: seen, phones: this.last }; }
    catch (e) { return { apple, app: seen, phones: [], missing: e.code === 'service', why: e.message }; }
  }
  async pick(file) { if (this.busy || this.making) throw new Error('Espere a instalação terminar.'); if (file) this.app = await facts(file); return this.status(); }
  // Cabo com mau contato derruba o iPhone por instantes: espera ele voltar em vez de jogar fora o que já foi feito.
  async back(udid) {
    for (const end = Date.now() + this.patience; ;) {
      const d = (await list(this.port).catch(() => [])).find((x) => x.udid === udid);
      if (d) { const p = new Phone(d, this.port); try { return await p.open(); } catch (e) { p.close(); if (e.code !== 'gone') throw e; } }
      if (Date.now() > end) throw Object.assign(new Error('O iPhone parou de responder. Confira o cabo e tente de novo.'), { code: 'gone' });
      this.notify({ step: 'esperar', part: 0 }); await new Promise((ok) => { setTimeout(ok, 1000); });
    }
  }
  clear() { if (!this.busy && !this.making) this.app = null; return this.status(); }
  // Do projeto ao iPhone: o Mac do GitHub monta, este computador assina, o cabo instala. A conta é conferida antes, para não gastar o Mac à toa.
  async build(id, { repo, branch, to }) {
    if (this.busy || this.making) throw new Error('Já há um app sendo montado.');
    this.making = { name: 'Pedindo o Mac' };
    try {
      if (!(await this.signer?.state())?.ready) throw new Error('Antes, ligue a tua conta da Apple.');
      const d = (await list(this.port)).find((x) => x.id === id); if (!d) throw new Error('O iPhone não está mais no cabo.');
      const file = await this.builds.make({ repo, branch, to, tell: (m) => { this.making = m; this.notify({ step: 'montar', ...m }); } });
      this.app = await facts(file); this.making = null;      // se a instalação falhar, o app montado fica escolhido para tentar de novo
      const now = (await list(this.port).catch(() => [])).find((x) => x.udid === d.udid); if (!now) return { name: this.app.name, installed: false };
      const r = await this.install(now.id); this.app = null; return { ...r, installed: true };
    } finally { this.making = null; }
  }
  async install(id) {
    if (this.busy) throw new Error('Espere a instalação terminar.');
    if (!this.app) throw new Error('Escolha o app primeiro.');
    this.busy = true; let phone, made = null, app;
    try {
      this.app = app = await facts(this.app.file);      // pode ter sido montado de novo desde a escolha
      const d = (await list(this.port)).find((x) => x.id === id); if (!d) throw new Error('O iPhone não está mais no cabo.');
      phone = await new Phone(d, this.port).open();
      const { ios, dev } = await phone.info(), { ready } = await this.signer?.state() ?? {}, why = block(this.app, { udid: d.udid, ios, signer: ready }); if (why) throw new Error(why);
      // o que ainda não serve para este iPhone é assinado aqui; o arquivo da pessoa fica como está
      if (block(this.app, { udid: d.udid, ios })) { phone.close(); made = await this.signer.sign(this.app.file, { udid: d.udid, tell: (m) => this.notify({ step: 'assinar', part: 0, ...m }) }); app = await facts(made); phone = await this.back(d.udid); }
      for (let tries = 0; ; tries++) {
        let last = -1; try { await install(phone, app.file, ({ step, part }) => { const now = Math.floor(part * 100); if (now !== last) { last = now; this.notify({ step, part: now }); } }); break; }
        catch (e) { if (e.code !== 'gone' || tries > 3) throw e; phone.close(); phone = await this.back(d.udid); }
      }
      const mode = app.development && dev === false; if (mode) await revealDevMode(phone).catch(() => {});
      return { name: this.app.name, mode };
    } finally { phone?.close(); if (made) await rm(made, { force: true }); this.busy = false; }
  }
}
