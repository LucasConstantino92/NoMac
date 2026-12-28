// O iPhone solto: uma janela só com o aparelho, sem quadro em volta.
import { BUTTON, createPhone, hasButton } from './iphone.js';
import { guess, localize, setLang, tr } from '/strings.js';
const $ = (id) => document.getElementById(id), token = location.hash.slice(1);
async function api(path, body) {
  const r = await fetch(`/api/${path}`, { method: body ? 'POST' : 'GET', headers: { 'x-token': token }, body: body && JSON.stringify(body) });
  const data = await r.json(); if (!r.ok) throw new Error(data.error); return data;
}
const quiet = (path, body) => api(path, body).catch(() => {});
let state, devices, locked = false, night = false, top = false, drawn = false;
const screen = $('tela'), box = $('aparelho');
const { send, readScreen, photo, record } = createPhone({ screen, api, token, radius: () => devices.find(([id]) => id === state.modelo)?.[2], onShape: (ratio) => { quiet('phone/shape', { ratio }); measure(); }, onFrame: () => { if (!drawn) { drawn = true; render(); } } });
const measure = () => {
  const short = Math.min(box.clientWidth, box.clientHeight); box.classList.toggle('deitado', box.clientWidth > box.clientHeight);
  box.style.setProperty('--lado', `${short - 16}px`); box.style.setProperty('--s', `${short / (1 + 2 * BUTTON.side)}px`);
};
new ResizeObserver(measure).observe(box);

function render() {
  const { task, device, error, problems, project } = state, first = problems.find((p) => p.kind === 'error'), on = device === 'on' && drawn;
  box.classList.toggle('tem-botao', hasButton(state.modelo)); box.style.setProperty('--r', devices.find(([id]) => id === state.modelo)?.[2] ?? 0.137);
  const failed = !task && project && error, text = task === 'building' ? `${tr(state.stage ?? 'Compilando')}…${on ? '' : `\n${tr('A primeira vez leva alguns minutos.')}`}` : failed ? `${tr(error)}${first ? `\n${first.name}:${first.line} ${first.message}` : ''}` : !on ? tr('Ligando o iPhone…') : '';
  $('aviso').textContent = text; $('aviso').className = `${on ? 'sobre' : ''} ${failed ? 'erro' : ''}`;
  document.querySelectorAll('[data-cmd],#bloquear,#tema,#foto,#gravar').forEach((b) => { b.disabled = !on; });
  const name = (id, t) => { $(id).title = tr(t); $(id).ariaLabel = tr(t); };
  if (filming && !on) filming.stop(); $('gravar').setAttribute('aria-pressed', !!filming); $('tamanhos').disabled = !on || !project || !!task; name('gravar', filming ? 'Parar a gravação' : 'Gravar um vídeo da tela');
  name('bloquear', locked ? 'Desbloquear' : 'Bloquear'); name('tema', night ? 'Claro' : 'Escuro'); $('topo').setAttribute('aria-pressed', top);
}
document.querySelectorAll('[data-cmd]').forEach((b) => { b.onclick = () => send(b.dataset.cmd); });
$('bloquear').onclick = () => { locked = !locked; send(locked ? 'lock' : 'unlock'); render(); };
$('tema').onclick = () => { night = !night; send(`appearance ${night ? 'dark' : 'light'}`); render(); };
$('foto').onclick = () => photo(state.project?.name ?? 'iPhone');
let filming = null;
$('gravar').onclick = () => { if (filming) return filming.stop(); filming = record(state.project?.name ?? 'iPhone', () => { filming = null; render(); }); render(); };
$('tamanhos').onclick = () => quiet('sizes/open', {});
$('topo').onclick = () => { top = !top; quiet('phone/shape', { top }); render(); };
$('fixar').onclick = () => quiet('solto', { on: false });
$('fechar').onclick = () => quiet('terminal/off', {});

// os botões ficam enquanto o mouse está por perto; depois, só o iPhone
let away;
const near = () => { document.body.classList.add('perto'); clearTimeout(away); away = setTimeout(() => document.body.classList.remove('perto'), 2600); };
addEventListener('pointermove', near); addEventListener('focusin', near);
const zoom = (step) => quiet('phone/shape', { step });
addEventListener('keydown', (e) => { if (e.ctrlKey && ['+', '=', '-', '0'].includes(e.key)) { e.preventDefault(); e.stopPropagation(); zoom(e.key === '-' ? -1 : e.key === '0' ? 0 : 1); } }, true);
let from = null, busy = false;
$('canto').onpointerdown = (e) => { $('canto').setPointerCapture(e.pointerId); from = { y: e.screenY, x: e.screenX, h: innerHeight }; };
$('canto').onpointermove = async (e) => { if (!from || busy) return; busy = true; await quiet('phone/shape', { height: from.h + Math.max(e.screenY - from.y, e.screenX - from.x) }); busy = false; };
$('canto').onpointerup = () => { from = null; };

const init = await api('init');
({ state, devices } = init); top = init.topo; setLang(init.lang ?? guess(navigator.language)); localize(document.body);
new EventSource(`/api/events?token=${token}`).onmessage = ({ data }) => {
  const e = JSON.parse(data); if (e.type !== 'state') return;
  if (e.state.device !== 'on') { drawn = false; locked = night = false; }
  state = e.state; render();
};
render(); readScreen(); near(); screen.focus();
