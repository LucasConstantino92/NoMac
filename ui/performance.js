// Desempenho: memória e processador ao vivo, travadas e as funções que mais ocupam o app.
const $ = (id) => document.getElementById(id), NS = 'http://www.w3.org/2000/svg';
export function createPerf({ api, tr, el, attempt, state, openFile, ask }) {
  const box = $('desempenho'); let was = null, shown = '';
  const secs = (ms) => (ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`);
  const svg = (tag, attrs) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; };
  function chart(label, p, key, unit, floor) {
    const W = 600, H = 64, pts = p.pontos, end = Math.max(pts.at(-1)?.t ?? p.desde, p.desde + 20000), span = end - p.desde, vals = pts.map((x) => x[key]).filter((v) => v !== undefined), top = Math.max(floor, ...vals) * 1.1, x = (t) => (W * Math.max(0, t - p.desde)) / span, y = (v) => H - (H * v) / top;
    const f = el('figure'), cap = el('figcaption'), now = vals.at(-1), g = svg('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', role: 'img', 'aria-label': `${label}: ${now ?? '-'} ${unit}` });
    cap.append(el('span', '', label), el('b', '', now === undefined ? '–' : `${now} ${unit}`), el('small', '', vals.length ? tr('máximo {0}', `${Math.max(...vals)} ${unit}`) : ''));
    for (const h of p.travadas) g.append(svg('rect', { x: x(h.t), y: 0, width: Math.max(2, (W * h.ms) / span), height: H, class: 'presa' }));
    let line = '', last = null, first = 0; for (const q of [...pts, {}]) { if (q[key] === undefined) { if (line) { g.append(svg('path', { d: `${line} L${last} ${H} L${first} ${H} Z`, class: 'area' }), svg('path', { d: line, class: 'linha' })); line = ''; } continue; } last = x(q.t).toFixed(1); if (!line) first = last; line += `${line ? ' L' : 'M'}${last} ${y(q[key]).toFixed(1)}`; }
    f.append(cap, g); return f;
  }
  const place = (r, f) => { if (!f.arquivo) return; const a = el('button', 'lugar', `${f.arquivo.split('/').pop()}:${f.linha}`); a.title = f.arquivo; a.onclick = attempt(() => openFile(f.arquivo, f.linha)); r.append(a); };
  function draw() {
    const p = state().perf ?? null, on = p?.status === 'medindo', wait = p?.status === 'juntando', top = el('div', 'pub-topo'), go = el('button', on ? '' : 'primario', on ? tr('Parar de medir') : wait ? tr('Juntando…') : p ? tr('Medir de novo') : tr('Medir')), out = [top];
    go.disabled = wait || (!on && state().device !== 'on'); go.onclick = attempt(async () => { await api(on ? 'perf/stop' : 'perf/start', {}); });
    top.append(go, el('span', 'fraco', p?.aviso ? tr(p.aviso) : on ? (p.fechado ? tr('O app está fechado. Abra ele no iPhone.') : tr('Use o app no iPhone e depois pare para ver o que pesou.')) : !p ? (state().device === 'on' ? tr('Mede memória, processador e travadas enquanto você usa o app.') : tr('Execute o app para medir.')) : tr('Medido neste computador. O iPhone de verdade tem outra velocidade: compare antes e depois de uma mudança.')));
    if (p) {
      if (p.status === 'pronto' && (p.funcoes?.length || p.travadas.length)) { const b = el('button', '', tr('Pedir ao assistente para melhorar')); b.onclick = () => ask([tr('Medi o desempenho do app. Ache a causa e deixe mais rápido, sem mudar o que ele faz.'), ...p.travadas.filter((h) => h.arquivo).slice(0, 5).map((h) => `- ${tr('travou {0} em {1}', secs(h.ms), `${h.nome} (${h.arquivo}:${h.linha})`)}`), ...(p.funcoes ?? []).slice(0, 8).map((f) => `- ${f.nome} (${f.arquivo}:${f.linha}): ${secs(f.ms)}`)].join('\n')); top.append(b); }
      const g = el('div', 'graficos'); g.append(chart(tr('Processador'), p, 'cpu', '%', 100), chart(tr('Memória'), p, 'mem', 'MB', 100)); out.push(g);
      const two = el('div', 'pesou'), a = el('section'), b = el('section'), worst = [...p.travadas].sort((x, y) => y.ms - x.ms).slice(0, 30);
      a.append(el('h4', '', p.travadas.length ? tr('Travadas: {0}', p.travadas.length) : tr('Travadas'))); if (!worst.length) a.append(el('p', 'fraco', tr('Nenhuma travada acima de 0,1 s.')));
      for (const h of worst) { const r = el('div', 'peso'); r.append(el('b', '', secs(h.ms)), el('span', '', h.nome ?? (p.status === 'pronto' ? tr('dentro do iOS') : tr('aos {0}', secs(h.t - p.desde))))); place(r, h); a.append(r); }
      b.append(el('h4', '', tr('Onde o tempo foi'))); if (!p.funcoes) b.append(el('p', 'fraco', tr('Aparece quando você parar.'))); else if (!p.funcoes.length) b.append(el('p', 'fraco', tr('Nenhuma função sua pesou.')));
      for (const f of p.funcoes ?? []) { const r = el('div', 'peso'); r.style.setProperty('--parte', `${Math.min(100, (100 * f.ms) / Math.max(1, p.total)).toFixed(0)}%`); r.classList.add('barra-peso'); r.title = tr('{0} no total, {1} só nela', secs(f.ms), secs(f.proprio)); r.append(el('b', '', secs(f.ms)), el('span', '', f.nome)); place(r, f); b.append(r); }
      two.append(a, b); out.push(two);
    }
    const s = box.scrollTop; box.replaceChildren(...out); box.scrollTop = s;
  }
  const update = () => { const p = state().perf ?? null, key = `${state().device}|${box.classList.contains('atual')}`; if (p === was && key === shown) return; was = p; shown = key; if (box.classList.contains('atual')) draw(); };
  document.querySelector('[data-painel=desempenho]').addEventListener('click', draw);
  return { draw, update };
}
