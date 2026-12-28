// Pedidos que um iPhone recebe de fora: notificação, link, localização, pouca memória, Face ID.
export const LUGARES = [['São Paulo', -23.561414, -46.655881], ['Rio de Janeiro', -22.951916, -43.210487], ['Porto Alegre', -30.034647, -51.217658], ['Lisboa', 38.707751, -9.136592], ['Madrid', 40.416775, -3.70379], ['Nova York', 40.758, -73.9855], ['Cupertino', 37.334606, -122.009102], ['Tóquio', 35.658034, 139.701636]];
const SPEED = { andar: 1.4, dirigir: 16.7 };          // metros por segundo
export const LETRAS = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL', 'AccessibilityM', 'AccessibilityL', 'AccessibilityXL', 'AccessibilityXXL', 'AccessibilityXXXL'], REDES = ['normal', 'lenta', 'pessima', 'sem'];
const PADRAO = { rede: 'normal', letra: 'L', negrito: false, contraste: false, movimento: false };
const ACTIONS = { memoria: 'memorywarning', agitar: 'shake', rosto: 'biometry match', 'rosto-errado': 'biometry nomatch' };

export function payload({ title, body, badge, data }) {
  let extra = {};
  if (String(data ?? '').trim()) {
    try { extra = JSON.parse(data); } catch { throw new Error('Os dados extras precisam ser um JSON válido.'); }
    if (!extra || typeof extra !== 'object' || Array.isArray(extra)) throw new Error('Os dados extras precisam ser um JSON válido.');
    if (extra.aps) return extra;                       // a pessoa colou a notificação inteira
  }
  const alert = { title: String(title ?? '').slice(0, 200), body: String(body ?? '').slice(0, 1000) };
  if (!alert.title && !alert.body) throw new Error('Escreva um título ou um texto.');
  const n = badge === '' || badge === undefined || badge === null ? null : Number(badge);
  if (n !== null && !(Number.isInteger(n) && n >= 0)) throw new Error('O número do ícone precisa ser inteiro.');
  return { ...extra, aps: { alert, sound: 'default', ...(n === null ? {} : { badge: n }) } };
}
export function point(lat, lon) {
  const [a, b] = [lat, lon].map((x) => Number(String(x ?? '').trim().replace(',', '.')));
  if (![lat, lon].every((x) => String(x ?? '').trim()) || !(Math.abs(a) <= 90) || !(Math.abs(b) <= 180)) throw new Error('A latitude vai de -90 a 90 e a longitude de -180 a 180.');
  return [a, b];
}
const meters = (a, b) => Math.hypot(b[0] - a[0], (b[1] - a[1]) * Math.cos((a[0] * Math.PI) / 180)) * 111320;
// Pontos de um arquivo GPX, cada um com os segundos desde o começo: pelos horários do arquivo ou, se faltar algum, na velocidade de dirigir.
export function track(gpx) {
  const text = String(gpx ?? ''), tag = ['trkpt', 'rtept', 'wpt'].find((t) => new RegExp(`<${t}\\s`).test(text));       // trilha, rota ou pontos soltos
  if (!tag) throw new Error('O arquivo não tem pontos de trajeto.');
  const read = (p, name) => p.match(new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)`))?.[1];
  const points = text.split(new RegExp(`<${tag}\\s`)).slice(1).map((p) => ({ at: point(read(p, 'lat'), read(p, 'lon')), time: Date.parse(p.match(/<time>([^<]*)/)?.[1]) / 1000 }));
  const timed = points.at(-1).time > points[0].time && points.every((p, i) => !i || p.time >= points[i - 1].time);
  let s = 0;
  return points.map(({ at, time }, i) => {
    if (i) s += meters(points[i - 1].at, at) / SPEED.dirigir;
    return { at, s: timed ? time - points[0].time : s };
  });
}
// Onde se está depois de `s` segundos, em linha reta de um ponto ao outro.
function along(path, s) {
  const i = path.findIndex((p) => p.s > s); if (i < 0) return path.at(-1).at;
  const a = path[i - 1], b = path[i], done = (s - a.s) / (b.s - a.s);
  return a.at.map((v, k) => v + (b.at[k] - v) * done);
}

export class Simular {
  constructor(session, { every = 1000 } = {}) { Object.assign(this, { session, every, place: null, move: null }); }
  need() { if (this.session.state.device !== 'on') throw new Error('Ligue o iPhone primeiro.'); }
  // O iPhone diz no registro quando não aceitou o pedido; espera um instante por isso.
  async check(said, ms = 900) {
    let hit = null; const on = (e) => { if (e.type === 'log') hit ??= said.find(([re]) => re.test(e.text))?.[1] ?? null; };
    this.session.on('event', on);
    try { for (let t = 0; t < ms && !hit; t += 60) await new Promise((r) => setTimeout(r, 60)); } finally { this.session.off('event', on); }
    if (hit) throw new Error(hit);
  }
  async push(b) { this.need(); const p = payload(b); if (b.home) this.session.input('home'); this.session.phone.send({ push: p }); await this.check([[/notifications are not allowed/, 'O app não tem permissão para notificações. Toque em Permitir quando ele pedir.'], [/Execute um app antes/, 'Execute um app antes de mandar uma notificação.']]); }
  async link(url) {
    this.need(); const u = String(url ?? '').trim();
    if (!/^[A-Za-z][\w+.-]*:\S+$/.test(u) || u.length > 4000) throw new Error('Escreva o link inteiro, como meuapp://produto/10 ou https://site.com.');
    this.session.input(`openurl ${u}`); await this.check([[/no app (?:for|handles|registered)|openurl.*(?:no app|not handled|unhandled|failed)/i, 'Nenhum app do iPhone abre esse link.']]);
  }
  async action(what) { this.need(); if (!Object.hasOwn(ACTIONS, what)) throw new Error('Ação desconhecida.'); this.session.input(ACTIONS[what]); if (what.startsWith('rosto')) await this.check([[/no scan in progress/, 'O app não está pedindo o Face ID agora.']], 500); }
  // Internet do iPhone, tamanho da letra e acessibilidade: o que não vier fica como estava.
  adjust(patch) {
    this.need(); const now = { ...PADRAO, ...this.session.state.ajuste };
    for (const k of Object.keys(PADRAO)) if (patch[k] !== undefined) now[k] = typeof PADRAO[k] === 'boolean' ? !!patch[k] : patch[k];
    if (!REDES.includes(now.rede) || !LETRAS.includes(now.letra)) throw new Error('Ação desconhecida.');
    this.session.adjust(Object.keys(PADRAO).every((k) => now[k] === PADRAO[k]) ? null : now); return {};
  }
  // Inclinar, girar e virar o iPhone na mão, em graus a partir dele em pé.
  hold({ frente = 0, girar = 0, lado = 0 }) {
    this.need(); const p = [frente, girar, lado].map(Number);
    if (!p.every((g) => Math.abs(g) <= 180)) throw new Error('Ação desconhecida.');
    this.session.hold(p); return { posicao: p };
  }
  // move: fica se deslocando a partir do ponto, como o "Freeway Drive" do Simulator da Apple.
  location({ lat, lon, move }) {
    this.need(); clearInterval(this.timer); this.move = null;
    if (lat === null || lat === undefined) { this.place = null; this.session.input('location none'); return this.view; }
    this.place = point(lat, lon); this.tell();
    if (Object.hasOwn(SPEED, move ?? '')) {
      this.move = move; let turn = 0;
      this.timer = setInterval(() => {
        if (this.session.state.device !== 'on') { clearInterval(this.timer); this.move = null; return; }
        turn += this.every / 1000; const angle = Math.sin(turn / 40) * 1.2, step = (SPEED[move] * this.every) / 1000 / 111320;
        this.place = [this.place[0] + Math.cos(angle) * step, this.place[1] + (Math.sin(angle) * step) / Math.max(0.05, Math.cos((this.place[0] * Math.PI) / 180))]; this.tell();
      }, this.every); this.timer.unref?.();
    }
    return this.view;
  }
  // Segue os pontos de um arquivo GPX e fica no último.
  route({ gpx }) {
    const path = track(gpx), [lat, lon] = path[0].at; let s = 0;
    this.location({ lat, lon }); this.move = 'gpx';
    this.timer = setInterval(() => {
      if (this.session.state.device !== 'on' || s >= path.at(-1).s) { clearInterval(this.timer); this.move = null; return; }
      s += this.every / 1000; this.place = along(path, s); this.tell();
    }, this.every); this.timer.unref?.();
    return this.view;
  }
  tell() { this.session.input(`location ${this.place[0].toFixed(6)} ${this.place[1].toFixed(6)}`); }
  get view() { return { place: this.place, move: this.move }; }
}
