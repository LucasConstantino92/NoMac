import { Tela } from './screen.js';
import { Tamanhos } from './sizes.js';
import { EventEmitter } from 'node:events';
import { share } from './phone.js';
import { readDart } from './debug/dart-layout.js';
import { CLOSED, check } from './layout.js';
import { bridge, findMetro } from './metro.js';
import { parseLive, parseProblem, parseTest } from './problems.js';

const MAX_LOG = 3000;

// Guarda o projeto aberto, a tarefa atual (building, testing) e o aparelho (off, starting, on).
export class Session extends EventEmitter {
  constructor(engine) {
    super();
    this.setMaxListeners(50);
    this.engine = engine;
    this.state = { project: null, task: null, stage: null, device: 'off', celular: null, tamanhos: [], ajuste: null, error: null, problems: [], tests: null };
    this.log = [];
    this.tela = new Tela();
    this.tamanhos = new Tamanhos(this, engine);
  }
  set(patch) { Object.assign(this.state, patch); this.emit('event', { type: 'state', state: this.state }); }
  line(text) {
    this.log.push(text); this.said = (this.said ?? 0) + 1;
    if (this.log.length > MAX_LOG) this.log.shift();
    this.emit('event', { type: 'log', text });
  }
  need() {
    const { project, task } = this.state;
    if (task) throw new Error('Já existe uma tarefa em andamento.');
    if (!project) throw new Error('Abra um projeto primeiro.');
    if (!project.runnable) throw new Error(project.reason);
    return project;
  }
  async open(project, { keep = false } = {}) {
    if (this.state.task) throw new Error('Pare a tarefa antes de abrir outro projeto.');
    if (keep) this.stopLive(); else await this.stopDevice();
    this.set({ project, error: null, problems: [], tests: null });
    this.debug?.opened(project); this.meter?.opened();
  }
  async task(name, work) {
    this.stopping = false;
    const problems = [];
    this.log = [];
    this.emit('event', { type: 'clear' });
    this.set({ task: name, error: null, problems: [], ...(name === 'testing' ? { tests: [] } : {}) });
    const onLine = (l) => {
      const p = parseProblem(l, this.state.project.dir);
      if (p && !problems.some((o) => o.file === p.file && o.line === p.line && o.message === p.message)) problems.push(p);
      const t = name === 'testing' && parseTest(l);
      if (t) this.set({ tests: [...this.state.tests, t] });
      if (/^[A-ZÀ-Ú].*\.\.\.$/.test(l)) this.set({ stage: l.slice(0, -3) });      // etapas do rn.sh
      this.line(l);
    };
    try { await work(onLine); }
    catch (e) { this.line(e.message); this.state.error = e.message; }
    this.proc = null;
    this.set({ task: null, stage: null, problems });
  }
  async wait(proc) { this.proc = proc; if (this.stopping) proc.kill(); const r = await proc.done; this.proc = null; return r; }

  // Prévia do SwiftUI: compila e desenha os #Preview do arquivo, sem mexer no iPhone ligado. Só o pedido mais novo vale.
  async preview({ file, scheme, device, dark }) {
    const project = this.need(); if (project.live) throw new Error('A prévia é para projetos em Swift.');
    if (!/\.swift$/.test(file ?? '')) throw new Error('Abra um arquivo Swift para ver a prévia.');
    const turn = this.previewTurn = (this.previewTurn ?? 0) + 1, old = () => turn !== this.previewTurn || this.state.project !== project;
    await this.previewing?.catch(() => {}); if (old() || this.state.task) return { old: true };
    const problems = [], said = [];
    const work = (async () => {
      const b = this.previewProc = this.engine.build(project, { scheme, onLine: (l) => { said.push(l); const p = parseProblem(l, project.dir); if (p && !problems.some((o) => o.file === p.file && o.line === p.line && o.message === p.message)) problems.push(p); } }), r = await b.done;
      if (old() || this.state.task) return { old: true };
      if (JSON.stringify(problems) !== JSON.stringify(this.state.problems)) this.set({ problems });
      if (r.code !== 0 || !r.app) return { failed: true, text: problems.some((p) => p.kind === 'error') ? null : r.error ?? said.filter((l) => /error/i.test(l)).at(-1) ?? 'A compilação falhou.' };
      const items = [], out = { items, others: [] };
      const p = this.previewProc = this.engine.previews(r.app, file, { device, dark, onLine: (l) => { if (!l.startsWith('NOMAC-PREVIA ')) return; const o = JSON.parse(l.slice(13)); if (o.lista) { items.push(...o.lista); out.others = o.outros; } else Object.assign(items.find((i) => i.n === o.n) ?? {}, o); } });
      const late = setTimeout(() => p.kill(), 40000); await p.done; clearTimeout(late);
      return old() ? { old: true } : out;
    })();
    this.previewing = work; return work.finally(() => { if (this.previewing === work) this.previewing = this.previewProc = null; });
  }
  // metro: o servidor que a pessoa já abriu no terminal ({ port, host }); sem ele, o NoMac liga o seu.
  launch({ device, scheme, metro }) {
    const project = this.need();
    return this.task('building', async (onLine) => {
      this.previewTurn = (this.previewTurn ?? 0) + 1; await this.previewing?.catch(() => {});
      const t0 = Date.now();
      let pack = null;
      const r = await this.wait(this.engine.build(project, { scheme, onLine: (l) => { pack ??= l.match(/\/packages\/checkouts\/([^/@]+)@[^/]*\/.*: error: /)?.[1] ?? null; onLine(l); } }));
      if (this.stopping) return;
      if (r.code !== 0 && pack) throw new Error(`O pacote ${pack} ainda não funciona no simulador do NoMac. Tire ele em Ajustes do app para continuar.`);
      if (r.code !== 0) throw new Error(r.error ?? 'A compilação falhou.');
      if (!r.app) throw new Error('A compilação terminou, mas este esquema não gerou um app.');
      this.line(`Compilado em ${((Date.now() - t0) / 1000).toFixed(1)} s`);
      const mine = this.live?.metro, want = metro ?? mine;
      if (mine && (mine.port !== want.port || !await findMetro(mine.port))) this.stopLive(); else if (metro && this.live && !mine) this.stopLive();
      if (project.live && !this.live) await this.startLive(project, metro);
      if (this.stopping) return;
      const same = this.phone && this.model === device;
      if (!same) await this.stopDevice({ keepLive: true });
      const espera = await this.debug?.before(r.app);
      if (same && this.phone) this.phone.send({ app: r.app, espera }); else this.startDevice(device, r.app, espera);
      this.debug?.launched(r.app); this.tamanhos.launch(r.app);
    });
  }
  test({ device, scheme }) {
    const project = this.need();
    return this.task('testing', async (onLine) => {
      const r = await this.wait(this.engine.test(project, { device, scheme, onLine }));
      if (this.stopping) return;
      const failed = this.state.tests.filter((t) => !t.ok).length;
      if (r.code !== 0) throw new Error(r.error ?? (failed ? `${failed} de ${this.state.tests.length} testes falharam.` : 'Os testes não chegaram ao fim. Veja o registro.'));
    });
  }
  // Servidor que troca o JavaScript no app aberto a cada arquivo salvo.
  async startLive(project, metro) {
    let ready;
    const up = new Promise((r) => { ready = r; });
    const connect = metro ? (o) => (this.engine.bridge ?? bridge)(metro, o) : (o) => this.engine.live(project, o);
    const live = connect({ onLine: (l) => {
      if (l === 'NOMAC-OCUPADA') this.line('A porta do Metro já está em uso no Linux. Feche o outro servidor e aperte i de novo.');
      if (l.startsWith('NOMAC-VM ')) return void this.debug?.vm(l.slice(9).trim());
      if (l === 'NOMAC-VIVO') { this.line('Edição ao vivo ligada.'); return ready(true); }
      this.line(l);
      if (this.live !== live) return;
      const p = parseLive(l, project.dir);
      if (p === 'ok') { if (this.state.problems.length && !this.state.task) this.set({ problems: [] }); }
      else if (p && !this.state.problems.some((o) => o.file === p.file && o.line === p.line)) this.set({ problems: [...this.state.problems, p] });
    } });
    live.metro = metro; this.live = this.proc = live;
    live.done.then(() => { if (this.live === live) { this.live = null; this.unshare(); if (this.phone) this.line('A edição ao vivo parou. Execute de novo para ligar.'); } ready(false); });
    const ok = await up;
    this.proc = null;
    if (!ok && !this.stopping) throw new Error('Não foi possível ligar a edição ao vivo. Veja o registro.');
  }
  // O Metro não avisa quando um erro foi corrigido, só quando existe: salvar limpa o arquivo, e o erro volta se continuar lá.
  saved(file) {
    const { problems, task } = this.state, left = problems.filter((p) => p.file !== file);
    if (this.live && !task && left.length < problems.length) this.set({ problems: left });
  }
  stopLive() { const { live } = this; this.live = null; this.unshare(); live?.kill(); }
  // iPhone de verdade, pela rede: abre no Expo Go o mesmo app que está rodando aqui.
  async shareLive(opts) {
    if (this.state.project?.kind !== 'expo') throw new Error('Só projetos Expo abrem no iPhone por Wi-Fi.');
    if (!this.live) throw new Error('Execute o app antes de abrir no iPhone.');
    if (this.shared) return;
    const s = this.shared = await share({ ...opts, onPhone: () => { this.line('iPhone conectado.'); if (this.shared === s) this.set({ celular: { ...this.state.celular, on: true } }); } });
    this.set({ celular: { url: s.url, qr: s.qr, on: false } });
  }
  unshare() { this.shared?.close(); this.shared = null; if (this.state.celular) this.set({ celular: null }); }
  // Liga o iPhone sozinho, com ou sem projeto aberto; se o aparelho for outro, troca.
  async power(device) {
    if (this.state.task) throw new Error('Já existe uma tarefa em andamento.');
    if (this.phone && this.model === device) return;
    await this.stopDevice();
    this.set({ error: null });
    this.startDevice(device);
  }
  startDevice(model, app, espera) {
    this.model = model;
    const phone = this.engine.device(model, app, {
      lang: this.lang, espera, ajuste: this.ajustes,
      onLine: (l) => { if (l.startsWith('NOMAC-LAYOUT ')) return void this.reading?.(JSON.parse(l.slice(13))); const c = l.match(/crash report written to .*\/([^/]+\.ips)$/); if (c) { this.reasons = { ...this.reasons, [c[1]]: this.fatal() }; this.set({ falha: c[1] }); } this.waiting(l); this.line(l); },
      onFrame: (f) => {
        if (this.phone !== phone) return;
        const ys = this.tela.add(f);
        if (this.state.device !== 'on') this.set({ device: 'on' });
        this.emit('frame', ys);
      },
    });
    this.phone = phone; this.tela.clear();
    this.set({ device: 'starting', modelo: model });
    phone.done.then((r) => {
      if (this.phone !== phone) return;
      this.phone = null; this.posicao = null; this.tamanhos.close();
      this.stopLive(); this.debug?.closed();
      this.set({ device: 'off', espera: null, ajuste: null, error: r.code === 0 ? this.state.error : 'O simulador fechou sozinho. Veja o registro.' });
    });
  }
  // O que o iPhone baixa na primeira vez que um app precisa (engine/agent.py) aparece no alto, para a pessoa saber por que o app ainda não abriu.
  waiting(l) {
    if (/^Preparando .*\(só na primeira vez\)/.test(l)) this.set({ espera: l.replace(/\.+$/, '') });
    else if (this.state.espera && (/isim: launching (?!Home Screen)/.test(l) || /^(?:Câmera, vídeo e som|Páginas web) prontas?|^Não foi possível preparar os sensores|^(?:Este Linux não permite|Não foi possível|Os pacotes das)/.test(l))) this.set({ espera: null });
  }
  async stopDevice({ keepLive } = {}) {
    const { phone } = this;
    if (!keepLive) { this.stopLive(); this.tamanhos.close(); this.posicao = null; }
    if (!phone) return;
    this.phone = null;
    await this.debug?.closed();
    phone.end();
    let timer;
    await Promise.race([phone.done, new Promise((r) => { timer = setTimeout(r, 5000); })]);
    clearTimeout(timer);
    phone.kill();
    this.set({ device: 'off', espera: null, ...(keepLive ? {} : { ajuste: null }) });
  }
  async stop() {
    if (this.state.task) this.stopping = true;      // vale mesmo antes de o primeiro programa abrir
    if (this.proc) { this.stopping = true; this.proc.kill(); }
    else await this.stopDevice();
  }
  // Internet, tamanho da letra e acessibilidade, em todos os aparelhos ligados. Vale até desligar o iPhone.
  adjust(ajuste) {
    this.phone?.send({ ajuste: ajuste ?? {} });
    for (const id of this.tamanhos.on.keys()) this.tamanhos.send(id, { ajuste: ajuste ?? {} });
    this.set({ ajuste });
  }
  // Como a pessoa segura o iPhone, em graus a partir dele em pé: frente, girar e lado. Os sensores de movimento seguem.
  hold(posicao) {
    this.posicao = posicao?.some((g) => g) ? posicao : null;
    for (const send of [(m) => this.phone?.send(m), ...[...this.tamanhos.on.keys()].map((id) => (m) => this.tamanhos.send(id, m))]) send({ posicao: this.posicao ?? [0, 0, 0] });
  }
  get ajustes() { return this.posicao ? { ...this.state.ajuste, posicao: this.posicao } : this.state.ajuste; }
  // O Swift escreve o motivo no registro logo antes de parar.
  fatal() { return this.log.slice(-20).map((l) => l.match(/(?:Fatal error|Precondition failed|Assertion failed)(?:: (.+))?$/)).filter(Boolean).at(-1)?.[0].replace(/^Fatal error: /, '') ?? null; }
  // Problemas de layout da tela aberta; sem app na tela, só o lembrete de conferir.
  async layout() {
    const { phone, model } = this; if (!phone || this.state.device !== 'on' || this.state.task) return [CLOSED];
    this.layoutWork ??= new Promise((done) => { const late = setTimeout(done, 5000); this.reading = (text) => { clearTimeout(late); done(text); }; phone.send({ layout: true }); }).finally(() => { this.layoutWork = this.reading = null; });
    const text = await this.layoutWork, dart = this.state.project?.kind === 'flutter' && this.debug?.url; if (!text) return [CLOSED];
    return check(dart ? await readDart(dart).catch((e) => { this.line(`Layout: ${e.message}`); return ''; }) : text, model);
  }
  // model: um dos outros tamanhos abertos ao lado; sem ele, o iPhone principal.
  to(model, o) { if (model && model !== this.model) this.tamanhos.send(model, o); else this.phone?.send(o); }
  input(cmd, model) { this.to(model, { cmd }); }
  // Dedo ao vivo: "d X Y" aperta, "m X Y" move, "u X Y" solta, "w X Y DX DY" rola, em pontos da tela. "p" e "q" apertam com dois dedos (engine/touch.c).
  touch(list, model) { const ok = list.filter((t) => /^(?:[dmupq]( -?\d+(\.\d+)?){2}|w( -?\d+(\.\d+)?){4})$/.test(t)); if (ok.length) this.to(model, { toque: ok }); }
}
