// O que chega de fora para o app: notificação, link, localização, Face ID, pouca memória. E as falhas, com a linha do código.
const $ = (id) => document.getElementById(id);
export function createSimulator({ api, tr, el, attempt, state, openFile, showPanel, askAssistant }) {
  const box = $('simular'), keep = JSON.parse(localStorage.getItem('simular') ?? '{}'); let places = [], crashes = [], open = null, seen = null, version = 0;
  const say = (text, bad) => { const p = $('sim-estado'); p.textContent = text; p.className = bad ? 'erro' : ''; };
  const act = (fn, ok) => async (e) => { e?.preventDefault(); try { await fn(e); say(ok ? tr(ok) : ''); } catch (x) { say(tr(x.message), true); } };
  const field = (id, label, more = {}) => { const l = el('label', '', tr(label)), i = Object.assign(el(more.rows ? 'textarea' : 'input'), { id: `sim-${id}`, spellcheck: false, value: keep[id] ?? '', ...more }); i.oninput = () => { keep[id] = i.value; localStorage.setItem('simular', JSON.stringify(keep)); }; l.append(i); return l; };
  const part = (title, ...items) => { const f = el('form'); f.append(el('h3', '', tr(title)), ...items); return f; };
  const button = (text, main) => { const b = el('button', main ? 'primario' : '', tr(text)); return b; };
  const v = (id) => $(`sim-${id}`).value;
  function place(p, m) { for (const b of box.querySelectorAll('[data-lugar]')) b.classList.toggle('atual', !!p && !m && b.dataset.lugar === String(p.map((n) => n.toFixed(4)))); }
  const go = (lat, lon, move) => act(async () => { const r = await api('sim/location', { lat, lon, move }); if (r.place && !move) { $('sim-lat').value = r.place[0]; $('sim-lon').value = r.place[1]; } place(r.place, r.move); }, lat === null ? 'Sem localização simulada' : move ? 'Em movimento a partir deste ponto' : 'Localização mudada');
  function build() {
    const push = part('Notificação', field('titulo', 'Título', { maxLength: 200 }), field('texto', 'Texto', { maxLength: 1000 }));
    const more = el('details'), pair = el('div'); more.append(el('summary', '', tr('Mais opções')), field('numero', 'Número no ícone', { inputMode: 'numeric' }), field('dados', 'Dados extras (JSON)', { rows: 3, placeholder: '{"produto": 10}' }));
    const home = el('label', 'marca'), c = el('input'); c.type = 'checkbox'; c.id = 'sim-casa'; home.append(c, ` ${tr('Ir para o início antes')}`); pair.className = 'pe'; pair.append(home, button('Enviar', true)); push.append(more, pair);
    push.onsubmit = act(() => api('sim/push', { title: v('titulo'), body: v('texto'), badge: v('numero'), data: v('dados'), home: $('sim-casa').checked }), 'Notificação enviada');
    const link = part('Abrir um link'), row = el('div', 'pe'); link.append(field('link', 'Endereço', { placeholder: 'meuapp://produto/10' })); row.append(el('span'), button('Abrir link', true)); link.append(row);
    link.onsubmit = act(() => api('sim/link', { url: v('link') }), 'Link aberto');
    const loc = part('Localização'), chips = el('div', 'fichas'), pos = el('div', 'dupla'), moves = el('div', 'pe');
    for (const [name, lat, lon] of places) { const b = button(tr(name)); b.type = 'button'; b.dataset.lugar = String([lat, lon].map((n) => n.toFixed(4))); b.onclick = go(lat, lon); chips.append(b); }
    pos.append(field('lat', 'Latitude', { inputMode: 'decimal' }), field('lon', 'Longitude', { inputMode: 'decimal' }));
    for (const [t, fn] of [['Andar', () => go(v('lat'), v('lon'), 'andar')()], ['Dirigir', () => go(v('lat'), v('lon'), 'dirigir')()], ['Tirar', () => go(null)()]]) { const b = button(t); b.type = 'button'; b.onclick = fn; moves.append(b); }
    const gpx = Object.assign(el('input'), { type: 'file', accept: '.gpx' }), follow = button('Seguir GPX'); follow.type = 'button'; follow.onclick = () => gpx.click();
    gpx.onchange = act(async () => { const text = await gpx.files[0].text(); gpx.value = ''; const r = await api('sim/route', { gpx: text }); place(r.place, r.move); }, 'Seguindo o trajeto');
    moves.append(follow, button('Ir', true)); loc.append(chips, pos, moves); loc.onsubmit = (e) => go(v('lat'), v('lon'))(e);
    const other = part('Outros'), acts = el('div', 'fichas');
    for (const [t, what, ok] of [['Rosto reconhecido', 'rosto', 'Face ID: rosto reconhecido'], ['Rosto errado', 'rosto-errado', 'Face ID: rosto não reconhecido'], ['Avisar pouca memória', 'memoria', 'Aviso de pouca memória enviado'], ['Agitar', 'agitar', 'Aparelho agitado']]) { const b = button(t); b.type = 'button'; b.onclick = act(() => api('sim/action', { what }), ok); acts.append(b); }
    other.append(acts); const p = el('p'); p.id = 'sim-estado'; p.setAttribute('role', 'status'); box.replaceChildren(push, link, loc, other, p);
  }
  $('abrir-simular').onclick = attempt(async () => {
    const r = await api('sim'); places = r.places; build(); place(r.place, r.move); box.showPopover();
    const a = $('palco').getBoundingClientRect(), b = box.getBoundingClientRect(); box.style.left = `${Math.max(8, a.left - b.width - 8)}px`; box.style.top = `${Math.max(8, innerHeight - b.height - 12)}px`; $('sim-titulo').focus();
  });

  /* ---------- Falhas ---------- */
  async function load() { const mine = version += 1, r = await api('sim'); if (mine !== version) return; crashes = r.crashes; draw(); }
  const detail = (c) => attempt(async () => { if (open?.arquivo === c.arquivo) { open = null; return draw(); } open = await api('sim/crash', { file: c.arquivo }); draw(); });
  const reason = (c) => c.texto.match(/reason: '([\s\S]+)'/)?.[1] ?? c.texto;
  function draw() {
    const panel = $('falhas'); if (!crashes.length) return panel.replaceChildren(el('p', 'nada', tr('Nenhuma falha. Se o app fechar sozinho, o motivo e a linha aparecem aqui.')));
    const top = el('div', 'pub-topo'), clear = el('button', '', tr('Limpar')); clear.onclick = attempt(async () => { await api('sim/crash/clear', {}); crashes = []; open = null; draw(); }); top.append(el('b', '', crashes.length === 1 ? tr('1 falha') : tr('{0} falhas', crashes.length)), clear);
    panel.replaceChildren(top, ...crashes.map((c) => {
      const r = el('div', 'falha'), b = el('button', 'falha-topo'); b.append(el('i', '', open?.arquivo === c.arquivo ? '▾' : '▸'), el('b', '', c.app), el('span', '', reason(c) || tr(c.motivo)), el('small', '', new Date(c.quando.replace(' ', 'T')).toLocaleString(document.documentElement.lang, { dateStyle: 'short', timeStyle: 'short' })));
      b.onclick = detail(c); r.append(b); if (open?.arquivo !== c.arquivo) return r;
      const inner = el('div', 'falha-dentro'), mine = open.quadros.filter((q) => q.arquivo); inner.append(el('p', '', reason(c) ? `${tr(c.motivo)}. ${reason(c)}` : tr(c.motivo)));
      if (mine.length) { const fix = el('button', '', tr('Pedir correção')); fix.onclick = attempt(() => askAssistant(`${tr('O app fechou sozinho. Encontre a causa e corrija.')}\n\n${reason(c) || tr(c.motivo)}\n${mine.slice(0, 8).map((q) => `${q.arquivo}:${q.linha} ${q.nome}`).join('\n')}`)); inner.append(fix); }
      const ol = el('ol'); let skipped = 0; const gap = () => { if (skipped) ol.append(el('li', 'pulo', tr('{0} passos do sistema', skipped))); skipped = 0; };
      for (const [i, q] of open.quadros.entries()) { if (!q.arquivo && (i > 1 || mine.length)) { skipped += 1; continue; } gap(); const li = el('li'), go = el('button', '', q.nome); if (q.arquivo) { go.append(el('small', '', `${q.arquivo.split('/').pop()}:${q.linha}`)); go.onclick = attempt(() => openFile(q.arquivo, q.linha, 1)); } else { go.disabled = true; go.append(el('small', '', q.de)); } li.append(go); ol.append(li); }
      gap(); inner.append(ol); if (!mine.length) inner.append(el('p', 'fraco', tr('Sem a linha do código: o app já foi compilado de novo, ou a falha foi fora dele.'))); r.append(inner); return r;
    }));
  }
  document.querySelector('[data-painel=falhas]').addEventListener('click', attempt(load));
  return { draw, update() { const f = state().falha ?? null; if (f === seen) return; seen = f; $('n-falhas').textContent = f ? '●' : ''; if (f) attempt(async () => { await load(); if (state().dep?.status !== 'parado') { const c = crashes.find((x) => x.arquivo === f); if (c && open?.arquivo !== f) await detail(c)(); showPanel('falhas'); } })(); } };
}
