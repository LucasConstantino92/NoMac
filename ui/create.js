// Janela "Novo app": tecnologia, arquitetura e o que falta instalar antes de criar.
const TECHS = [
  ['swift', 'Swift', 'O padrão da Apple', '0 0 24 24', '#f05138', 'M17.087 19.721c-2.36 1.36-5.59 1.5-8.86.1a13.8 13.8 0 0 1-6.23-5.32c.67.55 1.46 1 2.3 1.4 3.37 1.57 6.73 1.46 9.1 0-3.37-2.59-6.24-5.96-8.37-8.71-.45-.45-.78-1.01-1.12-1.51 8.28 6.05 7.92 7.59 2.41-1.01 4.89 4.94 9.43 7.74 9.43 7.74.16.09.25.16.36.22.1-.25.19-.51.26-.78.79-2.85-.11-6.12-2.08-8.81 4.55 2.75 7.25 7.91 6.12 12.24-.03.11-.06.22-.05.39 2.24 2.83 1.64 5.78 1.35 5.22-1.21-2.39-3.48-1.65-4.62-1.17'],
  ['expo', 'React Native com Expo', 'Abre também no seu iPhone', '0 0 16 16', 'currentColor', 'M9.696 2.672c-.515-.787-.637-.892-1.687-.892h-.025c-1.05 0-1.165.105-1.687.892-.484.74-5.295 9.583-5.295 9.83.008.428.157.841.424 1.176.337.487.92.758 1.343.327.288-.29 3.375-5.63 4.865-7.649a.447.447 0 0 1 .731 0c1.49 2.02 4.578 7.359 4.865 7.649.424.43 1.006.158 1.344-.327.267-.335.416-.748.424-1.176-.007-.247-4.817-9.096-5.302-9.83'],
  ['react-native', 'React Native', 'Com as pastas ios e android', '0 0 32 32', '#0fa8c9', null],
  ['flutter', 'Flutter', 'Em Dart, iOS e Android', '0 0 24 24', '#2196e3', 'M14.314 0L2.3 12 6 15.7 21.684.013h-7.357zm.014 11.072L7.857 17.53l6.47 6.47H21.7l-6.46-6.468 6.46-6.46h-7.37z'],
];
const ORBITS = '<circle cx="16" cy="16" r="2.4"/><g fill="none" stroke="currentColor" stroke-width="2"><ellipse cx="16" cy="16" rx="13" ry="5"/><ellipse cx="16" cy="16" rx="13" ry="5" transform="rotate(60 16 16)"/><ellipse cx="16" cy="16" rx="13" ry="5" transform="rotate(120 16 16)"/></g>';
const ARCHS = [
  ['simple', 'Simples', 'Uma tela em um arquivo, para testar uma ideia.', { swift: 'ContentView.swift', rn: 'App.tsx', flutter: 'main.dart' }],
  ['mvvm', 'MVVM', 'Telas, lógica e dados separados. Serve para a maioria dos apps.', { swift: 'Models  Services  ViewModels  Views', rn: 'models  services  viewModels  screens  components', flutter: 'models  services  view_models  views' }],
  ['layers', 'Camadas', 'Cada função do app com suas regras, dados e telas. Para apps grandes.', { swift: 'App  Features/Tasks/{Domain, Data, Presentation}', rn: 'core  features/tasks/{domain, data, presentation}', flutter: 'core  features/tasks/{domain, data, presentation}' }],
];
const NEEDED = ['wsl', 'isim', 'tools', 'react', 'flutter'];

export function createNewApp({ api, tr, el, done, leave, progress }) {
  const d = document.getElementById('novo-app'), form = d.querySelector('form'), go = form.querySelector('.primario'), error = form.querySelector('.erro'), need = d.querySelector('#requisitos');
  const name = d.querySelector('#novo-nome'), org = d.querySelector('#novo-org');
  let tech = 'swift', arch = 'mvvm', found = null, working = false, installing = false, asked = 0;
  const fail = (e) => { error.textContent = e ? tr(e.message) : ''; error.hidden = !e; };
  const missing = () => found?.items.filter((i) => !i.ok && NEEDED.includes(i.id)) ?? [];

  // o iTunes entra na primeira instalação, junto do resto
  const extra = () => (missing().some((i) => i.id === 'isim') ? found.items.filter((i) => i.optional && !i.ok) : []);

  const option = (group, value, checked, onPick) => { const l = el('label'), i = el('input'); i.type = 'radio'; i.name = group; i.value = value; i.checked = checked; i.onchange = onPick; l.append(i); return l; };
  function draw() {
    d.querySelector('#tecnologias').replaceChildren(el('legend', '', tr('Tecnologia')), ...TECHS.map(([id, title, text, box, color, path]) => {
      const l = option('tecnologia', id, id === tech, () => { tech = id; draw(); d.querySelector(`[value="${id}"]`).focus(); check(); }), svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', box); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('fill', 'currentColor'); svg.style.color = color; svg.innerHTML = path ? `<path d="${path}"/>` : ORBITS;
      l.append(svg, el('b', '', title), el('span', '', tr(text)));
      return l;
    }));
    d.querySelector('#arquiteturas').replaceChildren(el('legend', '', tr('Arquitetura')), ...ARCHS.map(([id, title, text, tree]) => {
      const l = option('arquitetura', id, id === arch, () => { arch = id; }), box = el('div');
      box.append(el('b', '', tr(title)), el('span', '', tr(text)), el('code', '', tree[tech] ?? tree.rn)); l.append(box);
      return l;
    }));
  }
  function render() {
    const lack = missing(), p = need.querySelector('p'), ul = need.querySelector('ul'), now = installing ? progress() : null;
    const warn = found?.items.filter((i) => !i.ok && !i.optional && !NEEDED.includes(i.id)).map((i) => tr(i.id === 'ram' ? 'Pouca memória: {0}. O recomendado é 8 GB.' : 'Pouco espaço livre: {0}. O recomendado é 20 GB.', i.detail)) ?? [];
    need.className = lack.length ? 'falta' : '';
    p.textContent = now ?? (!found ? tr('Verificando o que este computador já tem…') : lack.length ? tr('Falta instalar para usar esta tecnologia:') : warn.length ? tr('Atenção:') : tr('Tudo o que este app precisa está instalado.'));
    ul.replaceChildren(...(now ? [] : [...(lack.length ? [...lack, ...extra()] : []).map((i) => tr(i.title)), ...warn]).map((t) => el('li', '', t)));
    go.textContent = working ? tr('Criando o app…') : installing ? tr('Instalando…') : lack.length ? tr('Instalar o que falta') : tr('Escolher pasta e criar');
    go.disabled = working || installing || !found;
    form.querySelectorAll('fieldset').forEach((f) => { f.disabled = working || installing; });
  }
  async function check() {
    const mine = ++asked; found = null; fail(); render();
    try { const r = await api('needs', { tech }); if (mine === asked) found = r; } catch (e) { if (mine === asked) fail(e); }
    if (mine === asked) render();
  }
  form.onsubmit = async (e) => {
    e.preventDefault(); fail();
    try {
      if (missing().length) { await api('prepare', { react: tech === 'expo' || tech === 'react-native', flutter: tech === 'flutter', itunes: extra().length > 0 }); installing = true; return render(); }
      const { dir } = await api('pick', { title: tr('Onde salvar o app') });
      if (!dir || !leave()) return;
      working = true; render();
      await api('new', { name: name.value.trim(), org: org.value.trim(), dir, tech, arch });
      d.close(); await done();
    } catch (x) { fail(x); } finally { working = false; render(); }
  };
  d.querySelector('#novo-cancelar').onclick = () => d.close();
  d.oncancel = (e) => { if (working) e.preventDefault(); };
  return {
    show() { name.placeholder = tr('MeuApp'); draw(); d.showModal(); name.focus(); if (!installing) check(); else render(); },
    // A instalação continua mesmo com a janela fechada; ao terminar, confere de novo.
    setup(s) {
      if (s?.running) { installing = true; if (d.open) render(); return; }
      if (!installing) return;
      installing = false;
      if (s?.error) { render(); return fail(new Error(s.error)); }
      if (s?.restart) { render(); need.querySelector('p').textContent = progress() ?? ''; return; }
      if (d.open) check();
    },
  };
}
