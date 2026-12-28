// Vários tamanhos de iPhone lado a lado, com o mesmo app. O primeiro é o principal; os outros ligam e desligam pelos botões de cima.
import { BUTTON, createPhone, hasButton, readFrames } from './iphone.js';
import { guess, localize, setLang, tr } from '/strings.js';
const $ = (id) => document.getElementById(id), token = location.hash.slice(1);
async function api(path, body) {
  const r = await fetch(`/api/${path}`, { method: body ? 'POST' : 'GET', headers: { 'x-token': token }, body: body && JSON.stringify(body) });
  const data = await r.json(); if (!r.ok) throw new Error(data.error); return data;
}
const init = await api('init'), { devices } = init, cards = new Map(); let state = init.state, night = false;
setLang(init.lang ?? guess(navigator.language)); localize(document.body);
const el = (tag, cls = '', text = '') => { const e = document.createElement(tag); e.className = cls; e.textContent = text; return e; };
const open = () => [state.modelo, ...state.tamanhos.map((t) => t.id)];
const every = (cmd) => { for (const c of cards.values()) c.phone.send(cmd); };

const chips = devices.map(([id, name]) => {
  const b = el('button', '', name);
  b.onclick = async () => { const now = state.tamanhos.map((t) => t.id); $('falou').textContent = ''; $('falou').className = ''; try { await api('sizes', { ids: now.includes(id) ? now.filter((i) => i !== id) : [...now, id] }); } catch (e) { $('falou').textContent = tr(e.message); } };
  $('topo-tamanhos').insertBefore(b, $('topo-tamanhos').querySelector('span')); return [id, b];
});
document.querySelectorAll('[data-todos]').forEach((b) => { b.onclick = () => every(b.dataset.todos); });
$('tema').onclick = () => { night = !night; every(`appearance ${night ? 'dark' : 'light'}`); $('tema').textContent = tr(night ? 'Claro' : 'Escuro'); };

$('fotos').onclick = async () => {
  const list = [...cards].filter(([, c]) => c.w), p = (n) => String(n).padStart(2, '0'), d = new Date(), at = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}.${p(d.getSeconds())}`;
  $('fotos').disabled = true; $('falou').textContent = ''; $('falou').className = '';
  try {
    for (const [id, c] of list) await api('photos', { model: id, at, png: await c.phone.still() });
    await api('photos/open', {}); $('falou').className = 'bom'; $('falou').textContent = tr(list.length === 1 ? '1 foto salva em Imagens, na pasta NoMac.' : '{0} fotos salvas em Imagens, na pasta NoMac.', list.length);
  } catch (e) { $('falou').textContent = tr(e.message); }
  $('fotos').disabled = false;
};

function card(id) {
  const [, name, radius] = devices.find(([d]) => d === id), box = el('figure'), body = el('div', hasButton(id) ? 'corpo tem-botao' : 'corpo'), screen = el('canvas'), cap = el('figcaption', '', name), shot = el('button', '', tr('Foto'));
  screen.tabIndex = 0; screen.ariaLabel = name; screen.width = 0; body.append(screen); cap.append(shot); box.append(body, cap);
  const c = { button: hasButton(id), box, body, screen, radius, w: 0, h: 0 };
  c.phone = createPhone({ screen, api, token, model: id, radius: () => radius, onShape: (_, w, h) => { c.w = w / 2; c.h = h / 2; if (!c.seen && night) c.phone.send('appearance dark'); c.seen = true; measure(); } });
  shot.onclick = () => c.phone.photo(`${state.project?.name ?? 'iPhone'}-${id}`);
  return c;
}
// A mesma escala para todos: um aparelho maior aparece maior.
function measure() {
  const all = [...cards.values()].filter((c) => c.w), desk = $('mesa'); if (!all.length) return;
  const edge = (c, along) => (c.button ? 2 * Math.min(c.w, c.h) * (along ? BUTTON.end : BUTTON.side) : 0);
  const tall = Math.max(...all.map((c) => c.h + edge(c, c.h > c.w))), wide = all.reduce((n, c) => n + c.w + edge(c, c.w > c.h), 0);
  const k = Math.max(0.28, Math.min(1, (desk.clientHeight - 40 - 32 - 14) / tall, (desk.clientWidth - 48 - 28 * (cards.size - 1) - 14 * cards.size) / wide));
  for (const c of cards.values()) {
    c.box.hidden = !c.w; if (!c.w) continue;
    const r = Math.min(c.w, c.h) * k * c.radius; c.screen.style.width = `${c.w * k}px`; c.screen.style.height = `${c.h * k}px`; c.screen.style.borderRadius = `${r}px`; c.body.style.borderRadius = c.button ? '' : `${r + 7}px`; c.body.style.setProperty('--s', `${Math.min(c.w, c.h) * k}px`); c.body.classList.toggle('deitado', c.w > c.h);
  }
}
new ResizeObserver(measure).observe($('mesa'));
function render() {
  const want = open();
  for (const [id, c] of cards) if (!want.includes(id)) { c.box.remove(); cards.delete(id); }
  for (const id of want) if (id && !cards.has(id)) cards.set(id, card(id));
  $('mesa').replaceChildren(...want.filter((id) => cards.has(id)).map((id) => cards.get(id).box));
  for (const [id, b] of chips) { b.setAttribute('aria-pressed', want.includes(id)); b.disabled = id === state.modelo; b.title = id === state.modelo ? tr('Este é o iPhone principal') : ''; }
  measure();
}
new EventSource(`/api/events?token=${token}`).onmessage = ({ data }) => {
  const e = JSON.parse(data); if (e.type !== 'state') return;
  const before = open().join(); state = e.state; if (open().join() !== before) render();
};
render();
readFrames(`/api/screens?token=${token}`, (frames, i) => cards.get(devices[i]?.[0])?.phone.draw(frames), true);
