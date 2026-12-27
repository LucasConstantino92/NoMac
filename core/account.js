import { capture } from './exec.js';
import { ASSISTANTS, command, EFFORTS, find, okModel } from './assist.js';

const NAME = Object.fromEntries(ASSISTANTS), LIMIT = 10 * 60_000;
// Só abre no navegador a página de login de cada empresa, e só com endereço seguro.
const HOSTS = { claude: ['claude.ai', 'claude.com', 'platform.claude.com', 'console.anthropic.com'], codex: ['auth.openai.com', 'chatgpt.com'] };
export function trusted(who, text) {
  try { const u = new URL(text); return u.protocol === 'https:' && !u.username && !u.port && HOSTS[who].includes(u.hostname) ? u.href : null; } catch { return null; }
}
const PLAN = { free: 'Free', go: 'Go', plus: 'Plus', pro: 'Pro', max: 'Max', team: 'Team', business: 'Business', enterprise: 'Enterprise', edu: 'Edu' };
const HELLO = [{ id: 1, method: 'initialize', params: { clientInfo: { name: 'nomac', title: 'NoMac', version: '1' } } }, { method: 'initialized' }];
const json = (l) => { try { return JSON.parse(l); } catch { return null; } };

// A conta do Claude e do Codex. Quem faz o login é o programa oficial de cada um: ele abre a página da empresa no navegador
// (Google, e-mail, SSO…), recebe a resposta e guarda a chave onde sempre guarda. O NoMac não vê, não pede e não grava senha nem chave.
export class Conta {
  constructor({ run = command, locate = find, browse = async () => {}, notify = () => {}, limit = LIMIT } = {}) { Object.assign(this, { run, locate, browse, notify, limit, now: null }); }
  get view() { const n = this.now; return n && { who: n.who, step: n.step, link: !!n.url, code: n.who === 'claude' && !!n.url }; }

  async list() {
    return Promise.all(ASSISTANTS.map(async ([id, name]) => {
      const file = await this.locate(id);
      return file ? { id, name, ...await this[id](file) } : { id, name, state: 'ausente' };
    }));
  }
  async claude(file) {
    const r = await capture(this.run, file, ['auth', 'status']), j = json(r.out) ?? {};
    return r.code === 0 && j.loggedIn !== false ? { state: 'pronto', email: j.email, plan: PLAN[j.subscriptionType] } : { state: 'sem conta' };
  }
  async codex(file) {
    let account; const p = this.run(file, ['app-server'], { hold: true, onLine: (l) => { const j = json(l); if (j?.id === 2) { account = j.result?.account; p.kill(); } } });
    [...HELLO, { id: 2, method: 'account/read', params: {} }].forEach((m) => p.write(`${JSON.stringify(m)}\n`));
    const timer = setTimeout(() => p.kill(), 8000); await p.done; clearTimeout(timer);
    if (account) return { state: 'pronto', email: account.email, plan: PLAN[account.planType] };
    // versões antigas do Codex não respondem à pergunta acima
    const r = await capture(this.run, file, ['login', 'status']);
    return { state: r.code === 0 && !/not logged in/i.test(r.out) ? 'pronto' : 'sem conta' };
  }

  // Modelos e esforços que a conta pode usar, ditos pelo próprio programa: nada fixo aqui, para não envelhecer.
  // model null = o que o programa escolhe sozinho. Lista vazia: versão antiga, que não sabe dizer.
  async models(who) {
    if (!NAME[who]) throw new Error('Assistente desconhecido.');
    const file = await this.locate(who);
    if (!file) return [];
    let found = null, p;
    const line = (l) => {
      const j = json(l), list = who === 'claude' ? j?.type === 'control_response' && (j.response?.response?.models ?? []) : j?.id === 2 && (j.result?.data ?? []);
      if (list) { found = list; p.kill(); }
    };
    p = this.run(file, who === 'claude' ? ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--setting-sources=', '--strict-mcp-config'] : ['app-server'], { hold: true, onLine: line });
    (who === 'claude' ? [{ type: 'control_request', request_id: '1', request: { subtype: 'initialize' } }] : [...HELLO, { id: 2, method: 'model/list', params: {} }]).forEach((m) => p.write(`${JSON.stringify(m)}\n`));
    const timer = setTimeout(() => p.kill(), 15000); await p.done; clearTimeout(timer);
    const efforts = (l) => (l ?? []).filter((e) => EFFORTS.includes(e));
    return who === 'claude'
      ? (found ?? []).filter((m) => m.value === 'default' || okModel(m.value)).map((m) => ({ model: m.value === 'default' ? null : m.value, name: m.value === 'default' ? /^([^·]+?)\s*·/.exec(m.description ?? '')?.[1] ?? '' : m.displayName, more: !!m.overflow, efforts: efforts(m.supportedEffortLevels), best: 'medium' }))
      : (found ?? []).filter((m) => !m.hidden && okModel(m.model)).map((m, i) => ({ model: m.isDefault ? null : m.model, name: m.displayName, more: i > 3, efforts: efforts(m.supportedReasoningEfforts?.map((e) => e.reasoningEffort)), best: m.defaultReasoningEffort }));
  }

  // Começa o login no navegador. O resultado chega por notify: { login } enquanto espera; { login: null, ok | error } no fim.
  async login(who) {
    if (!NAME[who]) throw new Error('Assistente desconhecido.');
    this.cancel();
    const n = this.now = { who, step: 'abrindo', url: null }, mine = () => this.now === n;
    this.notify({ login: this.view });
    const file = await this.locate(who);
    if (!mine()) return;
    if (!file) { this.now = null; throw new Error(`O ${NAME[who]} não está instalado neste computador.`); }
    const end = (r) => { if (!mine()) return; clearTimeout(n.timer); this.now = null; n.proc?.kill(); this.notify({ login: null, who, ...r }); };
    n.timer = setTimeout(() => end({ error: 'O login demorou demais e foi cancelado. Tente de novo.' }), this.limit); n.timer.unref?.();
    const waiting = (url) => { n.url = url; n.step = 'esperando'; this.notify({ login: this.view }); };
    let refused = false;
    const line = who === 'claude' ? (l) => {
      const url = trusted(who, /https:\/\/\S+/.exec(l)?.[0]);
      if (url && !n.url) waiting(url);      // o próprio Claude já abriu o navegador
      if (/code wasn't accepted|invalid code/i.test(l)) refused = true;
    } : (l) => {
      const j = json(l);
      if (j?.id === 2) {
        const url = trusted(who, j.result?.authUrl);
        if (!url) return end({ error: 'O Codex não conseguiu começar o login. Use o terminal.' });
        waiting(url); this.browse(url).catch(() => {});
      }
      if (j?.method === 'account/login/completed') end(j.params?.success ? { ok: true } : { error: 'O login não foi concluído. Tente de novo.' });
    };
    n.proc = this.run(file, who === 'claude' ? ['auth', 'login'] : ['app-server'], { hold: true, onLine: (l) => { if (mine()) line(l); } });
    if (who === 'codex') [...HELLO, { id: 2, method: 'account/login/start', params: { type: 'chatgpt' } }].forEach((m) => n.proc.write(`${JSON.stringify(m)}\n`));
    n.proc.done.then(({ code }) => end(who === 'claude' && code === 0 ? { ok: true } : { error: refused ? 'Esse código não foi aceito. Comece o login de novo.' : 'O login não foi concluído. Tente de novo.' }));
  }
  // O navegador não conseguiu voltar sozinho: a página mostra um código de uso único, que vai direto para o programa oficial.
  code(text) {
    const c = String(text ?? '').trim();
    if (!this.view?.code) throw new Error('Comece o login de novo.');
    if (!/^[\w#.~-]{4,2000}$/.test(c)) throw new Error('Esse código não parece certo. Copie de novo da página.');
    this.now.step = 'conferindo'; this.notify({ login: this.view }); this.now.proc.write(`${c}\n`);
  }
  async again() { if (this.now?.url) await this.browse(this.now.url); }
  cancel() { const n = this.now; if (!n) return; this.now = null; clearTimeout(n.timer); n.proc?.kill(); this.notify({ login: null, who: n.who }); }
  async logout(who) {
    if (!NAME[who]) throw new Error('Assistente desconhecido.');
    const file = await this.locate(who);
    if (file && (await capture(this.run, file, who === 'claude' ? ['auth', 'logout'] : ['logout'])).code !== 0) throw new Error('Não foi possível sair da conta. Use o terminal.');
  }
}
