// A página que o iPhone de verdade abre (core/mirror.js): mostra a tela do simulador e devolve os dedos.
(() => {
  const $ = (id) => document.getElementById(id), screen = $('tela'), ctx = screen.getContext('2d'), me = Math.random().toString(36).slice(2, 12).padEnd(8, '0'), wait = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
  const full = navigator.standalone === true;
  let shown = 'liga', round = 0;      // o canto do aparelho, em fração do lado menor
  const tell = (how) => { shown = how; $('aviso').hidden = !how; $('bolha').hidden = !!how; if (how) document.querySelectorAll('#aviso [data-liga]').forEach((e) => { e.textContent = e.dataset[how]; }); };
  function fit() { const W = innerWidth, H = document.documentElement.clientHeight, k = Math.min(W / screen.width, H / screen.height), w = screen.width * k, h = screen.height * k; Object.assign(screen.style, { width: `${w}px`, height: `${h}px`, left: `${(W - w) / 2}px`, top: `${(H - h) / 2}px`, borderRadius: `${Math.min(w, h) * round * 1.1}px` }); }
  addEventListener('resize', fit);

  async function draw(buf) {
    const f = new DataView(buf), w = f.getUint16(0), h = f.getUint16(2), parts = [];
    for (let i = 0, o = 6, n = f.getUint16(4); i < n; i++) { const size = f.getUint32(o + 2); parts.push([f.getUint16(o), new Blob([new Uint8Array(buf, o + 6, size)], { type: 'image/png' })]); o += 6 + size; }
    const ready = await Promise.all(parts.map(async ([y, b]) => [y, await createImageBitmap(b)]));
    if (screen.width !== w || screen.height !== h) { screen.width = w; screen.height = h; fit(); }
    for (const [y, img] of ready) { ctx.drawImage(img, 0, y); img.close(); }
    if (shown) tell('');
  }
  // Pede o próximo quadro assim que recebe um, enquanto desenha o que chegou. Depois de uma falha pede a tela inteira.
  async function watch() {
    let fresh = true, bad = 0, drawing = Promise.resolve();
    for (;;) {
      if (document.hidden) { await new Promise((ok) => { document.addEventListener('visibilitychange', ok, { once: true }); }); fresh = true; continue; }
      try {
        const r = await fetch(`s?c=${me}${fresh ? '&n=1' : ''}`, { cache: 'no-store', signal: AbortSignal.timeout(25000) });
        if (r.status !== 200 && r.status !== 204) throw new Error(r.status);
        const curve = Number(r.headers.get('x-canto') ?? round); if (curve !== round) { round = curve; fit(); }
        const buf = r.status === 200 ? await r.arrayBuffer() : null; fresh = false; bad = 0; await drawing;
        if (buf) { drawing = draw(buf); drawing.catch(() => { fresh = true; }); } else if (r.headers.get('x-iphone') === 'off') { fresh = true; tell('parado'); }
      } catch { fresh = true; if (++bad > 1) tell('fora'); await wait(Math.min(400 * bad, 3000)); }
    }
  }

  // Um pedido por vez, para os dedos não trocarem de ordem. Enquanto um não volta, só a última posição importa.
  let queue = [], busy = false;
  async function send(o) {
    const last = queue.at(-1);
    if (o.t && last?.t) { if (o.t[0][0] === 'm' && last.t.at(-1)[0] === 'm') last.t.pop(); last.t.push(...o.t); } else queue.push(o);
    if (busy) return; busy = true;
    while (queue.length) await fetch('i', { method: 'POST', body: JSON.stringify(queue.shift()), signal: AbortSignal.timeout(5000) }).catch(() => {});
    busy = false;
  }
  const at = (e) => { const r = screen.getBoundingClientRect(), p = (v, a, s, m) => Math.min(Math.max((v - a) / s * m, 0), m - 1).toFixed(1); return `${p(e.clientX, r.left, r.width, screen.width / 2)} ${p(e.clientY, r.top, r.height, screen.height / 2)}`; };
  // O dedo espera um instante antes de apertar: se o segundo vier junto, é uma pinça e não um toque.
  const fingers = new Map(); let first = null, held = null, pinch = null;
  const press = () => { if (!held) return; clearTimeout(held.timer); send({ t: [`d ${held.at}`] }); held = null; };
  const spread = () => { const [a, b] = [...fingers.values()]; return { gap: Math.max(Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), 20), mid: at({ clientX: (a.clientX + b.clientX) / 2, clientY: (a.clientY + b.clientY) / 2 }).split(' ').map(Number) }; };
  const grow = () => { if (!pinch) return; const { gap, mid } = spread(), k = gap / pinch.gap; if (Math.abs(Math.log(k)) < 0.03) return; pinch.gap = gap; send({ pinch: [...mid, k] }); };
  screen.addEventListener('pointerdown', (e) => {
    screen.setPointerCapture(e.pointerId); fingers.set(e.pointerId, e);
    if (fingers.size === 1) { first = e.pointerId; held = { at: at(e), timer: setTimeout(press, 30) }; }
    else if (fingers.size === 2) { if (held) { clearTimeout(held.timer); held = null; } else if (first !== null) send({ t: [`u ${at(fingers.get(first))}`] }); first = null; pinch = { gap: spread().gap, clock: setInterval(grow, 200) }; }
  });
  screen.addEventListener('pointermove', (e) => { if (!fingers.has(e.pointerId)) return; const was = fingers.get(e.pointerId); if (e.pointerId === first && held && Math.hypot(e.clientX - was.clientX, e.clientY - was.clientY) < 2) return; fingers.set(e.pointerId, e); if (e.pointerId === first) { press(); send({ t: [`m ${at(e)}`] }); } });
  const lift = (e) => { if (!fingers.has(e.pointerId)) return; if (pinch) { grow(); clearInterval(pinch.clock); pinch = null; } fingers.delete(e.pointerId); if (e.pointerId === first) { press(); send({ t: [`u ${at(e)}`] }); first = null; } };
  screen.addEventListener('pointerup', lift); screen.addEventListener('pointercancel', lift);
  for (const n of ['touchstart', 'touchmove', 'gesturestart', 'contextmenu']) document.addEventListener(n, (e) => { if (e.target === screen || n !== 'touchstart') e.preventDefault(); }, { passive: false });

  // A bolinha: um toque abre o menu, arrastar tira da frente.
  let drag = null; const ball = $('bolha');
  ball.addEventListener('pointerdown', (e) => { ball.setPointerCapture(e.pointerId); const r = ball.getBoundingClientRect(); drag = { x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, moved: false }; });
  ball.addEventListener('pointermove', (e) => { if (!drag) return; drag.moved ||= Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 8; if (drag.moved) Object.assign(ball.style, { right: 'auto', left: `${Math.min(Math.max(e.clientX - drag.dx, 0), innerWidth - 44)}px`, top: `${Math.min(Math.max(e.clientY - drag.dy, 0), innerHeight - 44)}px` }); });
  ball.addEventListener('pointerup', () => { if (drag && !drag.moved) setTimeout(() => { $('menu').hidden = false; }); drag = null; });
  $('menu').addEventListener('click', (e) => { $('menu').hidden = true; const go = e.target.dataset.go; if (go) send({ go }); if (e.target.id === 'escrever') { $('texto').value = '.'; $('texto').focus({ preventScroll: true }); } });
  // O teclado do iPhone escreve no app do simulador. O ponto guardado na caixa é o que faz a tecla de apagar avisar.
  $('texto').addEventListener('beforeinput', (e) => {
    if (e.isComposing) return; e.preventDefault();
    if (/^delete/.test(e.inputType)) send({ key: 'backspace' }); else if (/^insert(LineBreak|Paragraph)/.test(e.inputType)) send({ key: 'return' }); else { const t = e.data ?? e.dataTransfer?.getData('text/plain'); if (t) send({ text: t }); }
  });
  $('texto').addEventListener('compositionend', (e) => { if (e.data) send({ text: e.data }); $('texto').value = '.'; });

  let seen = false; try { seen = !!localStorage.getItem('dica'); } catch { /* aba privada */ }
  $('dica').hidden = full || seen; $('dica').querySelector('button').onclick = () => { $('dica').hidden = true; try { localStorage.setItem('dica', '1'); } catch { /* aba privada */ } };
  tell('liga'); fit(); watch();
})();
