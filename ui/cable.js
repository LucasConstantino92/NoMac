// Instalar no iPhone de verdade (core/cable): monta este projeto no Mac do GitHub, ou usa um arquivo, assina aqui e instala pelo cabo.
// À esquerda, a tela de início do iPhone com o ícone do app enchendo, como na App Store. À direita, o que falta ou o que está acontecendo.
const PART = { Packages: 'Baixando as bibliotecas', 'iOS project': 'Criando o projeto do iPhone', CocoaPods: 'Instalando os CocoaPods', Build: 'Compilando o app' };
const STAGE = { montar: 'Montar num Mac do GitHub', assinar: 'Assinar neste computador', instalar: 'Instalar no iPhone' };
const OF = { copiar: 'instalar', esperar: 'instalar' }, STEP = { copiar: 'Copiando para o iPhone…', instalar: 'Instalando no iPhone…', esperar: 'O iPhone saiu do cabo. Esperando ele voltar…' };
const SPAN = { montar: [0, 80], assinar: [80, 86], copiar: [86, 95], instalar: [95, 100] }, SHORT = { assinar: [0, 20], copiar: [20, 75], instalar: [75, 100] };
export function createCable({ api, tr, say: words, el, box, scheme, project, showGit, madeFile, light, accounts, progress }) {
  const $ = (s) => box.querySelector(s);
  let plan = null, wrong = null, making = false, busy = false, data = null, id = null, clock, tick, said = null, ended = null, turn = 0, at = null;
  const work = () => busy || making;
  const say = (text) => { said = text || null; };
  // só vale a resposta do último pedido: uma busca lenta não desfaz a escolha do app
  const ask = async (path, body) => { const mine = ++turn, d = await api(path, body); if (mine === turn) data = d; };
  const load = async () => { clearTimeout(clock); if (!box.open) return; if (!busy) { try { await ask('cable'); } catch (e) { say(e.message); } draw(); } if (box.open) clock = setTimeout(load, 2000); };
  const go = (fn) => async () => { say(null); try { await fn(); } catch (e) { say(e.message); } draw(); };
  const check = async () => { try { plan = await api('cable/plan', {}); wrong = null; } catch (e) { plan = null; wrong = e.message; } };
  const git = () => { box.close(); showGit(); };
  const ACT = {
    git: ['Abrir o Git', git], entrar: ['Entrar', () => accounts('github')],
    arquivo: ['Criar arquivo', async () => { const r = await api('cloud/file', { scheme: scheme(), service: 'device' }); await check(); await madeFile(r.path); }],
  };
  const button = (text, fn, cls = '') => { const b = el('button', cls, tr(text)); b.type = 'button'; b.onclick = go(fn); return b; };
  const item = (state, title, why, ...more) => { const li = el('li', state), mid = el('div'); mid.append(el('b', '', title), el('span', '', why)); li.append(el('i'), mid, ...more); return li; };
  function needs(phones, one, app) {
    const list = [], apple = data?.apple;
    if (!phones.length) list.push(item(data ? 'falta' : 'lendo', tr('iPhone'), !data ? tr('Procurando o iPhone…') : tr(data.why ?? 'Ligue o iPhone no cabo e desbloqueie a tela.'), ...(data?.missing ? [button('Instalar o programa da Apple', () => api('cable/support', {}))] : [])));
    for (const p of phones) {
      const li = item(p.state === 'ok' ? 'ok' : 'falta', p.name ?? 'iPhone', p.state === 'ok' ? `${p.model}, iOS ${p.ios}` : tr(p.why));
      if (phones.length > 1) { const b = button(p === one ? 'Escolhido' : 'Usar este', () => { id = p.id; }); b.disabled = p === one; li.append(b); }
      list.push(li);
    }
    list.push(item(app?.block || (!app && wrong) ? 'falta' : 'ok', app ? [app.name, app.version].filter(Boolean).join(' ') : project() ?? tr('Este projeto'), app ? [app.file, app.team].filter(Boolean).join(', ') : tr('Montado num Mac do GitHub'), button(app ? 'Usar este projeto' : 'Usar um arquivo', async () => { clearTimeout(clock); turn++; await ask(data?.app ? 'cable/clear' : 'cable/pick', {}); clock = setTimeout(load, 2000); })));
    if (!app || (!apple?.ready && app.block)) list.push(item(!data ? 'lendo' : apple?.ready ? 'ok' : 'falta', tr('Conta da Apple'), !data ? tr('Conferindo…') : apple?.why ? tr(apple.why) : apple?.ready ? tr('Ligada. A chave fica neste computador.') : tr('Ligue uma vez para o NoMac assinar os seus apps.'), ...(data && !apple?.ready ? [button('Ligar', () => accounts('apple'))] : [])));
    if (!app && !wrong) {
      if (!plan) list.push(item('lendo', 'GitHub', tr('Conferindo…')));
      else if (plan.ready) list.push(item(plan.dirty ? 'aviso' : 'ok', plan.repo, plan.dirty ? tr('Há mudanças que ainda não estão no GitHub. O Mac monta o que está lá.') : tr('Pronto para montar.'), ...(plan.dirty ? [button('Abrir o Git', git)] : [])));
      else for (const s of plan.steps.filter((x) => !x.done)) list.push(item('falta', words(s.title), words(s.why), ...(ACT[s.act] ? [button(...ACT[s.act])] : [])));
    }
    return list;
  }
  const clockText = (from) => { const s = Math.max(0, Math.round((Date.now() - from) / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  function stages() {
    const now = at.stage, list = Object.keys(STAGE).filter((k) => at.full || k !== 'montar');
    return list.map((k, i) => { const here = list.indexOf(now); return item(i < here ? 'ok' : i === here ? 'agora' : 'depois', tr(STAGE[k]), i === here ? at.text : ''); });
  }
  function draw() {
    const on = work(), phones = data?.phones ?? [], app = data?.app, one = phones.find((p) => p.id === id) ?? phones.find((p) => p.state === 'ok') ?? phones[0]; id = one?.id ?? null;
    const name = ended?.name ?? at?.name ?? app?.name ?? project() ?? 'App', why = app ? app.block ?? one?.block : wrong, bad = said ?? (on || ended ? null : why);
    box.dataset.fase = on ? 'indo' : ended ? 'fim' : 'antes'; box.classList.toggle('no-cabo', one?.state === 'ok' || on);
    $('.ico b').textContent = [...name.trim()][0]?.toUpperCase() ?? 'A'; $('.ico-nome').textContent = name; $('.ico').style.setProperty('--feito', on ? at.total : ended ? 100 : 0);
    $('h2').textContent = on ? tr('Instalando {0}', name) : ended ? ended.title : tr('Instalar no iPhone');
    $('.resumo').textContent = on ? tr('Pode fechar esta janela. O NoMac continua.') : ended ? ended.text : ''; $('.resumo').hidden = !$('.resumo').textContent;
    const focus = $('.itens').contains(document.activeElement);
    if (!focus || on || ended) $('.itens').replaceChildren(...(on ? stages() : ended ? [] : needs(phones, one, app)));
    else { const i = [...$('.itens').querySelectorAll('button')].indexOf(document.activeElement); $('.itens').replaceChildren(...needs(phones, one, app)); $('.itens').querySelectorAll('button')[i]?.focus(); }
    $('.erro').textContent = bad ? tr(bad) : ''; $('.erro').hidden = !bad;
    $('.tempo').hidden = !on; if (on) $('.tempo').textContent = clockText(at.from);
    $('.instalar').hidden = on || !!ended; $('.instalar').disabled = !!why || one?.state !== 'ok' || (!app && !(plan?.ready && data?.apple?.ready));
    $('.cancelar').hidden = !making || busy; $('.sem').hidden = on || !!ended; $('.fechar').classList.toggle('primario', !!ended);
    progress(on ? at.total : null);
  }
  const place = (e) => {
    const key = e.step, [a, b] = (at.full ? SPAN : SHORT)[key] ?? [at.total, at.total], total = Math.round(a + ((b - a) * (e.part ?? 0)) / 100);
    Object.assign(at, { stage: OF[key] ?? key, total: Math.max(at.total, total), text: e.name ? `${tr(PART[e.name] ?? e.name)}…` : tr(STEP[key]) });
  };
  $('.instalar').onclick = go(async () => {
    const file = !!data?.app; ended = null; at = { full: !file, name: data?.app?.name, from: Date.now(), total: 0, stage: file ? 'assinar' : 'montar', text: file ? `${tr('Abrindo o app')}…` : `${tr('Pedindo o Mac')}…` };
    if (file) busy = true; else making = true; turn++; clearInterval(tick); tick = setInterval(() => { $('.tempo').textContent = clockText(at.from); }, 1000); draw();
    try {
      const r = await api(file ? 'cable/install' : 'cable/build', { id });
      if (r.installed === false) say('O app está montado. Ligue o iPhone no cabo e clique em Instalar.');
      else ended = { name: r.name, title: tr('{0} está no seu iPhone', r.name), text: r.mode ? tr('Para abrir, ligue o Modo de Desenvolvedor no iPhone, em Ajustes, Privacidade e Segurança. O iPhone reinicia.') : tr('Abra pela tela de início, como qualquer app.') };
    } finally { busy = making = false; at = null; clearInterval(tick); await ask('cable').catch(() => {}); }
  });
  $('.cancelar').onclick = async () => { $('.cancelar').disabled = true; await api('cable/cancel', {}).catch(() => {}); $('.cancelar').disabled = false; };
  $('.sem').onclick = () => { box.close(); light(); };
  const again = () => { if (box.open && !work() && !ended) check().then(draw); };
  addEventListener('focus', () => { if (!plan?.ready) again(); });
  $('.fechar').onclick = () => box.close(); box.onclose = () => clearTimeout(clock);
  return {
    again,
    open() { if (!work()) { say(null); ended = null; data = null; plan = null; check().then(draw); } box.showModal(); draw(); load(); },
    step(e) { if (!work()) return; if (e.step !== 'montar') busy = true; place(e); draw(); },
  };
}
