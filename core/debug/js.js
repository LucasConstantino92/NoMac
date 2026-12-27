import { readMap } from './map.js';

// Depura o JavaScript de Expo e React Native pelo mesmo canal do React Native DevTools (o Metro repassa ao app).
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const PROBE = 60;
// Nomes que o empacotador põe em volta de cada arquivo; não são da pessoa.
const INNER = /^(global|require|module|exports|_\$\$_\w+|_dependencyMap|_interop\w*|_s\d*|_c\d*|_\w*[jJ]sx\w*)$/;
const describe = (v = {}) => (v.type === 'string' ? JSON.stringify(v.value) : v.type === 'undefined' ? 'undefined' : v.type === 'function' ? `ƒ ${v.description?.match(/^(?:async )?(?:function\*? ?)?([\w$]*)/)?.[1] || ''}`.trim()
  : v.objectId ? v.description ?? v.className ?? 'Object' : String(v.unserializableValue ?? v.value));
const preview = (v = {}) => {
  const p = v.preview; if (!p || !p.properties?.length) return describe(v);
  const items = p.properties.slice(0, 6).map((x) => (p.subtype === 'array' ? '' : `${x.name}: `) + (x.type === 'string' ? JSON.stringify(x.value) : x.value)).join(', '), more = p.overflow || p.properties.length > 6 ? ', …' : '';
  return p.subtype === 'array' ? `[${items}${more}]` : `{${items}${more}}`;
};

export async function targets(base, get = fetch) {
  const list = await get(`${base}/json/list`, { signal: AbortSignal.timeout(3000) }).then((r) => r.json()).catch(() => []);
  return list.filter((t) => t.webSocketDebuggerUrl);
}

// base: endereço do Metro; on: { parado, rodando, fim, pontos }
// quiet: só para medir, sem nunca parar o app.
export async function attachJs({ base, on, quiet = false, get = fetch, Socket = WebSocket, tries = 300 }) {
  let target;
  for (let i = 0; !target; i += 1) {
    target = (await targets(base, get)).at(-1);
    if (!target) { if (i >= tries || on.parou?.()) throw new Error('O app não respondeu ao depurador. Confira se ele está aberto no iPhone.'); await wait(500); }
  }
  const u = new URL(target.webSocketDebuggerUrl), b = new URL(base); u.host = b.host;
  // O Metro só aceita quem se apresenta com o endereço dele (assim um site qualquer não consegue depurar o app).
  const ws = new Socket(u.href, { headers: { origin: `http://localhost:${b.port}` } }), wanting = new Map(), scripts = new Map(), loading = new Set();
  let id = 0, points = [], set = [], frames = [], ended = false, stepping = 0, turn = Promise.resolve();
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = () => j(new Error('Não foi possível falar com o app pelo Metro.')); });
  const send = (method, params = {}, ms = 10000) => new Promise((resolve, reject) => {
    if (ended) return reject(new Error('O depurador foi desligado.'));
    id += 1; const mine = id, t = setTimeout(() => { wanting.delete(mine); reject(new Error('O app não respondeu ao depurador.')); }, ms);
    wanting.set(mine, (m) => { clearTimeout(t); if (m.error) reject(new Error(m.error.message)); else resolve(m.result); });
    return ws.send(JSON.stringify({ id: mine, method, params }));
  });
  const over = () => { if (ended) return; ended = true; wanting.forEach((f) => f({ error: { message: 'O depurador foi desligado.' } })); on.fim(); };
  ws.onclose = over; ws.onerror = over;

  // As fontes do mapa são caminhos da cópia no Linux; o que importa é a parte depois da pasta do projeto.
  const learn = async (s) => {
    if (!s.sourceMapURL || scripts.get(s.scriptId)?.map) return;
    let json;
    if (s.sourceMapURL.startsWith('data:')) json = JSON.parse(Buffer.from(s.sourceMapURL.split(',')[1], 'base64').toString());
    else {
      const m = new URL(s.sourceMapURL.replace(/^\/\//, 'http://'), base); m.host = b.host; m.protocol = b.protocol;
      const r = await get(m.href, { signal: AbortSignal.timeout(60000) }); if (!r.ok) return;
      json = await r.json();
    }
    const all = json.sections ? json.sections.flatMap((x) => x.map.sources ?? []) : json.sources ?? [];
    const home = all.map((x) => x.match(/^(\/(?!\[).*?)\/node_modules\//)?.[1]).find(Boolean);
    const mine = (x) => {
      let f = x; try { f = decodeURIComponent(x); } catch { /* nome literal */ }
      if (f.includes('/node_modules/') || f.includes('\0')) return null;
      if (f.startsWith('/[metro-project]/')) return f.slice(17);
      return home && f.startsWith(`${home}/`) ? f.slice(home.length + 1) : null;
    };
    scripts.set(s.scriptId, { ...s, map: readMap(json, mine) });
    await apply();
  };
  // Cada arquivo salvo chega como um código novo: vale o mais recente que contém o arquivo.
  const apply = () => { turn = turn.then(place, place); return turn; };
  const place = async () => {
    const old = set; set = [];
    await Promise.all(old.map((breakpointId) => send('Debugger.removeBreakpoint', { breakpointId }).catch(() => {})));
    const done = [];
    for (const p of points) {
      let ok = false, at = p.line;
      const s = [...scripts.values()].reverse().find((x) => x.map?.files.includes(p.file)), g = s?.map.generated(p.file, p.line - 1);
      if (g) {
        const r = await send('Debugger.setBreakpoint', { location: { scriptId: s.scriptId, lineNumber: g.line, columnNumber: g.column }, ...(p.when ? { condition: p.when } : {}) }).catch(() => null);
        if (r) { set.push(r.breakpointId); ok = true; at = g.at + 1; }
      }
      done.push({ ...p, ok, at });
    }
    on.pontos(done);
  };
  const frameOf = (f, i) => {
    const o = scripts.get(f.location.scriptId)?.map?.original(f.location.lineNumber, f.location.columnNumber ?? 0);
    return { id: i, name: f.functionName || '(anônima)', file: o?.file ?? null, line: o ? o.line + 1 : null, raw: f };
  };
  let probe = null;
  const paused = async (p) => {
    if (probe && !p.hitBreakpoints?.length && !/exception|promiseRejection/.test(p.reason)) { if (probe.on) { probe.seen.push([Date.now(), p.callFrames]); probe.timer = setTimeout(probe.next, PROBE); } else probe = null; return void send('Debugger.resume').catch(() => {}); }
    await Promise.all(loading);
    frames = p.callFrames.map(frameOf);
    const fault = p.reason === 'exception' || p.reason === 'promiseRejection';
    // O passo caiu dentro de uma biblioteca: sai dela sozinho até voltar ao código da pessoa.
    if (stepping > 0 && !frames[0].file && !p.hitBreakpoints?.length) {
      stepping -= 1;
      return void send(frames.some((f) => f.file) && stepping > 0 ? 'Debugger.stepOut' : 'Debugger.resume').catch(() => {});
    }
    const stepped = stepping > 0; stepping = 0;
    return on.parado({ reason: fault ? 'erro' : stepped && !p.hitBreakpoints?.length ? 'passo' : 'ponto', text: fault ? p.data?.description ?? describe(p.data) : null, frames: frames.map(({ raw, ...f }) => f) });
  };
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) { const f = wanting.get(m.id); wanting.delete(m.id); return f?.(m); }
    if (m.method === 'Debugger.scriptParsed') { scripts.set(m.params.scriptId, m.params); const w = learn(m.params).catch(() => {}).finally(() => loading.delete(w)); loading.add(w); }
    else if (m.method === 'Debugger.paused') paused(m.params).catch(() => {});
    else if (m.method === 'Debugger.resumed') { if (!stepping) { frames = []; on.rodando(); } }
    else if (m.method === 'Runtime.executionContextsCleared') { scripts.clear(); set = []; }
    return undefined;
  };
  await send('Runtime.enable'); await send('Debugger.enable');
  await send('Debugger.setPauseOnExceptions', { state: quiet ? 'none' : 'uncaught' }).catch(() => {});
  await wait(50); await Promise.all(loading);

  // Mede as funções: o medidor do Hermes trava no simulador, então paramos o JavaScript por um instante a cada passo e anotamos onde ele está.
  // Com o app à toa a parada só acontece quando ele voltar a trabalhar, e não pesa nada.
  const profile = {
    start: async () => { probe = { seen: [], on: true }; probe.next = () => { if (probe?.on) send('Debugger.pause').catch(() => {}); }; probe.next(); },
    stop: async () => {
      const { seen } = probe; probe.on = false; clearTimeout(probe.timer); const places = new Map(), quadros = [];
      const placeOf = (f) => { const l = f.location, k = `${l.scriptId}|${l.lineNumber}|${l.columnNumber}`; if (!places.has(k)) { const o = frameOf(f), start = f.functionLocation && scripts.get(f.functionLocation.scriptId)?.map?.original(f.functionLocation.lineNumber, f.functionLocation.columnNumber ?? 0); places.set(k, quadros.length); quadros.push({ nome: o.name, de: 'JavaScript', arquivo: o.file, linha: start && start.file === o.file ? start.line + 1 : o.line, onde: o.line }); } return places.get(k); };
      return { passo: PROBE, quadros, amostras: seen.map(([t, l]) => [t, l.map(placeOf)]) };
    },
  };
  const props = async (objectId) => {
    const r = await send('Runtime.getProperties', { objectId, ownProperties: true, generatePreview: true });
    return r.result.filter((x) => x.value && x.name !== '__proto__').slice(0, 300).map((x) => ({ name: x.name, value: preview(x.value), type: x.value.subtype ?? x.value.type, ref: x.value.objectId && x.value.type !== 'function' ? x.value.objectId : null }));
  };
  return {
    kind: 'js', profile,
    points: (list) => { points = list; return apply(); },
    go: async (what) => {
      stepping = what === 'seguir' ? 0 : 25;
      const now = frames; frames = [];
      const cmd = { seguir: 'resume', pausar: 'pause', passar: 'stepOver', entrar: 'stepInto', sair: 'stepOut' }[what];
      if (what === 'pausar') stepping = 0;
      try { await send(`Debugger.${cmd}`); } catch (e) { frames = now; throw e; }
    },
    vars: async (i) => {
      const f = frames[i]?.raw; if (!f) return [];
      const out = [], seen = new Set();
      if (f.this?.objectId && f.this.className !== 'Window' && f.this.type !== 'undefined') out.push({ name: 'this', value: preview(f.this), type: 'object', ref: f.this.objectId });
      for (const [k, s] of f.scopeChain.filter((x) => x.type !== 'global' && x.object?.objectId).slice(0, 4).entries()) for (const v of await props(s.object.objectId).catch(() => [])) if (!seen.has(v.name) && !INNER.test(v.name) && !(k && /^_[a-z]/i.test(v.name))) { seen.add(v.name); out.push(v); }
      return out;
    },
    expand: (ref) => props(ref).catch(() => []),
    evaluate: async (i, expression) => {
      const f = frames[i]?.raw, o = { expression, generatePreview: true, silent: true };
      const r = f ? await send('Debugger.evaluateOnCallFrame', { ...o, callFrameId: f.callFrameId }) : await send('Runtime.evaluate', o);
      if (r.exceptionDetails) return { error: r.exceptionDetails.exception?.description?.split('\n')[0] ?? r.exceptionDetails.text };
      return { value: preview(r.result), type: r.result.type, ref: r.result.objectId ?? null };
    },
    end: async () => { if (ended) return; await Promise.all(set.map((breakpointId) => send('Debugger.removeBreakpoint', { breakpointId }).catch(() => {}))); await send('Debugger.resume').catch(() => {}); ws.close(); over(); },
  };
}
