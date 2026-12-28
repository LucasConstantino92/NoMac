// O caminho do envio final, passo a passo, dentro da aba Publicar (core/cloud.js).
const NAMES = { eas: 'EAS', codemagic: 'Codemagic' };
export function createCloud({ api, tr, say, el, attempt, openFile, reloadFiles, scheme, showPanel, redraw }) {
  let data = null, open = false;
  const load = async () => { data = await api('cloud'); redraw(); };
  const ACT = { arquivo: ['Criar arquivo', async () => { const r = await api('cloud/file', { scheme: scheme() }); await reloadFiles(); await load(); await openFile(r.path, 1, 1); }],
    montar: ['Montar e enviar', () => api('cloud/send', {})], git: ['Abrir o Git', async () => showPanel()] };
  return {
    reset() { data = null; open = false; },
    toggle: attempt(async () => { open = !open; if (open) await load(); else redraw(); }),
    get open() { return open; },
    draw() {
      if (!open || !data) return null;
      const box = el('div', 'nuvem'), list = el('ol');
      box.append(el('p', '', tr('Quem monta e envia é o {0}, um serviço de outra empresa que usa Macs na nuvem. O código do app vai para lá. O resto continua no seu PC.', NAMES[data.service])));
      for (const s of data.steps) {
        const li = el('li', s.done ? 'feito' : ''), mid = el('div'), side = el('div'), add = (t, fn, off) => { const b = el('button', '', t); b.onclick = attempt(fn); b.disabled = !!off; side.append(b); };
        mid.append(el('b', '', say(s.title)), el('p', '', say(s.why)));
        if (s.file) add(s.file, () => openFile(s.file, 1, 1));
        if (s.act) add(tr(ACT[s.act][0]), ACT[s.act][1], s.off);
        if (s.link) add(tr('Abrir o site'), () => api('publish/link', { id: s.link }));
        li.append(mid, side); list.append(li);
      }
      box.append(list); return box;
    },
  };
}
