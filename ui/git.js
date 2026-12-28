// Git na lateral: ramo, mudanças, salvar versão, enviar e receber, histórico e a comparação lado a lado.
const $ = (id) => document.getElementById(id);
const LETTER = { novo: 'N', mudou: 'M', apagado: 'A', renomeado: 'R', conflito: '!' }, WORD = { novo: 'Novo', mudou: 'Mudou', apagado: 'Apagado', renomeado: 'Mudou de nome', conflito: 'Em conflito' };

export function createGit({ monaco, api, tr, el, icon, ask, attempt, saveAll, openFile, reload, who, langOf }) {
  const box = $('git'), off = new Set(); let s = null, side = 'arquivos', log = null, open = null, inside = [], busy = null, error = null, text = '', diff = null, pair = [], turn = 0, timer;
  const button = (label, fn, main) => { const b = el('button', main ? 'primario' : '', tr(label)); b.type = 'button'; b.disabled = !!busy; b.onclick = fn; return b; };
  const visible = () => side === 'git';
  async function load(history = visible()) {
    const mine = turn += 1; let r; try { r = await api('git'); } catch (e) { r = { state: 'erro', text: e.message }; } if (mine !== turn) return;
    s = r; $('n-git').textContent = s.files?.length || ''; $('pe-ramo').hidden = !s.branch; $('pe-ramo').textContent = s.branch ? `${s.branch}${s.files?.length ? '*' : ''}` : '';
    if (history && s.state === 'ok') { const l = (await api('git/log').catch(() => ({ items: [] }))).items; if (mine !== turn) return; log = l; }
    if (visible()) draw();
  }
  // Uma operação por vez; o aviso de erro fica na própria lateral.
  const job = (name, fn, { files = false } = {}) => async () => {
    if (busy) return; busy = name; error = null; draw();
    try { await fn(); } catch (e) { error = e.message; }
    busy = null; if (files) { closeDiff(); await reload().catch(() => {}); } await load(true);
  };
  const chosen = () => s.files.filter((f) => !off.has(f.path));

  /* ---------- Comparação ---------- */
  function closeDiff() { if ($('comparar').hidden) return; $('comparar').hidden = true; diff?.setModel(null); pair.forEach((m) => m.dispose()); pair = []; }
  const compare = (f, commit) => attempt(async () => {
    await saveAll(); const r = await api('git/sides', { path: f.path, from: f.from, commit }); closeDiff();
    if (r.binary) { error = 'Este arquivo não é de texto.'; return draw(); }
    diff ??= monaco.editor.createDiffEditor($('comparar').querySelector('section'), { automaticLayout: true, readOnly: true, originalEditable: false, renderSideBySide: true, useInlineViewWhenSpaceIsLimited: true, fontFamily: '"JetBrains Mono", Consolas, monospace', fontLigatures: true, fontSize: 13, lineHeight: 21, minimap: { enabled: false }, scrollBeyondLastLine: false, hideUnchangedRegions: { enabled: true }, renderOverviewRuler: false });
    pair = [r.before, r.after].map((t) => monaco.editor.createModel(t, langOf(f.path))); $('comparar').hidden = false; diff.setModel({ original: pair[0], modified: pair[1] });
    const b = $('comparar').querySelector('b'); b.textContent = `${f.path}  ·  ${commit ? tr('nesta versão') : tr('antes e agora')}`; $('comparar-abrir').hidden = f.kind === 'apagado' || !!commit; $('comparar-abrir').onclick = attempt(() => openFile(f.path));
  });
  $('comparar-fechar').onclick = closeDiff;

  /* ---------- Lateral ---------- */
  function line(f, commit) {
    const r = el('div', 'git-arq'), name = f.path.split('/').pop(), dir = f.path.slice(0, -name.length - 1), b = el('button'); b.type = 'button';
    if (!commit) { const c = el('input'); c.type = 'checkbox'; c.checked = !off.has(f.path); c.ariaLabel = tr('Incluir {0}', f.path); c.onchange = () => { c.checked ? off.delete(f.path) : off.add(f.path); draw(); }; r.append(c); }
    b.append(icon(name) ?? '', name, el('small', '', dir)); b.title = f.from ? `${f.from} → ${f.path}` : f.path; b.onclick = f.kind === 'conflito' ? attempt(() => openFile(f.path)) : compare(f, commit); r.append(b);
    if (!commit && f.kind !== 'conflito') { const x = button('Descartar', () => { if (confirm(f.kind === 'novo' ? tr('Mandar {0} para a Lixeira?', name) : tr('Descartar as mudanças de {0}? Não dá para desfazer.', name))) job('descartar', () => api('git/discard', { files: [f.path] }), { files: true })(); }); x.className = 'volta'; x.textContent = '↶'; x.title = tr('Descartar mudanças'); x.ariaLabel = x.title; r.append(x); }
    const i = el('i', `g-${f.kind}`, LETTER[f.kind]); i.title = tr(WORD[f.kind]); r.append(i); return r;
  }
  const commit = async () => {
    await saveAll();
    try { await api('git/commit', { message: text, files: chosen().map((f) => f.path) }); } catch (e) {
      if (!/nome e e-mail/.test(e.message)) throw e;
      ask(tr('Quem está salvando?'), tr('Salvar'), [[tr('Seu nome'), ''], [tr('Seu e-mail'), '']], async (name, email) => { await api('git/identity', { name, email }); setTimeout(job('salvar', commit), 0); }); return;
    }
    text = ''; closeDiff();
  };
  const connect = () => ask(tr('Ligar ao GitHub'), tr('Ligar e enviar'), [[tr('Endereço do repositório'), '', 'https://github.com/voce/meu-app']], async (url) => { await api('git/remote', { url }); setTimeout(job('enviar', () => api('git/push', {})), 0); });
  const newBranch = () => ask(tr('Novo ramo'), tr('Criar'), [[tr('Nome'), '', 'tela-de-login']], async (name) => { await api('git/switch', { name: name.trim().replace(/\s+/g, '-'), create: true }); load(true); });
  const branches = (e) => { const at = e.currentTarget.getBoundingClientRect(); attempt(async () => {
    const { items } = await api('git/branches'), m = $('menu'), item = (label, fn, on) => { const b = el('button', '', label); b.setAttribute('role', 'menuitem'); if (on) b.append(el('kbd', '', '✓')); b.onclick = () => { m.hidePopover(); fn(); }; return b; };
    const go = (b) => job('trocar', async () => { await saveAll(); await api('git/switch', { name: b.name }); }, { files: true });
    m.replaceChildren(item(tr('Novo ramo…'), newBranch), el('hr'), ...items.slice(0, 14).map((b) => item(b.remote ? `${b.name} (GitHub)` : b.name, b.now ? () => {} : go(b), b.now)));
    const others = items.filter((b) => !b.now && !b.remote).slice(0, 6); if (others.length && !s.merging) m.append(el('hr'), ...others.map((b) => item(tr('Juntar {0} neste ramo', b.name), job('juntar', async () => { await saveAll(); await api('git/merge', { name: b.name }); }, { files: true }))));
    m.showPopover(); m.style.left = `${at.left}px`; m.style.top = `${Math.min(at.bottom + 3, innerHeight - m.offsetHeight - 6)}px`; m.querySelector('button').focus();
  })(); };
  const DOING = { salvar: 'Salvando…', enviar: 'Enviando…', receber: 'Recebendo…', trocar: 'Trocando de ramo…', juntar: 'Juntando…', descartar: 'Descartando…', criar: 'Criando…', sugerir: 'Lendo as mudanças…' };
  function draw() {
    if (!s) return box.replaceChildren(el('p', '', tr('Lendo…')));
    const say = busy ? el('p', '', tr(DOING[busy])) : error ? el('p', 'erro', tr(error)) : null; if (say) say.setAttribute('role', busy ? 'status' : 'alert');
    if (s.state === 'sem-git') { const a = el('p'), l = el('a', '', 'git-scm.com/download/win'); l.href = 'https://git-scm.com/download/win'; l.target = '_blank'; a.append(tr('O Git não está instalado neste computador.'), ' ', l); return box.replaceChildren(a); }
    if (s.state === 'erro') return box.replaceChildren(el('p', 'erro', tr(s.text)), button('Tentar de novo', () => load(true)));
    if (s.state === 'sem-repo') return box.replaceChildren(el('p', '', tr('O Git guarda cada versão do seu app, para você voltar atrás e enviar ao GitHub. Este projeto ainda não tem.')), button('Começar a usar o Git', job('criar', () => api('git/init', {})), true), ...(say ? [say] : []));
    const top = el('div', 'git-ramo'), name = button('', branches); name.textContent = `${s.branch ?? tr('Sem ramo')} ▾`; name.title = tr('Trocar, criar ou juntar ramos'); top.append(name);
    if (s.remote) { const down = button('', job('receber', async () => { await saveAll(); await api('git/pull', {}); }, { files: true })), up = button('', job('enviar', () => api('git/push', {}))); down.textContent = `↓ ${s.behind || ''}`; up.textContent = `↑ ${s.ahead || ''}`; down.title = tr('Receber do GitHub'); up.title = tr('Enviar ao GitHub'); down.ariaLabel = down.title; up.ariaLabel = up.title; if (!s.upstream) down.disabled = true; top.append(down, up); }
    else if (!s.empty) top.append(button('Ligar ao GitHub', connect));
    const parts = [top]; if (say) parts.push(say);
    if (s.merging) { const j = el('div', 'git-junta'); j.append(el('p', '', tr('Junção em andamento. Resolva os arquivos com ! e salve uma versão.')), button('Cancelar a junção', job('juntar', () => api('git/abort', {}), { files: true }))); parts.push(j); }
    if (s.files.length) {
      const t = Object.assign(el('textarea'), { rows: 2, placeholder: tr('O que mudou?'), value: text, id: 'git-texto' }); t.ariaLabel = tr('Mensagem da versão'); t.oninput = () => { text = t.value; };
      t.onkeydown = (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); e.stopPropagation(); job('salvar', commit)(); } };
      const n = chosen().length, row = el('div', 'git-pe'), save = button(s.files.length === n ? 'Salvar versão' : 'Salvar {0} arquivos', job('salvar', commit), true), hint = button('Sugerir', job('sugerir', async () => { await saveAll(); text = (await api('git/suggest', { who: who(), files: chosen().map((f) => f.path) })).text; }));
      if (s.files.length !== n) save.textContent = n === 1 ? tr('Salvar 1 arquivo') : tr('Salvar {0} arquivos', n); save.disabled ||= !n; save.title = 'Ctrl+Enter'; hint.title = tr('A IA lê as mudanças marcadas e escreve a mensagem'); hint.disabled ||= !n; row.append(save, hint);
      const h = el('h3'), c = el('input'); c.type = 'checkbox'; c.checked = n > 0; c.indeterminate = n > 0 && n < s.files.length; c.ariaLabel = tr('Marcar todos'); c.onchange = () => { if (n === s.files.length) s.files.forEach((f) => off.add(f.path)); else off.clear(); draw(); }; h.append(c, s.files.length === 1 ? tr('1 mudança') : tr('{0} mudanças', s.files.length));
      parts.push(t, row, h, ...s.files.slice(0, 400).map((f) => line(f))); if (s.files.length > 400) parts.push(el('p', '', tr('E mais {0}.', s.files.length - 400)));
    } else if (!s.merging) parts.push(el('p', '', s.ahead ? (s.ahead === 1 ? tr('Tudo salvo. Falta enviar 1 versão ao GitHub.') : tr('Tudo salvo. Falta enviar {0} versões ao GitHub.', s.ahead)) : tr('Tudo salvo. Nenhuma mudança desde a última versão.')));
    if (log?.length) { parts.push(el('h3', '', tr('Histórico')), ...log.flatMap((c) => {
      const b = el('button', 'git-versao'), t = el('b', '', c.text), d = el('small', '', `${c.who} · ${new Date(c.when * 1000).toLocaleString(document.documentElement.lang, { dateStyle: 'short', timeStyle: 'short' })}`); b.type = 'button'; b.append(t); d.prepend(...c.refs.slice(0, 2).map((r) => el('em', '', r))); b.append(d); b.title = `${c.text}\n${c.id.slice(0, 8)}`;
      b.onclick = attempt(async () => { if (open === c.id) open = null; else { inside = (await api('git/files', { commit: c.id })).items; open = c.id; } draw(); });
      if (open !== c.id) return [b]; const list = el('div', 'git-dentro'); list.append(...inside.slice(0, 200).map((f) => line(f, c.id))); return [b, list];
    })); }
    const focus = document.activeElement?.id === 'git-texto' ? document.activeElement.selectionStart : null, y = box.scrollTop; box.replaceChildren(...parts); box.scrollTop = y; if (focus !== null) { $('git-texto')?.focus(); $('git-texto')?.setSelectionRange(focus, focus); }
  }
  const stale = () => { clearTimeout(timer); timer = setTimeout(() => load(), 250); };
  addEventListener('focus', () => { if (s && !busy) stale(); });
  return { closeDiff, stale, side(m) { side = m; if (m === 'git') { draw(); load(true); } else closeDiff(); }, reset() { closeDiff(); s = null; log = null; open = null; error = null; text = ''; off.clear(); $('n-git').textContent = ''; $('pe-ramo').hidden = true; load(false); } };
}
