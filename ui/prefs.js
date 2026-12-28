// Configurações do NoMac: geral, aparência, contas e sobre. As do app aberto ficam em settings.js.
export function createPrefs({ api, tr, el, box, helpers, leave, renderLogin, reload, opened, changed }) {
  const $ = (s) => box.querySelector(s), all = (s) => [...box.querySelectorAll(s)], WHO = { claude: 'Claude', codex: 'Codex' };
  let data = null, form = false, login = null, wrong = {}, entering = null, copied = false;
  const go = (key, fn) => async (e) => { e?.preventDefault?.(); wrong[key] = null; try { await fn(); } catch (x) { wrong[key] = x.message; } draw(); };
  const button = (text, fn, cls = '') => { const b = el('button', cls, tr(text)); b.type = 'button'; b.onclick = fn; return b; };
  const load = async () => { try { data = await api('contas'); login = data.github.login; } catch (e) { wrong.apple = e.message; } draw(); };
  const row = (key, name, on, text, ...more) => { const s = el('section', 'conta-linha'), top = el('div', 'topo'), mid = el('div'); s.dataset.conta = key; mid.append(el('b', '', name), el('span', on ? 'ligada' : '', text)); top.append(mid, ...more); s.append(top); if (wrong[key]) { const p = el('p', 'erro', tr(wrong[key])); p.setAttribute('role', 'alert'); s.append(p); } return s; };
  function apple() {
    const a = data?.apple, s = row('apple', 'Apple', a?.ready, !data ? tr('Conferindo…') : a?.why ? tr(a.why) : a?.ready ? tr('Ligada. O NoMac assina os seus apps neste computador.') : tr('Para instalar no iPhone. Precisa da conta paga de desenvolvedor.'),
      ...(!data ? [] : a?.ready ? [button('Desligar', go('apple', async () => { if (!confirm(tr('Desligar a conta da Apple? O NoMac apaga a chave deste computador.'))) return; await api('apple/forget', {}); await load(); changed(); }))] : form ? [button('Cancelar', () => { form = false; draw(); })] : [button('Ligar', () => { form = true; draw(); $('.issuer')?.focus(); }, 'primario')]));
    if (!form || a?.ready) return s;
    const f = el('form'), ol = el('ol'), li = (text, ...x) => { const l = el('li'); l.append(el('p', '', tr(text)), ...x); ol.append(l); }, i = Object.assign(el('input', 'issuer'), { placeholder: '00000000-0000-0000-0000-000000000000', spellcheck: false, autocomplete: 'off', required: true }), pick = el('button', 'primario', tr('Escolher arquivo'));
    i.setAttribute('aria-label', 'Issuer ID');
    li('No site da Apple, crie uma chave de equipe com a função App Manager.', button('Abrir o site', go('apple', () => api('publish/link', { id: 'chave' }))));
    li('Copie o Issuer ID, que fica acima da lista de chaves, e cole aqui.', i); li('Baixe a chave e escolha o arquivo.', pick);
    f.append(ol, el('p', 'nota', tr('A chave fica cifrada neste computador. O NoMac usa só o serviço oficial da Apple e nunca pede a sua senha.')));
    f.onsubmit = async (e) => { e.preventDefault(); pick.disabled = true; pick.textContent = tr('Conferindo com a Apple…'); await go('apple', async () => { await api('apple/connect', { issuer: i.value }); data = await api('contas'); if (data.apple?.ready) { form = false; changed(); } })(); };
    s.append(f); return s;
  }
  function github() {
    const on = data?.github.on, s = row('github', 'GitHub', on, !data ? tr('Conferindo…') : login?.step === 'instalando' ? tr('Instalando o programa do GitHub. Aceite a permissão do Windows.') : login?.step === 'abrindo' ? tr('Pedindo o código ao GitHub…') : login ? tr('Esperando você confirmar no site do GitHub.') : on ? tr('Ligada. É o Mac do GitHub que monta os seus apps.') : tr('Para montar os seus apps num Mac do GitHub.'),
      ...(!data || on ? [] : login ? [button('Cancelar', go('github', () => api('github/cancel', {})))] : [button('Entrar', go('github', () => api('github/login', {})), 'primario')]));
    if (login?.code && !on) {
      const d = el('div', 'codigo-github'), code = el('output', '', login.code);
      d.append(code, button(copied ? 'Código copiado' : 'Copiar e abrir o GitHub', go('github', async () => { await navigator.clipboard.writeText(login.code); copied = true; await api('github/open', {}); }), 'primario'), el('p', 'nota', tr('Cole o código na página que abrir e autorize. O NoMac percebe sozinho e não vê a sua senha.')));
      s.append(d);
    }
    return s;
  }
  function helper(h) {
    const on = h.state === 'pronto', s = row(h.id, h.name ?? WHO[h.id], on, on ? [h.email, h.plan].filter(Boolean).join(', ') || tr('Ligada.') : h.state === 'ausente' ? tr('O programa ainda não está neste computador.') : tr('Para pedir mudanças no app escrevendo.'),
      on ? button('Sair', () => leave(h).then(draw)) : entering === h.id ? button('Fechar', () => { entering = null; draw(); }) : button(h.state === 'ausente' ? 'Instalar' : 'Entrar', () => { entering = h.id; draw(); }, 'primario'));
    if (!on && entering === h.id) s.append(renderLogin(h));
    return s;
  }
  function draw() {
    if (!box.open || $('.contas').contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
    $('.contas').replaceChildren(apple(), github(), ...helpers().map(helper));
  }
  function tab(name, focus) {
    all('[role=tab]').forEach((b) => { const on = b.dataset.aba === name; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; if (on && focus) b.focus(); });
    all('[role=tabpanel]').forEach((s) => { s.hidden = s.dataset.aba !== name; }); $('.folha').scrollTop = 0;
    if (name === 'aparencia') opened(); if (name === 'contas') { draw(); load(); reload().then(draw, () => {}); }
  }
  const tabs = all('[role=tab]');
  tabs.forEach((b, i) => { b.onclick = () => tab(b.dataset.aba); b.onkeydown = (e) => { const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (d) { e.preventDefault(); tab(tabs[(i + d + tabs.length) % tabs.length].dataset.aba, true); } }; });
  $('.sair').onclick = () => box.close();
  return {
    draw, open(name = 'geral') { wrong = {}; copied = false; if (!box.open) box.showModal(); tab(name); },
    // Aberto por outra tela, já no ponto certo: a conta da Apple com o passo a passo, ou o código do GitHub.
    async account(key) { this.open('contas'); if (key === 'apple') { form = true; draw(); } else if (!login) await go('github', () => api('github/login', {}))(); },
    event(e) { login = e.login; if (e.error) wrong.github = e.error; if (!login) copied = false; if (e.ok) { load(); changed(); } draw(); },
  };
}
