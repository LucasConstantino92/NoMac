// Depurador na janela: pontos na margem do editor, linha em que o app parou, pilha, variáveis e contas.
const $ = (id) => document.getElementById(id);
const ICON = { seguir: 'M4 2.5v11l9-5.5z', pausar: 'M4 3h3v10H4zM9 3h3v10H9z', passar: 'M8 12.2a1.9 1.9 0 1 1 0-.01zM2.6 8.4A6 6 0 0 1 12.6 5V2.6L15 6.4l-4.6.7 1.2-1.2A4.6 4.6 0 0 0 4 8.7z', entrar: 'M8 14.5a1.9 1.9 0 1 1 0-.01zM7.3 1.5h1.4v5h2.3L8 10 5 6.5h2.3z', sair: 'M8 14.5a1.9 1.9 0 1 1 0-.01zM7.3 10V5H5l3-3.5L11 5H8.7v5z' };

export function createDebugger({ monaco, editor, api, tr, el, attempt, state, tabs, current, pathOf, openFile, showPanel, ask, renderAll }) {
  const code = /\.(swift|m|mm|dart|[cm]?[jt]sx?)$/;
  let points = [], marks = null, arrow = null, ids = [], frame = 0, open = new Set(), was = {}, turn = 0, answers = [], timer, treeAt = '';
  const dep = () => state().dep ?? { status: 'off', frames: [], points: [] }, stopped = () => dep().status === 'parado', nth = () => dep().frames[frame]?.id ?? 0;
  const save = attempt(async () => { await api('dep/points', { points: points.map(({ file, line, on, when }) => ({ file, line, on, when })) }); });
  const at = (file, line) => points.find((p) => p.file === file && (p.line === line || p.at === line));

  /* ---------- Margem do editor ---------- */
  editor.updateOptions({ glyphMargin: true });
  const toggle = (line) => {
    const file = current(); if (!file || !code.test(file)) return;
    const p = at(file, line); points = p ? points.filter((x) => x !== p) : [...points, { file, line, on: true, when: null, ok: null, at: line }];
    paint(); save();
  };
  const T = monaco.editor.MouseTargetType, margin = (t) => [T.GUTTER_GLYPH_MARGIN, T.GUTTER_LINE_NUMBERS].includes(t);
  editor.onMouseDown((e) => { if (margin(e.target.type) && e.event.leftButton) toggle(e.target.position.lineNumber); });
  editor.onContextMenu((e) => { if (margin(e.target.type) && code.test(current() ?? '')) { e.event.preventDefault(); e.event.stopPropagation(); menu(e.target.position.lineNumber, e.event.posx, e.event.posy); } });
  editor.addAction({ id: 'nomac.ponto', label: tr('Colocar ou tirar ponto de parada'), keybindings: [monaco.KeyCode.F9], contextMenuGroupId: 'navigation', contextMenuOrder: 9, run: (e) => toggle(e.getPosition().lineNumber) });
  function condition(p) {
    ask(tr('Parar só quando'), tr('Salvar'), [[tr('Condição'), p.when, dep().kind === 'swift' || p.file.endsWith('.swift') ? 'total > 3' : 'total > 3 && nome == "Ana"']], async (when) => {
      points = points.map((x) => (x === p || (x.file === p.file && x.line === p.line) ? { ...x, when: when || null, on: true } : x)); if (!points.some((x) => x.file === p.file && x.line === p.line)) points.push({ ...p, when: when || null });
      paint(); await save();
    });
  }
  function menu(line, x, y) {
    const file = current(), p = at(file, line), m = $('menu');
    const item = (text, fn) => { const b = el('button', '', text); b.type = 'button'; b.setAttribute('role', 'menuitem'); b.onclick = () => { m.hidePopover(); fn(); }; return b; };
    const change = (patch) => () => { points = points.map((o) => (o === p ? { ...o, ...patch } : o)); paint(); save(); };
    m.replaceChildren(...(p ? [item(tr('Mudar a condição…'), () => condition(p)), item(p.on ? tr('Desligar o ponto') : tr('Ligar o ponto'), change({ on: !p.on })), item(tr('Tirar o ponto'), () => toggle(line))]
      : [item(tr('Colocar ponto de parada'), () => toggle(line)), item(tr('Colocar com condição…'), () => condition({ file, line, on: true, when: null, ok: null, at: line }))]));
    m.showPopover(); const r = m.getBoundingClientRect(); m.style.left = `${Math.min(x, innerWidth - r.width - 8)}px`; m.style.top = `${Math.min(y, innerHeight - r.height - 8)}px`; m.firstChild.focus();
  }
  function paint() {
    const file = current(), model = editor.getModel(); marks?.clear(); marks = null; ids = [];
    if (!file || !model) return;
    const mine = points.filter((p) => p.file === file), max = model.getLineCount(), linked = ['rodando', 'parado'].includes(dep().status);
    marks = editor.createDecorationsCollection(mine.map((p) => { const line = Math.min(p.ok ? p.at : p.line, max); return { range: new monaco.Range(line, 1, line, 1), options: { stickiness: 1, glyphMarginClassName: `ponto${p.on ? '' : ' apagado'}${p.when ? ' cond' : ''}${p.on && linked && p.ok === false ? ' solto' : ''}`,
      glyphMarginHoverMessage: { value: p.on && linked && p.ok === false ? tr('Esta linha não faz parte do código que está rodando.') : p.when ? tr('Para quando {0}', p.when) : tr('Ponto de parada') } } }; }));
    ids = mine; showArrow();
  }
  function showArrow() {
    arrow?.clear(); arrow = null; const f = stopped() && dep().frames[frame], model = editor.getModel();
    if (!f?.file || f.file !== current() || !model || f.line > model.getLineCount()) return;
    arrow = editor.createDecorationsCollection([{ range: new monaco.Range(f.line, 1, f.line, 1), options: { isWholeLine: true, className: `parada${dep().reason === 'erro' ? ' com-erro' : ''}`, glyphMarginClassName: 'seta' } }]);
  }
  // Os pontos acompanham o texto quando se escreve acima deles.
  editor.onDidChangeModel(paint);
  editor.onDidChangeModelContent(() => { clearTimeout(timer); timer = setTimeout(() => {
    if (!marks || !ids.length) return; let moved = false;
    const now = marks.getRanges(), next = new Map(ids.map((p, i) => [p, now[i]?.startLineNumber]));
    points = points.map((p) => { const l = next.get(p), old = p.ok ? p.at : p.line; if (!l || l === old) return p; moved = true; return { ...p, line: l, at: l }; });
    if (moved) { ids = points.filter((p) => p.file === current()); save(); }
  }, 500); });

  /* ---------- Valor ao passar o mouse ---------- */
  for (const language of ['swift', 'dart', 'typescript', 'javascript']) monaco.languages.registerHoverProvider(language, { provideHover: async (model, position) => {
    if (!stopped() || dep().frames[frame]?.file !== pathOf(model)) return null;
    const w = model.getWordAtPosition(position); if (!w || /^\d/.test(w.word)) return null;
    const before = model.getLineContent(position.lineNumber).slice(0, w.startColumn - 1).match(/([\w$]+\??\.)+$/)?.[0] ?? '';
    const r = await api('dep/eval', { frame: nth(), text: before + w.word }).catch(() => null); if (!r || r.error || /^(ƒ|função)/.test(r.value)) return null;
    return { range: new monaco.Range(position.lineNumber, w.startColumn - before.length, position.lineNumber, w.endColumn), contents: [{ value: `\`\`\`\n${before}${w.word} = ${r.value}\n\`\`\`` }] };
  } });

  /* ---------- Painel ---------- */
  const go = (what) => attempt(async () => { await api('dep/go', { what }); });
  const button = (what, title) => { const b = el('button'); b.innerHTML = `<svg viewBox="0 0 16 16"><path d="${ICON[what]}"/></svg>`; b.title = title; b.ariaLabel = title; b.onclick = go(what); return b; };
  // Cada valor com partes abre no lugar; o que estava aberto continua aberto no próximo passo.
  function branch(v, path, depth) {
    const box = el('div', 'galho'), b = el('button', 'valor'); b.style.paddingLeft = `${6 + depth * 14}px`;
    b.append(el('i', '', v.ref ? '▸' : ''), el('b', '', v.name), el('span', '', v.value), el('small', '', v.type)); b.title = `${v.name} = ${v.value}`; box.append(b);
    if (!v.ref) { b.disabled = true; return box; }
    const mine = turn, inner = el('div'); box.append(inner);
    const fill = async () => { b.firstChild.textContent = '▾'; const list = await api('dep/expand', { ref: v.ref }).then((r) => r.items, () => []); if (mine !== turn) return; inner.replaceChildren(...(list.length ? list.map((x) => branch(x, `${path}/${x.name}`, depth + 1)) : [el('p', 'nada', tr('Vazio'))])); };
    b.onclick = () => { if (open.has(path)) { open.delete(path); inner.replaceChildren(); b.firstChild.textContent = '▸'; } else { open.add(path); fill(); } };
    if (open.has(path)) fill();
    return box;
  }
  async function loadVars() {
    const mine = turn += 1, box = $('dep-vars'), list = await api('dep/vars', { frame: nth() }).then((r) => r.items, () => null); if (mine !== turn || !list) return;
    box.replaceChildren(...(list.length ? list.map((v) => branch(v, v.name, 0)) : [el('p', 'nada', tr('Nenhuma variável aqui.'))]));
  }
  const pick = (i) => attempt(async () => { frame = i; const f = dep().frames[i]; if (f.file) await openFile(f.file, f.line, 1); showArrow(); draw(); await loadVars(); });
  function draw() {
    const d = dep(), box = $('dep-topo'), on = d.status === 'parado', run = d.status === 'rodando';
    $('n-depurador').textContent = on ? '●' : '';
    const text = d.error ? tr(d.error) : on ? (d.text ? (d.reason === 'erro' ? tr('Erro: {0}', tr(d.text.split('\n')[0])) : d.text) : d.reason === 'ponto' ? tr('Parado no ponto') : tr('Parado')) : run ? tr('Rodando com o depurador') : d.status === 'ligando' ? tr('Ligando o depurador…')
      : points.length ? tr('Execute o app: ele para nos pontos marcados.') : tr('Clique ao lado do número de uma linha para o app parar nela.');
    const say = el('span', d.error || (on && d.reason === 'erro') ? 'erro' : '', text); say.title = text;
    const list = on ? [button('seguir', tr('Continuar (F5)')), button('passar', tr('Próxima linha (F10)')), button('entrar', tr('Entrar na função (F11)')), button('sair', tr('Sair da função (Shift+F11)'))] : run ? [button('pausar', tr('Pausar'))] : [];
    if (d.status !== 'off') { const b = el('button', '', tr('Desligar')); b.onclick = attempt(() => api('dep/off', {})); list.push(b); } else if (state().device === 'on' && state().project?.runnable && !state().task) { const b = el('button', '', tr('Ligar')); b.onclick = attempt(() => api('dep/on', {})); list.push(b); }
    box.replaceChildren(...list, say);
    $('depurador').classList.toggle('parou', on);
    $('dep-pilha').replaceChildren(...(on ? d.frames.map((f, i) => { const b = el('button', i === frame ? 'atual' : ''); b.append(el('b', '', f.file ? f.name : tr(f.name)), el('small', '', f.file ? String(f.line) : '')); b.disabled = !f.file; b.title = f.file ? `${f.name}\n${f.file}:${f.line}` : ''; b.onclick = pick(i); return b; }) : []));
    const tail = $('dep-pilha'); if (on) { for (const b of [...tail.children]) if (b.disabled && b.previousSibling?.disabled) b.remove(); }
    $('dep-pontos').replaceChildren(...(on ? [] : points.map((p) => {
      const r = el('div', 'linha-ponto'), c = el('input'), b = el('button', '', `${p.file.split('/').pop()}:${p.line}`), x = el('button', '', '×');
      c.type = 'checkbox'; c.checked = p.on; c.ariaLabel = tr('Ligar o ponto'); c.onchange = () => { points = points.map((o) => (o === p ? { ...o, on: c.checked } : o)); paint(); save(); };
      b.title = p.file; b.onclick = attempt(() => openFile(p.file, p.line, 1)); x.ariaLabel = tr('Tirar o ponto'); x.onclick = () => { points = points.filter((o) => o !== p); paint(); save(); draw(); };
      r.append(c, b, el('small', '', p.when ?? ''), x); return r;
    })));
  }
  $('dep-conta').onsubmit = async (e) => {
    e.preventDefault(); const i = $('dep-texto'), text = i.value.trim(); if (!text) return; i.value = '';
    const r = await api('dep/eval', { frame: nth(), text }).catch((x) => ({ error: x.message })), box = $('dep-contas');
    answers = [...answers.slice(-19), text]; const d = el('div'); d.append(el('b', '', `${text} = `), r.error ? el('span', 'erro', tr(r.error)) : branch({ ...r, name: '' }, `=${text}`, 0)); box.prepend(d); while (box.children.length > 20) box.lastChild.remove();
  };
  $('dep-texto').onkeydown = (e) => { if (e.key === 'ArrowUp' && answers.length) { e.preventDefault(); e.target.value = answers.at(-1); } };
  addEventListener('keydown', (e) => {
    if (!state().project || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return;
    const what = stopped() && { F5: 'seguir', F10: 'passar', F11: e.shiftKey ? 'sair' : 'entrar' }[e.key]; if (what) { e.preventDefault(); e.stopPropagation(); go(what)(); }
  }, true);

  return {
    reset() { points = (dep().points ?? []).map((p) => ({ ...p })); answers = []; $('dep-contas').replaceChildren(); paint(); draw(); },
    // Chega a cada mudança de estado; só mexe no que mudou.
    update() {
      const d = dep(), key = JSON.stringify(d); if (key === treeAt) return; treeAt = key;
      points = points.length || d.points.length ? d.points.map((p) => ({ ...p })) : points;
      const came = d.status === 'parado' && d.frames !== was.frames && (was.status !== 'parado' || JSON.stringify(d.frames) !== JSON.stringify(was.frames)); was = d;
      if (d.status !== 'parado') { turn += 1; if (d.status === 'off') $('dep-vars').replaceChildren(); }
      if (came) { frame = Math.max(0, d.frames.findIndex((f) => f.file)); showPanel('depurador'); const f = d.frames[frame]; if (f?.file) openFile(f.file, f.line, 1).then(() => { paint(); }).catch(() => {}); loadVars(); window.focus(); }
      paint(); draw();
    },
    draw,
  };
}
