// Ajustes do app em tela: geral e ícone, permissões e bibliotecas, sem abrir arquivo nenhum.
const $ = (id) => document.getElementById(id);
const HINT = { expo: ['expo-camera', 'expo-image-picker', 'expo-location', 'expo-notifications', 'expo-router', '@react-native-async-storage/async-storage'], 'react-native': ['@react-navigation/native', 'react-native-screens', 'react-native-safe-area-context', '@react-native-async-storage/async-storage'], flutter: ['http', 'provider', 'shared_preferences', 'image_picker', 'geolocator', 'go_router'], xcode: ['simibac/ConfettiSwiftUI', 'markiv/SwiftUI-Shimmer', 'apple/swift-algorithms'] };
export function createSettings({ api, tr, el, attempt, saveAll, done, busy }) {
  const d = $('ajustes'); let s = null, form = null, tab = 'geral', working = null, message = '', bad = false, icon = null;
  const say = (t, b = false) => { message = t; bad = b; const p = d.querySelector('footer p'); if (p) { p.textContent = t; p.className = b ? 'erro' : ''; } };
  const fill = () => { form = { name: s.name, id: s.id, version: s.version, build: s.build, ipad: s.ipad, permissions: Object.fromEntries(s.permissions.map((p) => [p.key, p.text])) }; icon = null; };
  const patch = () => { const p = {}; for (const k of ['name', 'id', 'version', 'build', 'ipad']) if (form[k] !== s[k]) p[k] = form[k]; const u = Object.fromEntries(s.permissions.filter((x) => form.permissions[x.key] !== x.text).map((x) => [x.key, form.permissions[x.key]])); if (Object.keys(u).length) p.permissions = u; return p; };
  const field = (k, label, more = {}) => { const l = el('label', '', tr(label)), i = Object.assign(el('input'), { spellcheck: false, value: form[k], ...more }); i.oninput = () => { form[k] = i.value; paint(); }; l.append(i); return l; };
  const paint = () => { const b = d.querySelector('#ajustes-salvar'); if (b) b.disabled = !!working || (!icon && !Object.keys(patch()).length); };

  /* ---------- Ícone ---------- */
  // Qualquer imagem vira o quadrado de 1024 que a Apple pede: corta o centro e põe fundo branco onde for transparente.
  const choose = async (file) => {
    if (!file) return; let img; try { img = await createImageBitmap(file); } catch { return say(tr('Essa imagem não abriu. Use PNG ou JPG.'), true); }
    const c = document.createElement('canvas'), n = 1024, side = Math.min(img.width, img.height); c.width = c.height = n; const x = c.getContext('2d', { willReadFrequently: true });
    x.fillStyle = '#fff'; x.fillRect(0, 0, n, n); x.imageSmoothingQuality = 'high'; x.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, n, n);
    const px = x.getImageData(0, 0, n, n).data, rgb = new Uint8Array(n * n * 3); for (let i = 0, j = 0; i < px.length; i += 4) { rgb[j++] = px[i]; rgb[j++] = px[i + 1]; rgb[j++] = px[i + 2]; }
    let text = ''; for (let i = 0; i < rgb.length; i += 32766) text += btoa(String.fromCharCode(...rgb.subarray(i, i + 32766)));
    icon = { rgb: text, url: c.toDataURL('image/png') }; say(side < n ? tr('A imagem é menor que 1024 por 1024 e pode ficar borrada.') : ''); draw();
  };
  function general() {
    const box = el('div', 'geral'), left = el('div', 'icone'), b = el('button'), right = el('div'), pick = Object.assign(el('input'), { type: 'file', accept: 'image/png,image/jpeg,image/webp', hidden: true }), src = icon?.url ?? (s.icon ? `data:image/png;base64,${s.icon.data}` : null);
    if (src) { b.className = 'tem'; b.append(Object.assign(el('img'), { src, alt: tr('Ícone do app') })); } else b.textContent = tr('Escolher'); b.title = tr('Trocar o ícone'); b.onclick = () => pick.click(); pick.onchange = () => choose(pick.files[0]);
    left.ondragover = (e) => { e.preventDefault(); b.classList.add('alvo'); }; left.ondragleave = () => b.classList.remove('alvo'); left.ondrop = (e) => { e.preventDefault(); choose(e.dataTransfer.files[0]); }; b.disabled = s.missing;
    left.append(b, pick, el('small', '', tr('Clique ou solte uma imagem')));
    const id = field('id', 'Identificador', { placeholder: 'br.com.suaempresa.app' }), two = el('div', 'dupla'), pad = el('label', 'lado'), c = el('input'); c.type = 'checkbox'; c.checked = form.ipad; c.onchange = () => { form.ipad = c.checked; paint(); }; pad.append(c, tr('Também funciona no iPad'));
    two.append(field('version', 'Versão', { placeholder: '1.0.0' }), field('build', 'Compilação', { placeholder: '1' }));
    if (!s.missing) right.append(field('name', 'Nome embaixo do ícone', { maxLength: 60 }), id); right.append(two); if (!s.missing) right.append(pad); else right.append(el('p', 'fraco', tr('O projeto ainda não tem a pasta ios. O NoMac cria uma provisória para rodar; nome e ícone ficam nela quando você criar a sua.'))); box.append(left, right); return [box];
  }
  function permissions() {
    if (s.missing) return [el('p', 'fraco', tr('O projeto ainda não tem a pasta ios.'))];
    return [el('p', 'fraco', tr('Marque o que o app usa e diga por quê. O iPhone mostra esse texto quando pede a permissão.')), ...s.permissions.map((p) => {
      const r = el('div', 'permissao'), l = el('label', 'lado'), c = el('input'), t = Object.assign(el('input'), { value: form.permissions[p.key], placeholder: tr(p.example), hidden: !form.permissions[p.key] }), name = tr(p.label);
      c.type = 'checkbox'; c.checked = !!form.permissions[p.key]; l.append(c, name[0].toUpperCase() + name.slice(1)); t.ariaLabel = tr('Por que o app usa: {0}', name);
      c.onchange = () => { t.hidden = !c.checked; t.value = c.checked ? p.text || tr(p.example) : ''; form.permissions[p.key] = t.value; if (c.checked) { t.focus(); t.select(); } paint(); }; t.oninput = () => { form.permissions[p.key] = t.value; paint(); }; r.append(l, t); return r;
    })];
  }
  const change = (label, body) => async () => {
    if (working) return; working = label; say(label); draw();
    try {
      await saveAll(); const r = await api('settings/library', body);
      if (r.choose) { working = null; const list = r.choose, box = el('div', 'sugere'); say(tr('Escolha o que usar deste pacote:')); draw(); for (const p of list) { const b = el('button', '', p); b.onclick = change(tr('Colocando {0}…', p), { ...body, products: [p] }); box.append(b); } d.querySelector('.por').after(box); return; }
      const keep = form; s = await api('settings'); form = keep; await done(['package.json', 'app.json', 'pubspec.yaml']); say(body.add ? tr('Pronto. Ela entra no app na próxima vez que você executar.') : tr('Biblioteca tirada.'));
    } catch (e) { say(tr(e.message), true); }
    working = null; draw();
  };
  function libraries() {
    const f = el('form', 'por'), i = Object.assign(el('input'), { spellcheck: false, placeholder: s.kind === 'xcode' ? 'https://github.com/dono/pacote' : tr('Nome da biblioteca') }), b = el('button', 'primario', tr('Adicionar')); i.ariaLabel = tr('Biblioteca'); b.disabled = !!working; f.append(i, b); f.onsubmit = (e) => { e.preventDefault(); const n = i.value.trim(); if (n) change(tr('Colocando {0}…', n), { add: n })(); };
    const have = new Set(s.libraries.map((x) => x.name.toLowerCase())), hints = el('div', 'sugere'); for (const n of HINT[s.kind] ?? []) if (!have.has(n.toLowerCase())) { const h = el('button', '', `+ ${n}`); h.disabled = !!working; h.onclick = change(tr('Colocando {0}…', n), { add: n }); hints.append(h); }
    return [f, hints, ...(s.libraries.length ? s.libraries.map((x) => { const r = el('div', 'bib'), n = el('b', '', x.name); n.title = x.about ?? x.name; r.append(n, el('small', '', x.version ?? '')); if (!x.base) { const o = el('button', '', tr('Tirar')); o.disabled = !!working; o.ariaLabel = tr('Tirar {0}', x.name); o.onclick = change(tr('Tirando {0}…', x.name), { remove: x.id }); r.append(o); } return r; }) : [el('p', 'fraco', tr('Nenhuma biblioteca ainda.'))])];
  }
  const save = async () => {
    if (working) return; if (busy()) return say(tr('Espere a compilação terminar.'), true); const p = patch(), had = !!icon; working = 'x'; paint();
    try { await saveAll(); const files = Object.keys(p).length ? (await api('settings', p)).files : []; if (icon) await api('settings/icon', { rgb: icon.rgb }); s = await api('settings'); fill(); await done([...files, ...(had ? ['app.json'] : [])]); say(tr('Salvo. Execute de novo para ver no iPhone.')); } catch (e) { say(tr(e.message), true); }
    working = null; draw();
  };
  function draw() {
    const head = el('header'), tabs = el('div', 'troca'), body = el('div', 'corpo'), foot = el('footer'), p = el('p', bad ? 'erro' : '', message), close = el('button', '', tr('Fechar')), at = d.querySelector('.corpo')?.scrollTop ?? 0;
    for (const [id, label] of [['geral', 'Geral'], ['permissoes', 'Permissões'], ['bibliotecas', 'Bibliotecas']]) { const b = el('button', '', tr(label)); b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', id === tab); b.onclick = () => { tab = id; say(''); draw(); d.querySelector('.corpo').scrollTop = 0; }; tabs.append(b); }
    head.append(el('h2', '', tr('Ajustes do app')), tabs); p.setAttribute('role', 'status'); close.onclick = () => d.close(); foot.append(p, close);
    if (s.locked && tab !== 'bibliotecas') body.append(el('p', 'fraco', tr('Os ajustes deste app ficam em {0}, que é um programa. Mude direto nele.', s.locked)));
    else { body.append(...(tab === 'geral' ? general() : tab === 'permissoes' ? permissions() : libraries())); if (tab !== 'bibliotecas') { const b = el('button', 'primario', tr('Salvar')); b.id = 'ajustes-salvar'; b.onclick = save; foot.append(b); } }
    d.replaceChildren(head, body, foot); body.scrollTop = at; paint();
  }
  $('abrir-ajustes').onclick = attempt(async () => { await saveAll(); s = await api('settings'); fill(); message = ''; bad = false; working = null; draw(); d.showModal(); });
}
