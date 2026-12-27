// Busca no projeto, abrir pelo nome e menu dos arquivos (criar, renomear, mover, apagar).
const $ = (id) => document.getElementById(id);
const base = (p) => p.split('/').pop(), folderOf = (p) => p.split('/').slice(0, -1).join('/'), under = (p, dir) => p === dir || p.startsWith(`${dir}/`);

export function createFiles({ api, tr, el, icon, ask, attempt, tabs, dirty, tree, current, editor, openFile, dropTab, saveAll, loadTree, changed, onSide = () => {} }) {
  const all = (items = tree()) => items.flatMap((i) => [i, ...(i.children ? all(i.children) : [])]);
  const isDir = (p) => !p || !!all().find((i) => i.path === p)?.children;

  /* ---------- Busca ---------- */
  const q = $('busca-texto'), to = $('busca-troca'), flags = ['exact', 'word', 'regex'], state = $('busca-estado'), list = $('busca-lista'), swap = $('busca-trocar'), undo = $('busca-desfazer');
  let timer, turn = 0, found = null;
  const options = () => ({ q: q.value, ...Object.fromEntries(flags.map((f) => [f, $(`busca-${f}`).getAttribute('aria-pressed') === 'true'])) });
  function show(mode) {
    $('oficina').classList.toggle('buscando', mode === 'busca'); $('oficina').classList.toggle('no-git', mode === 'git');
    for (const m of ['arquivos', 'busca', 'git']) $(`ver-${m}`).setAttribute('aria-checked', m === mode);
    onSide(mode);
  }
  async function search() {
    const mine = ++turn, o = options();
    undo.hidden = true;
    if (!o.q) { found = null; list.replaceChildren(); state.textContent = ''; swap.disabled = true; return; }
    try {
      const r = await api('search', { ...o, unsaved: Object.fromEntries([...tabs].filter(([, t]) => dirty(t)).map(([p, t]) => [p, t.model.getValue()])) });
      if (mine !== turn) return;
      found = r; state.className = '';
      state.textContent = !r.total ? tr('Nada encontrado.') : r.more ? tr('Mais de {0} resultados. Escreva mais para filtrar.', r.total) : r.total === 1 ? tr('1 resultado') : r.files.length === 1 ? tr('{0} resultados em 1 arquivo', r.total) : tr('{0} resultados em {1} arquivos', r.total, r.files.length);
      list.replaceChildren(...r.files.map((f) => {
        const d = el('details'), s = el('summary', '', base(f.path)); d.open = r.files.length <= 40; s.title = f.path; s.prepend(icon(base(f.path)) ?? ''); s.append(el('small', '', f.matches.length));
        d.append(s, ...f.matches.map((m) => { const b = el('button'); b.append(m.before, el('mark', '', m.text), m.after); b.title = `${f.path}:${m.line}`; b.onclick = attempt(() => openFile(f.path, m.line, m.column, m.length)); return b; }));
        return d;
      }));
    } catch (e) { if (mine !== turn) return; found = null; list.replaceChildren(); state.className = 'erro'; state.textContent = tr(e.message); }
    swap.disabled = !found?.total || found.more;
  }
  const later = () => { clearTimeout(timer); timer = setTimeout(search, 200); };
  q.oninput = later;
  flags.forEach((f) => { const b = $(`busca-${f}`); b.onclick = () => { b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true'); search(); }; });
  $('ver-arquivos').onclick = () => show('arquivos'); $('ver-git').onclick = () => show('git');
  $('ver-busca').onclick = () => { show('busca'); q.focus(); search(); };
  $('busca').onsubmit = (e) => { e.preventDefault(); search(); };
  swap.onclick = attempt(async () => {
    const n = found?.total; if (!n || !confirm(tr('Trocar {0} vezes em {1} arquivos?', n, found.files.length))) return;
    await saveAll();
    const r = await api('replace', { ...options(), to: to.value });
    await changed(r.files); await search();
    state.textContent = tr('Trocas feitas: {0}.', r.total); undo.hidden = !r.files.length;
  });
  undo.onclick = attempt(async () => { const r = await api('replace/undo', {}); await changed(r.files); await search(); });
  function openSearch() {
    const m = editor.getModel(), s = editor.getSelection(), text = m && s && s.startLineNumber === s.endLineNumber ? m.getValueInRange(s) : '';
    if (text) q.value = text;
    show('busca'); q.focus(); q.select(); search();
  }

  /* ---------- Abrir pelo nome ---------- */
  const quick = $('abrir-nome'), name = quick.querySelector('input'), names = quick.querySelector('div');
  let picks = [], chosen = 0;
  // letras na ordem, com preferência para o nome do arquivo e para trechos seguidos
  function score(path, text) {
    const low = path.toLowerCase(), t = text.toLowerCase().replaceAll('\\', '/'), start = path.length - base(path).length, whole = low.indexOf(t, t.includes('/') ? 0 : start);
    if (whole >= 0) return 1000 - (whole - start) * 2 - path.length / 100;
    const initials = (base(path).replace(/\.[^.]*$/, '').match(/[A-Z]|(?:^|[^A-Za-z0-9])[a-z0-9]|^[a-z]/g) ?? []).map((x) => x.at(-1)).join('').toLowerCase();      // tls = TaskListScreen
    if (t.length > 1 && initials.startsWith(t)) return 800 - path.length / 100;
    let i = -1, sum = 0;
    for (const c of t) { const n = low.indexOf(c, i + 1); if (n < 0) return -1; sum += (n === i + 1 ? 6 : 1) + (n >= start ? 2 : 0); i = n; }
    return sum - path.length / 100;
  }
  function drawQuick() {
    const t = name.value.trim(), files = all().filter((i) => !i.children && !i.bundle).map((i) => i.path), recent = [...tabs.keys()].reverse();
    picks = (t ? files.map((p) => [p, score(p, t)]).filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1]).map(([p]) => p) : [...new Set([...recent, ...files])]).slice(0, 12);
    chosen = Math.max(0, Math.min(chosen, picks.length - 1));
    names.replaceChildren(...(picks.length ? picks.map((p, i) => { const b = el('button', i === chosen ? 'atual' : ''); b.type = 'button'; b.tabIndex = -1; b.append(icon(base(p)) ?? '', el('b', '', base(p)), el('span', '', folderOf(p))); b.onclick = () => go(p); return b; }) : [el('p', 'nada', tr('Nada encontrado.'))]));
  }
  const go = (p) => { quick.close(); attempt(() => openFile(p))(); };
  name.oninput = () => { chosen = 0; drawQuick(); };
  name.onkeydown = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); chosen = (chosen + (e.key === 'ArrowDown' ? 1 : -1) + picks.length) % (picks.length || 1); drawQuick(); }
    if (e.key === 'Enter') { e.preventDefault(); if (picks[chosen]) go(picks[chosen]); }
  };
  quick.onclick = (e) => { if (e.target === quick) quick.close(); };

  /* ---------- Menu dos arquivos ---------- */
  const menu = $('menu');
  async function moveTo(from, dest) {
    if (from === dest) return;
    await saveAll();
    const open = [...tabs.keys()].filter((p) => under(p, from)), was = current();
    const r = await api('move', { from, to: dest });
    const now = (p) => (under(p, from) ? r.path + p.slice(from.length) : p);
    open.forEach((p) => dropTab(p));
    await loadTree();
    for (const p of open) await openFile(now(p));
    if (was && now(was) !== current()) await openFile(now(was));
    await changed(r.files.filter((p) => !open.some((o) => now(o) === p)));
  }
  const create = (dir) => ask(tr('Novo arquivo'), tr('Criar'), [[tr('Caminho no projeto'), dir ? `${dir}/` : '', 'NovaTela.swift']], async (path) => { await api('create', { path }); await loadTree(); await openFile(path); });
  const createDir = (dir) => ask(tr('Nova pasta'), tr('Criar'), [[tr('Caminho no projeto'), dir ? `${dir}/` : '']], async (path) => { await api('folder', { path }); await loadTree(); });
  const rename = (p) => { ask(tr('Renomear'), tr('Renomear'), [[tr('Nome'), base(p)]], async (n) => { if (/[\\/]/.test(n)) throw new Error('Nome inválido.'); await moveTo(p, [folderOf(p), n].filter(Boolean).join('/')); });
    const i = $('dialogo').querySelector('input'), dot = isDir(p) ? -1 : i.value.indexOf('.'); i.setSelectionRange(0, dot > 0 ? dot : i.value.length); };
  const move = (p) => ask(tr('Mover para outra pasta'), tr('Mover'), [[tr('Pasta'), folderOf(p), '', ['', ...all().filter((i) => i.children && !under(i.path, p)).map((i) => i.path)]]], async (dir) => moveTo(p, [dir, base(p)].filter(Boolean).join('/')));
  const remove = async (p) => {
    if (!confirm(isDir(p) ? tr('Mandar a pasta {0} e tudo dentro dela para a Lixeira?', base(p)) : tr('Mandar {0} para a Lixeira?', base(p)))) return;
    const open = [...tabs.keys()].filter((o) => under(o, p));
    await api('remove', { path: p });
    open.forEach((o) => dropTab(o)); await loadTree();
    if (!current() && tabs.size) await openFile([...tabs.keys()].at(-1));
  };
  function popup(p, x, y) {
    const dir = isDir(p) ? p : folderOf(p), item = (text, key, run) => { const b = el('button', '', tr(text)); b.setAttribute('role', 'menuitem'); if (key) b.append(el('kbd', '', key)); b.onclick = () => { menu.hidePopover(); attempt(run)(); }; return b; };
    menu.replaceChildren(item('Novo arquivo', '', () => create(dir)), item('Nova pasta', '', () => createDir(dir)), ...(p ? [el('hr'), item('Renomear', 'F2', () => rename(p)), item('Mover para…', '', () => move(p)), item('Copiar caminho', '', () => navigator.clipboard.writeText(p)), el('hr'), item('Apagar', 'Del', () => remove(p))] : []));
    menu.showPopover();
    menu.style.left = `${Math.min(x, innerWidth - menu.offsetWidth - 6)}px`; menu.style.top = `${Math.min(y, innerHeight - menu.offsetHeight - 6)}px`;
    menu.querySelector('button').focus();
  }
  menu.onkeydown = (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault(); const b = [...menu.querySelectorAll('button')]; b[(b.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1) + b.length) % b.length].focus();
  };
  const box = $('arvore'), of = (e) => e.target.closest('button[data-path]');
  box.oncontextmenu = (e) => {
    e.preventDefault(); if (e.target.closest('button:disabled')) return;
    const b = of(e), r = b?.getBoundingClientRect(), keyboard = e.button !== 2;
    popup(b?.dataset.path ?? '', keyboard && r ? r.left + 30 : e.clientX, keyboard && r ? r.bottom : e.clientY);
  };
  box.onkeydown = (e) => { const p = of(e)?.dataset.path; if (!p || e.ctrlKey || e.altKey) return; if (e.key === 'F2') { e.preventDefault(); rename(p); } if (e.key === 'Delete') { e.preventDefault(); attempt(() => remove(p))(); } };
  // arrastar para outra pasta
  let dragged = null, over = null;
  const mark = (b) => { if (over !== b) { over?.classList.remove('alvo'); over = b; over?.classList.add('alvo'); } };
  const dest = (e) => { const b = of(e), p = b?.dataset.path ?? '', dir = isDir(p) ? p : folderOf(p); return dragged && !under(dir, dragged) && dir !== folderOf(dragged) ? { dir, b: dir ? [...box.querySelectorAll('button[data-path]')].find((x) => x.dataset.path === dir) : box } : null; };
  box.ondragstart = (e) => { dragged = of(e)?.dataset.path ?? null; e.dataTransfer.effectAllowed = 'move'; };
  box.ondragover = (e) => { const d = dest(e); mark(d?.b ?? null); if (d) e.preventDefault(); };
  box.ondragleave = (e) => { if (!box.contains(e.relatedTarget)) mark(null); };
  box.ondragend = () => { mark(null); dragged = null; };
  box.ondrop = (e) => { const d = dest(e), from = dragged; mark(null); dragged = null; if (d) { e.preventDefault(); attempt(() => moveTo(from, [d.dir, base(from)].filter(Boolean).join('/')))(); } };

  return { openSearch, create, reset() { q.value = ''; to.value = ''; show('arquivos'); search(); }, openQuick() { if (quick.open) return; name.value = ''; chosen = 0; drawQuick(); quick.showModal(); } };
}
