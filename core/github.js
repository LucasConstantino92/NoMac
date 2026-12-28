import { findGh } from './cable/build.js';
import { find } from './assist.js';
import { start } from './exec.js';

// Entrar no GitHub sem sair do NoMac: o programa oficial (gh) roda escondido e entrega um código; a pessoa cola no site do GitHub.
// O login fica com o gh, no cofre do Windows. O NoMac não vê senha nem token.
export const PAGE = 'https://github.com/login/device';
const ENV = { GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1', NO_COLOR: '1' };
export class Github {
  constructor({ run = start, where = findGh, winget = () => find('winget'), notify = () => {} } = {}) { Object.assign(this, { run, where, winget, notify, now: null }); }
  get view() { const n = this.now; return n && { step: n.step, code: n.code }; }
  async on() { const exe = await this.where(); return !!exe && !(await this.run(exe, ['auth', 'status', '--hostname', 'github.com'], { env: ENV }).done).code; }
  async state() { return { on: await this.on(), login: this.view }; }
  step(step, code = null) { Object.assign(this.now, { step, code }); this.notify({ login: this.view }); }
  // Responde logo; o andamento chega por notify.
  begin() {
    if (this.now) return;
    const n = this.now = { step: 'abrindo', code: null, p: null }, mine = () => this.now === n; this.notify({ login: this.view });
    this.work(n, mine).then(() => { if (mine()) { this.now = null; this.notify({ login: null, ok: true }); } }, (e) => { if (mine()) { this.now = null; this.notify({ login: null, error: e.message }); } });
  }
  async work(n, mine) {
    let exe = await this.where();
    if (!exe) {
      const tool = await this.winget(); if (!tool) throw new Error('Instale o GitHub CLI pelo site cli.github.com e tente de novo.');
      if (!mine()) return; this.step('instalando');
      n.p = this.run(tool, ['install', '--id', 'GitHub.cli', '-e', '--source', 'winget', '--disable-interactivity']); await n.p.done;
      if (!mine()) return; exe = await this.where(); if (!exe) throw new Error('O programa do GitHub não foi instalado. Tente de novo e aceite a permissão do Windows.');
    }
    if (await this.on() || !mine()) return;
    n.p = this.run(exe, ['auth', 'login', '--hostname', 'github.com', '--git-protocol', 'https', '--web', '--skip-ssh-key'], { env: ENV, onLine: (l) => { const code = /\b([A-Z0-9]{4}-[A-Z0-9]{4})\b/.exec(l)?.[1]; if (code && mine()) this.step('codigo', code); } });
    const { code } = await n.p.done; if (mine() && (code || !await this.on())) throw new Error('O GitHub não confirmou a entrada. O código vale 15 minutos. Tente de novo.');
  }
  cancel() { const n = this.now; this.now = null; n?.p?.kill(); this.notify({ login: null }); }
}
