// Abrir no iPhone de verdade sem instalar: a tela pelo navegador (core/mirror.js), para qualquer app, ou o Expo Go, só para Expo.
export function createHandset({ api, tr, box, button, note, cable }) {
  const $ = (s) => box.querySelector(s), HOW = {
    tela: { url: 'mirror', key: 'espelho', steps: ['Deixe o iPhone no mesmo Wi-Fi deste computador.', 'Aponte a câmera do iPhone para o código e toque no link.'], more: 'O app roda aqui no computador. O iPhone mostra a tela e manda os seus toques.' },
    expo: { url: 'celular', key: 'celular', steps: ['Instale o Expo Go, grátis na App Store.', 'Deixe o iPhone no mesmo Wi-Fi deste computador.', 'Aponte a câmera do iPhone para o código e toque em Expo Go.'], more: 'O app roda no próprio iPhone, dentro do Expo Go.' },
  };
  let how = 'tela', state = {}, fail = null;
  function draw() {
    const { url, key, steps, more } = HOW[how], live = state[key]; void url;
    $('.troca').hidden = state.project?.kind !== 'expo'; box.querySelectorAll('.troca button').forEach((b) => b.setAttribute('aria-checked', b.dataset.how === how));
    $('img').hidden = !live; if (live) $('img').src = live.qr; $('ol').replaceChildren(...steps.map((s) => Object.assign(document.createElement('li'), { textContent: tr(s) }))); $('.mais').textContent = tr(more);
    const p = $('.estado'); p.textContent = fail ? tr(fail) : live?.on ? tr('iPhone conectado.') : live ? tr('Esperando o iPhone…') : tr('Preparando o código…'); p.className = `estado ${fail ? 'erro' : live?.on ? 'on' : ''}`;
    $('.trocar').hidden = how !== 'tela' || !live; $('.parar').hidden = !live;
  }
  const start = async () => { fail = null; draw(); if (!state[HOW[how].key]) try { await api(HOW[how].url, { on: true }); } catch (e) { fail = e.message; } draw(); };
  box.querySelectorAll('.troca button').forEach((b) => { b.onclick = () => { how = b.dataset.how; start(); }; });
  $('.fechar').onclick = () => box.close(); $('.parar').onclick = async () => { await api(HOW[how].url, { on: false }).catch(note); box.close(); };
  $('.trocar').onclick = () => api('mirror', { renew: true }).catch(note); $('.cabo').onclick = () => { box.close(); cable(); };
  const open = () => { if (state.project?.kind !== 'expo') how = 'tela'; box.showModal(); start(); };
  button.onclick = () => (state.espelho?.on || state.celular?.on ? open() : cable());
  return { open, render(s) { state = s; const on = s.espelho?.on || s.celular?.on; button.textContent = tr(on ? 'Aberto no seu iPhone' : 'Instalar no meu iPhone'); if (box.open) draw(); } };
}
