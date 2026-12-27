// Prévia do SwiftUI ao lado do código: cada #Preview do arquivo aberto, atualizada enquanto a pessoa escreve.
const $ = (id) => document.getElementById(id);
export function createPreview({ api, tr, el, attempt, state, editor, monaco, current, choices, radius, saveAll, openFile, render }) {
  let on = false, dark = false, last = null, timer, again = false, busy = false, shown = null;
  const box = $('previa'), title = box.querySelector('b'), list = box.querySelector('section');
  const can = () => !!state().project?.runnable && !state().project.live && state().project.kind !== 'flutter';
  const text = () => editor.getModel()?.getValue() ?? '', has = (t) => /#Preview\b/.test(t);
  const target = () => { const f = current(); if (f?.endsWith('.swift') && (has(text()) || !last)) return f; return last ?? f; };
  const note = (t, bad) => { let p = box.querySelector('.nota'); if (!p) { p = el('p', 'nota'); list.before(p); } p.textContent = t; p.className = `nota${bad ? ' erro' : ''}`; p.hidden = !t; };
  async function load() {
    clearTimeout(timer); if (!on || !can()) return; if (busy || state().task) { again = true; return; }
    const file = target(); if (!file?.endsWith('.swift')) { title.textContent = ''; list.replaceChildren(); return note(tr('Abra um arquivo Swift para ver a prévia.')); }
    if (file === current() && !has(text())) { title.textContent = file.split('/').pop(); return empty(); }
    busy = true; again = false; box.classList.add('lendo'); title.textContent = file.split('/').pop(); if (shown !== file) { list.replaceChildren(); note(tr('Preparando a prévia…')); }
    try {
      await saveAll(); const r = await api('preview', { ...choices(), file, dark });
      if (r.old) again = !!on; else if (r.failed) note(r.text ? tr(r.text) : tr('Corrija os erros para a prévia atualizar.'), true);
      else { last = file; shown = file; note(''); draw(file, r.items); }
    } catch (e) { note(tr(e.message), true); }
    busy = false; box.classList.remove('lendo'); if (again && !state().task) { again = false; soon(150); }
  }
  function draw(file, items) {
    if (!items.length) return note(tr('Nenhum #Preview encontrado neste arquivo.'));
    list.style.setProperty('--r', radius()); list.replaceChildren(...items.map((i) => {
      const f = el('figure'), c = el('figcaption'), b = el('button', '', i.nome || tr('Prévia {0}', i.n + 1)); b.title = tr('Ir para o código'); b.onclick = attempt(() => openFile(file, i.linha, 1)); c.append(b);
      if (i.png) { const m = el('img'); m.src = `data:image/png;base64,${i.png}`; m.alt = tr('Prévia de {0}', i.nome || file); f.append(m); } else f.append(el('p', 'erro', tr(i.erro ?? 'A prévia não ficou pronta.')));
      f.append(c); return f;
    }));
  }
  // Sem #Preview no arquivo: oferece escrever um para a primeira tela dele.
  function empty() {
    const view = text().match(/struct\s+(\w+)\s*:\s*[^{]*\bView\b/)?.[1]; shown = null; note(tr('Este arquivo não tem #Preview.')); list.replaceChildren();
    if (!view) return; const b = el('button', 'primario', tr('Criar prévia de {0}', view)); b.onclick = () => { const m = editor.getModel(), n = m.getLineCount(), c = m.getLineMaxColumn(n); editor.executeEdits('previa', [{ range: new monaco.Range(n, c, n, c), text: `${m.getLineContent(n) ? '\n' : ''}\n#Preview {\n    ${view}()\n}\n` }]); soon(50); }; list.append(b);
  }
  const soon = (ms = 600) => { clearTimeout(timer); timer = setTimeout(load, ms); };
  function toggle(want = !on) { on = want && can(); render(); if (on) load(); else clearTimeout(timer); }
  $('abrir-previa').onclick = () => toggle(); $('previa-fechar').onclick = () => toggle(false); $('previa-tema').onclick = () => { dark = !dark; $('previa-tema').textContent = dark ? tr('Claro') : tr('Escuro'); load(); };
  editor.onDidChangeModelContent((e) => { if (on && !e.isFlush && current()?.endsWith('.swift')) soon(); }); editor.onDidChangeModel(() => { if (on) soon(120); });
  return { toggle, reset() { on = false; last = shown = null; list.replaceChildren(); }, refresh: () => on && soon(100),
    get on() { return on; },
    show() { document.body.classList.toggle('em-previa', on); $('abrir-previa').hidden = !can(); $('abrir-previa').setAttribute('aria-pressed', on); box.hidden = !on; $('palco').hidden = $('controles').hidden = on; } };
}
