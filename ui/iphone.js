// Aparelhos com botão de início: borda dos lados e das pontas, em fração do lado menor da tela (as mesmas de style.css, device.css e main.js).
import { toBase64, toBlob } from './png.js';
export const BUTTON = { side: 0.076, end: 0.294 }, hasButton = (id) => id === 'iphonese';

// Lê os quadros de uma conexão (core/screen.js) e entrega os que chegaram juntos. marked: cada quadro traz na frente de qual aparelho é.
export async function readFrames(url, onFrames, marked = false) {
  const reader = (await fetch(url)).body.getReader(), head = marked ? 1 : 0;
  let buf = new Uint8Array(0);
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    const j = new Uint8Array(buf.length + value.length); j.set(buf); j.set(value, buf.length); buf = j;
    const got = new Map();
    while (buf.length >= 4 + head) {
      const n = new DataView(buf.buffer, buf.byteOffset).getUint32(head);
      if (buf.length < 4 + head + n) break;
      const who = marked ? buf[0] : 0; got.set(who, [...got.get(who) ?? [], buf.slice(4 + head, 4 + head + n)]);
      buf = buf.slice(4 + head + n);
    }
    await Promise.all([...got].map(([who, frames]) => onFrames(frames, who)));
  }
}

// A tela do iPhone: desenha os quadros e manda toque, rolagem e teclado. Serve ao iPhone fixo no NoMac, ao solto e aos vários tamanhos (model).
// O motor escurece os cantos de fora da tela. Na foto eles levam a cor do ponto mais próximo da mesma linha, como na foto de um iPhone.
export function fillCorners(p, w, h, radius) {
  const r = Math.min(w, h) * radius, size = Math.min(Math.ceil(r * 1.9), Math.floor(Math.min(w, h) / 2)), EDGE = 4; if (!(r > 1)) return;
  for (const top of [true, false]) for (const left of [true, false]) {
    const x0 = left ? 0 : w - size, y0 = top ? 0 : h - size, img = p.getImageData(x0, y0, size, size), a = img.data;
    const at = (x, y) => ((left ? x : size - 1 - x) + (top ? y : size - 1 - y) * size) * 4, dark = [0, 1, 2].map((c) => a[at(0, 0) + c]);
    // Cada diagonal começa na borda e entra na tela: o que ainda é canto recebe a cor de onde o app começa.
    for (let t = 1 - size; t < size; t++) {
      const sx = Math.max(0, t), sy = Math.max(0, -t), most = r * 0.36 * (1 - Math.abs(t) / size) + EDGE; let n = 0;
      while (n <= most && Math.max(sx, sy) + n < size && dark.every((v, c) => Math.abs(a[at(sx + n, sy + n) + c] - v) < 12)) n++;
      const end = n + EDGE; if (n > most || Math.max(sx, sy) + end >= size) continue;      // o app é da cor do canto: nada a fazer
      const from = at(sx + end, sy + end); for (let k = 0; k < end; k++) for (let c = 0; c < 3; c++) a[at(sx + k, sy + k) + c] = a[from + c];
    }
    p.putImageData(img, x0, y0);
  }
}
export function createPhone({ screen, api: call, token, model, radius = () => 0, onShape = () => {}, onFrame = () => {} }) {
  const api = (path, body) => call(path, model ? { ...body, model } : body);
  const ctx = screen.getContext('2d');
  let typing = '', typingTimer;
  const send = (cmd) => api('input', { cmd }).catch(() => {});
  // O dedo vai na hora, um pedido por vez para não trocar a ordem; enquanto um não volta, só a última posição importa.
  let queue = [], sending = false;
  async function touch(t) {
    if (t[0] === 'm' && queue.at(-1)?.[0] === 'm') queue.pop();
    queue.push(t);
    if (sending) return;
    sending = true;
    while (queue.length) { const toque = queue; queue = []; await api('input', { toque }).catch(() => {}); }
    sending = false;
  }
  let w = 0, h = 0;
  async function draw(frames) {
    const news = new Map();      // de cada faixa, só a mais nova
    for (const b of frames) {
      const f = new DataView(b.buffer, b.byteOffset, b.length);
      if (w !== f.getUint16(0) || h !== f.getUint16(2)) { w = f.getUint16(0); h = f.getUint16(2); news.clear(); }
      for (let i = 0, o = 6; i < f.getUint16(4); i++) { const size = f.getUint32(o + 2); news.set(f.getUint16(o), b.slice(o + 6, o + 6 + size)); o += 6 + size; }
    }
    if (!news.size) return;
    const parts = await Promise.all([...news].map(async ([y, png]) => [y, await createImageBitmap(new Blob([png], { type: 'image/png' }))]));
    if (screen.width !== w || screen.height !== h) {
      screen.width = w; screen.height = h;
      onShape(w / h, w, h);
    }
    for (const [y, img] of parts) { ctx.drawImage(img, 0, y); img.close(); }
    film?.draw(); onFrame();
  }
  const readScreen = () => readFrames(`/api/screen?token=${token}`, draw);
  const inside = (v, max) => Math.min(Math.max(v, 0), max - 1).toFixed(1);
  const point = (e) => { const r = screen.getBoundingClientRect(); return `${inside((e.clientX - r.left) / r.width * screen.width / 2, screen.width / 2)} ${inside((e.clientY - r.top) / r.height * screen.height / 2, screen.height / 2)}`; };
  // Alt mostra o segundo dedo, como no Simulator da Apple: espelhado no centro (pinça e giro) ou, com Shift, andando junto.
  let finger = null, gap = null; const dots = [0, 1].map(() => { const d = document.createElement('i'); d.style.cssText = 'position:fixed;z-index:9;width:30px;height:30px;margin:-15px;border-radius:50%;background:#8a8a8f80;border:1.5px solid #3c3c4399;pointer-events:none;display:none'; return d; });
  document.body.append(...dots);
  function showFingers(e) {
    const on = finger !== null ? !!gap : e.altKey && !e.ctrlKey && e.type !== 'pointerleave'; dots.forEach((d) => { d.style.display = on ? '' : 'none'; }); if (!on) return;
    const r = screen.getBoundingClientRect(), x = Math.min(Math.max(e.clientX, r.left), r.right), y = Math.min(Math.max(e.clientY, r.top), r.bottom), [dx, dy] = gap?.length ? gap : [r.left + r.right - 2 * x, r.top + r.bottom - 2 * y];
    dots.forEach((d, i) => { d.style.left = `${x + i * dx}px`; d.style.top = `${y + i * dy}px`; });
  }
  screen.onpointerdown = (e) => {
    if (e.button || finger !== null) return; screen.setPointerCapture(e.pointerId); finger = e.pointerId;
    const two = e.altKey && !e.ctrlKey, r = screen.getBoundingClientRect();
    gap = !two ? null : e.shiftKey ? [r.left + r.right - 2 * e.clientX, r.top + r.bottom - 2 * e.clientY] : [];
    touch(`${!two ? 'd' : e.shiftKey ? 'q' : 'p'} ${point(e)}`); showFingers(e);
  };
  let at = null; screen.onpointermove = (e) => { at = e; if (e.pointerId === finger) touch(`m ${point(e)}`); showFingers(e); };
  screen.onpointerup = screen.onpointercancel = (e) => { if (e.pointerId !== finger) return; finger = gap = null; touch(`u ${point(e)}`); showFingers(e); };
  screen.onpointerleave = (e) => { if (finger === null) { at = null; showFingers(e); } };
  const alt = (e) => { if (e.key === 'Alt' && at && finger === null) { e.preventDefault(); showFingers({ type: '', altKey: e.type === 'keydown', ctrlKey: e.ctrlKey, clientX: at.clientX, clientY: at.clientY }); } };
  addEventListener('keydown', alt); addEventListener('keyup', alt); addEventListener('blur', () => dots.forEach((d) => { d.style.display = 'none'; }));
  // Ctrl com a roda, ou a pinça de um trackpad (que chega ao navegador do mesmo jeito): aproxima onde o mouse está.
  let grow = 0, growTimer = null;
  function zoom(e) {
    grow -= Math.sign(e.deltaY) * Math.min(Math.abs(e.deltaY), 100) * 0.004; const where = point(e);
    growTimer ??= setTimeout(function step() {
      if (Math.abs(grow) < 0.02) { growTimer = null; return; }
      const now = Math.min(Math.max(grow, -0.7), 0.7); grow -= now; send(`pinch ${where} ${Math.exp(now).toFixed(3)} 0.12`); growTimer = setTimeout(step, 200);
    }, 40);
  }
  // Um clique da roda anda de uma vez; aqui ele vira vários passos pequenos.
  let wheel = 0, wheelTimer = null;
  screen.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (finger !== null) return;
    showFingers(e); if (e.ctrlKey) return zoom(e);
    wheel -= e.deltaY;
    const at = point(e);
    wheelTimer ??= setInterval(() => {
      const step = Math.abs(wheel) < 2 ? wheel : wheel * 0.3;
      wheel -= step;
      if (step) touch(`w ${at} 0 ${step.toFixed(1)}`);
      if (!wheel) { clearInterval(wheelTimer); wheelTimer = null; }
    }, 16);
  }, { passive: false });
  const KEYS = { Backspace: 'backspace', Enter: 'return', Escape: 'escape', ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
  const flush = () => { clearTimeout(typingTimer); if (typing) send(`type ${typing.replace(/;/g, '\\;')}`); typing = ''; };
  screen.onkeydown = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey && !e.getModifierState('AltGraph')) return;
    if (KEYS[e.key]) { flush(); send(`key ${KEYS[e.key]}`); }
    else if ([...e.key].length === 1) { typing += e.key; clearTimeout(typingTimer); typingTimer = setTimeout(flush, 40); }
    else return;
    e.preventDefault();
  };
  screen.addEventListener('paste', (e) => send(`type ${e.clipboardData.getData('text').replace(/\s+/g, ' ').replace(/;/g, '\\;')}`));
  // Foto no tamanho que a App Store aceita: PNG sem transparência, com os pontos do aparelho.
  // A tela chega a 2x; nos iPhones de 3x a foto é ampliada (402x874 pontos viram 1206x2622).
  function still() {
    const short = Math.min(screen.width, screen.height), k = short >= 760 && short <= 900 ? 1.5 : 1, c = document.createElement('canvas');
    c.width = Math.round(screen.width * k); c.height = Math.round(screen.height * k);
    const p = c.getContext('2d', { alpha: false }); p.imageSmoothingQuality = 'high'; p.drawImage(screen, 0, 0, c.width, c.height);
    fillCorners(p, c.width, c.height, radius() ?? 0);
    return c;
  }
  const photo = (name) => toBlob(still()).then((b) => save(b, `${name}.png`));
  function save(b, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
  // Vídeo da tela, em MP4 quando o Windows sabe gravar assim. Girar o aparelho no meio não corta: a imagem se ajusta ao quadro.
  let film = null;
  function record(name, onEnd = () => {}) {
    if (film) return film.stop();
    const type = ['video/mp4;codecs=avc1.640033', 'video/mp4;codecs=avc1.42E033', 'video/webm;codecs=vp9', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t));
    const c = document.createElement('canvas'), chunks = []; c.width = screen.width & ~1; c.height = screen.height & ~1;
    const p = c.getContext('2d', { alpha: false });
    const paint = () => { const k = Math.min(c.width / screen.width, c.height / screen.height), a = Math.round(screen.width * k), b = Math.round(screen.height * k); if (a !== c.width || b !== c.height) p.fillRect(0, 0, c.width, c.height); p.drawImage(screen, (c.width - a) >> 1, (c.height - b) >> 1, a, b); };
    paint();
    const flow = c.captureStream(60), tape = new MediaRecorder(flow, { mimeType: type, videoBitsPerSecond: 12e6 }), beat = setInterval(paint, 100);      // tela parada também precisa de quadros
    tape.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    tape.onstop = () => { clearInterval(beat); film = null; flow.getTracks().forEach((t) => t.stop()); save(new Blob(chunks, { type }), `${name}.${type.slice(6, 10).replace(';', '')}`); onEnd(); };
    tape.start(1000); film = { draw: paint, stop: () => { if (tape.state !== 'inactive') { paint(); setTimeout(() => tape.stop(), 120); } } };
    return film;
  }
  return { send, draw, readScreen, photo, still: () => toBase64(still()), record, get filming() { return !!film; } };
}
