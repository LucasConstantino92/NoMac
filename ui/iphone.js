// A tela do iPhone: desenha os quadros e manda toque, rolagem e teclado. Serve ao iPhone fixo no NoMac e ao solto.
export function createPhone({ screen, api, token, onShape = () => {}, onFrame = () => {} }) {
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
  async function readScreen() {
    const reader = (await fetch(`/api/screen?token=${token}`)).body.getReader();
    let buf = new Uint8Array(0), w = 0, h = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      const j = new Uint8Array(buf.length + value.length); j.set(buf); j.set(value, buf.length); buf = j;
      const news = new Map();      // de cada faixa, só a mais nova
      while (buf.length >= 4) {
        const n = new DataView(buf.buffer, buf.byteOffset).getUint32(0);
        if (buf.length < 4 + n) break;
        const f = new DataView(buf.buffer, buf.byteOffset + 4, n);
        if (w !== f.getUint16(0) || h !== f.getUint16(2)) { w = f.getUint16(0); h = f.getUint16(2); news.clear(); }
        for (let i = 0, o = 6; i < f.getUint16(4); i++) { const size = f.getUint32(o + 2); news.set(f.getUint16(o), buf.slice(4 + o + 6, 4 + o + 6 + size)); o += 6 + size; }
        buf = buf.slice(4 + n);
      }
      if (!news.size) continue;
      const parts = await Promise.all([...news].map(async ([y, png]) => [y, await createImageBitmap(new Blob([png], { type: 'image/png' }))]));
      if (screen.width !== w || screen.height !== h) {
        screen.width = w; screen.height = h;
        onShape(w / h);
      }
      for (const [y, img] of parts) { ctx.drawImage(img, 0, y); img.close(); }
      onFrame();
    }
  }
  const inside = (v, max) => Math.min(Math.max(v, 0), max - 1).toFixed(1);
  const point = (e) => { const r = screen.getBoundingClientRect(); return `${inside((e.clientX - r.left) / r.width * screen.width / 2, screen.width / 2)} ${inside((e.clientY - r.top) / r.height * screen.height / 2, screen.height / 2)}`; };
  let finger = null;
  screen.onpointerdown = (e) => { if (e.button || finger !== null) return; screen.setPointerCapture(e.pointerId); finger = e.pointerId; touch(`d ${point(e)}`); };
  screen.onpointermove = (e) => { if (e.pointerId === finger) touch(`m ${point(e)}`); };
  screen.onpointerup = screen.onpointercancel = (e) => { if (e.pointerId !== finger) return; finger = null; touch(`u ${point(e)}`); };
  // Um clique da roda anda de uma vez; aqui ele vira vários passos pequenos.
  let wheel = 0, wheelTimer = null;
  screen.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (finger !== null) return;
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
  function photo(name) {
    const short = Math.min(screen.width, screen.height), k = short >= 760 && short <= 900 ? 1.5 : 1, c = document.createElement('canvas');
    c.width = Math.round(screen.width * k); c.height = Math.round(screen.height * k);
    const p = c.getContext('2d', { alpha: false }); p.imageSmoothingQuality = 'high'; p.drawImage(screen, 0, 0, c.width, c.height);
    c.toBlob((b) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `${name}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); });
  }
  return { send, readScreen, photo };
}
