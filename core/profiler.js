import { attachDart } from './debug/dart.js';
import { attachJs } from './debug/js.js';
import { findMetro } from './metro.js';

const JANK = 100;
// Junta as pilhas colhidas em duas respostas: quais funções da pessoa mais ocuparam o app e o que ele fazia em cada travada.
export function digest({ quadros = [], amostras = [], passo: period = 10 }) {
  // No JavaScript cada amostra para o app por um instante: o intervalo é maior que o tempo que ele trabalhou.
  const slow = period > 20, near = slow ? period * 4 : period * 3;
  const fns = new Map(), key = (q) => `${q.arquivo}|${q.de === 'JavaScript' ? '' : q.linha}|${q.nome.split('.').pop()}`; let total = 0;
  // Uma amostra vale até a próxima, se ela veio logo: o que passa disso é descanso.
  const cost = amostras.map(([t], i) => { const gap = (amostras[i + 1]?.[0] ?? Infinity) - t; return gap > near ? period / 2 : slow ? Math.min(gap, period) : Math.max(gap, 0); });
  amostras.forEach(([, s], i) => {
    total += cost[i]; const seen = new Set(); let first = true;
    for (const n of s) {
      const q = quadros[n]; if (!q?.arquivo) continue;
      const k = key(q), f = fns.get(k) ?? { nome: q.nome, arquivo: q.arquivo, linha: q.linha, ms: 0, proprio: 0 };
      if (!seen.has(k)) { seen.add(k); f.ms += cost[i]; } if (first) { f.proprio += cost[i]; first = false; } fns.set(k, f);
    }
  });
  const runs = []; let at = 0;
  for (let i = 1; i <= amostras.length; i += 1) {
    if (i < amostras.length && amostras[i][0] - amostras[i - 1][0] <= near) continue;
    const t = amostras[at]?.[0], ms = !amostras.length ? 0 : slow ? cost.slice(at, i).reduce((a, b) => a + b, 0) : amostras[i - 1][0] - t + period;
    if (ms >= JANK) {
      const count = new Map(); for (let j = at; j < i; j += 1) { const q = amostras[j][1].map((n) => quadros[n]).find((x) => x?.arquivo); if (q) { const k = key(q), c = count.get(k) ?? { q, n: 0 }; c.n += 1; count.set(k, c); } }
      const top = [...count.values()].sort((a, b) => b.n - a.n)[0]; runs.push({ t, ms, ...(top ? { nome: top.q.nome, arquivo: top.q.arquivo, linha: top.q.onde ?? top.q.linha } : {}) });
    }
    at = i;
  }
  return { total: Math.round(total), funcoes: [...fns.values()].map((f) => ({ ...f, ms: Math.round(f.ms), proprio: Math.round(f.proprio) })).sort((a, b) => b.ms - a.ms).slice(0, 40), travadas: runs };
}
// A mesma travada pode aparecer nas duas medidas (a da tela e a do código): fica uma, com a função quando souber.
export function join(a, b) {
  const out = a.map((x) => ({ ...x }));
  for (const y of b) { const x = out.find((o) => y.t < o.t + o.ms && o.t < y.t + y.ms); if (!x) out.push(y); else if (!x.nome && y.nome) Object.assign(x, { nome: y.nome, arquivo: y.arquivo, linha: y.linha }); }
  return out.sort((x, y) => x.t - y.t);
}

export class Medidor {
  constructor({ session, engine, backends = {}, metro = findMetro }) { Object.assign(this, { session, engine, metro }); this.with = { js: attachJs, dart: attachDart, ...backends }; this.turn = 0; session.meter = this; }
  set(patch) { this.view = { ...this.view, ...patch }; this.session.set({ perf: this.view }); }
  opened() { this.cut(); this.session.set({ perf: null }); }
  cut() { this.turn += 1; this.proc?.kill(); this.proc = null; this.own?.end().catch(() => {}); this.own = this.code = null; clearTimeout(this.limit); }
  async start() {
    const { debug } = this.session, { project, device } = this.session.state, { app } = debug;
    if (this.proc) return; if (!app || device !== 'on') throw new Error('Execute o app primeiro.');
    if (debug.view.status === 'parado') throw new Error('O app está parado no depurador. Continue e meça de novo.');
    if (debug.kind === 'swift' && debug.back) throw new Error('Desligue o depurador para medir.');
    this.cut(); const mine = this.turn, js = debug.kind === 'js', swift = debug.kind === 'swift'; let over;
    this.done = new Promise((r) => { over = r; });
    this.set({ status: 'medindo', desde: Date.now(), pontos: [], travadas: [], funcoes: null, total: 0, aviso: null });
    this.proc = this.engine.measure(app.split('/').pop(), project.dir, !js, { onLine: (l) => {
      if (mine !== this.turn || !l.startsWith('NOMAC-MEDE ')) return; const m = JSON.parse(l.slice(11));
      if (m.e === 'tique') this.set({ pontos: [...this.view.pontos, m.fechado ? { t: m.t } : { t: m.t, cpu: m.cpu, mem: m.mem }].slice(-600), fechado: !!m.fechado });
      else if (m.e === 'travou') this.set({ travadas: [...this.view.travadas, { t: m.t, ms: m.ms }].slice(-200) });
      else if (m.e === 'aviso') this.set({ aviso: m.texto }); else if (m.e === 'fim') over(m);
    } });
    this.proc.done.then(() => over({}));
    this.limit = setTimeout(() => this.stop().catch(() => {}), 180000);
    if (!swift) this.code = this.listen(debug, project).catch((e) => { if (mine === this.turn) this.set({ aviso: e.message }); return null; });
  }
  // Expo, React Native e Flutter: quem sabe o nome das funções é o próprio app.
  async listen(debug, project) {
    const mine = this.turn; let { back } = debug;
    if (!back) {
      const on = { parou: () => mine !== this.turn, parado() {}, rodando() {}, pontos() {}, fim() {} };
      if (debug.kind === 'dart') { if (!debug.url) throw new Error('O app Flutter ainda está abrindo. Tente de novo.'); back = await this.with.dart({ url: debug.url, name: project.pkg ?? project.name, on, quiet: true }); }
      else { const m = this.session.live?.metro, port = m?.port ?? 8081, host = m?.host ?? await this.metro(port); if (!host) throw new Error('O servidor do app não respondeu.'); back = await this.with.js({ base: `http://${host.includes(':') ? `[${host}]` : host}:${port}`, on, quiet: true }); }
      if (mine !== this.turn) { back.end().catch(() => {}); return null; } this.own = back;
    }
    if (back.names) return { names: back.names }; const mark = await back.profile.start(); return { stop: () => back.profile.stop(mark) };
  }
  async stop() {
    if (!this.proc || this.view.status !== 'medindo') return; const mine = this.turn; clearTimeout(this.limit); this.set({ status: 'juntando' });
    const back = await this.code; this.proc?.write('parar\n');
    let late; const [m, code] = await Promise.all([Promise.race([this.done, new Promise((r) => { late = setTimeout(() => r({}), 40000); })]), back?.stop?.().catch((e) => { this.set({ aviso: e.message }); return null; })]); clearTimeout(late);
    if (back?.names) await back.names({ quadros: [], ...m }).catch((e) => this.set({ aviso: e.message }));
    if (mine !== this.turn) return;
    const d = digest(code ?? m); this.cut();
    this.set({ status: 'pronto', total: d.total, funcoes: d.funcoes, travadas: join(this.view.travadas, d.travadas) });
  }
}
