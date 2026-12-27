// Depura o Dart de um app Flutter pelo serviço que o próprio app oferece em modo de desenvolvimento.
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const kids = { List: 1, Map: 1, Set: 1, PlainInstance: 1, Record: 1 };
const tidy = (t = '') => ({ _Smi: 'int', _Mint: 'int', _Double: 'double', _OneByteString: 'String', _TwoByteString: 'String', _GrowableList: 'List', _List: 'List', _Map: 'Map', _ConstMap: 'Map', _Set: 'Set' }[t] ?? t);
const show = (v) => {
  if (!v) return '';
  if (v.type === 'Sentinel' || v.type === '@Sentinel') return v.kind === 'NotInitialized' ? '(sem valor ainda)' : '(indisponível)';
  if (v.kind === 'String') return JSON.stringify(v.valueAsString ?? '') + (v.valueAsStringIsTruncated ? '…' : '');
  if (v.valueAsString !== undefined && v.valueAsString !== null) return v.valueAsString;
  if (v.kind === 'Closure') return 'função';
  if (v.kind !== 'PlainInstance' && v.length !== undefined) return `${v.kind} (${v.length})`;
  return tidy(v.class?.name) || v.kind || '';
};
const item = (name, v) => ({ name, value: show(v), type: tidy(v?.class?.name), ref: v?.id && (kids[v.kind] || v.kind?.endsWith('List')) ? v.id : null });

// url: endereço do serviço; name: nome do pacote (pubspec.yaml); on: { parado, rodando, fim, pontos }
// quiet: só para medir, sem nunca parar o app.
export async function attachDart({ url, name, on, quiet = false, Socket = WebSocket }) {
  // O Windows leva um instante para enxergar a porta que o app acabou de abrir no Linux.
  let ws;
  for (let i = 0; ; i += 1) {
    ws = new Socket(`${url.replace(/^http/, 'ws').replace(/\/?$/, '/')}ws`);
    if (await new Promise((r) => { ws.onopen = () => r(true); ws.onerror = () => r(false); })) break;
    if (i > 24 || on.parou?.()) throw new Error('Não foi possível falar com o app Flutter.');
    await wait(400);
  }
  const wanting = new Map(), tables = new Map();
  let id = 0, ended = false, isolate = null, frames = [], points = [], set = [], stepping = 0, turn = Promise.resolve();
  const send = (method, params = {}, ms = 10000) => new Promise((resolve, reject) => {
    if (ended) return reject(new Error('O depurador foi desligado.'));
    id += 1; const mine = String(id), t = setTimeout(() => { wanting.delete(mine); reject(new Error('O app não respondeu ao depurador.')); }, ms);
    wanting.set(mine, (m) => { clearTimeout(t); if (m.error) reject(new Error(m.error.data?.details ?? m.error.message)); else resolve(m.result); });
    return ws.send(JSON.stringify({ jsonrpc: '2.0', id: mine, method, params }));
  });
  const ask = (method, params) => send(method, { isolateId: isolate, ...params });
  const over = () => { if (ended) return; ended = true; wanting.forEach((f) => f({ error: { message: 'O depurador foi desligado.' } })); on.fim(); };
  ws.onclose = over; ws.onerror = over;
  const uriOf = (file) => (file.startsWith('lib/') ? `package:${name}/${file.slice(4)}` : null), fileOf = (uri = '') => (uri.startsWith(`package:${name}/`) ? `lib/${uri.slice(name.length + 9)}` : null);
  // Versões antigas do Dart só dizem a posição no texto; a tabela do arquivo dá a linha.
  const lineOf = async (loc) => {
    if (loc?.line) return loc.line;
    if (!loc?.script) return null;
    let t = tables.get(loc.script.id);
    if (!t) { const s = await ask('getObject', { objectId: loc.script.id }).catch(() => null); t = new Map(); for (const [l, ...r] of s?.tokenPosTable ?? []) for (let i = 0; i < r.length; i += 2) t.set(r[i], l); tables.set(loc.script.id, t); }
    return t.get(loc.tokenPos) ?? null;
  };
  const apply = () => { turn = turn.then(place, place); return turn; };
  const place = async () => {
    const old = set; set = []; await Promise.all(old.map((b) => ask('removeBreakpoint', { breakpointId: b.id }).catch(() => {})));
    const done = [];
    for (const p of points) {
      const uri = uriOf(p.file), r = uri && isolate ? await ask('addBreakpointWithScriptUri', { scriptUri: uri, line: p.line }).catch(() => null) : null;
      if (r) set.push({ id: r.id, number: r.breakpointNumber, when: p.when });
      done.push({ ...p, ok: !!r, at: (r && await lineOf(r.location)) || p.line });
    }
    on.pontos(done);
  };
  const paused = async (e) => {
    if (/PauseStart|PauseExit|PausePostRequest/.test(e.kind)) return void ask('resume').catch(() => {});
    const stack = await ask('getStack', { limit: 40 });
    frames = await Promise.all((stack.frames ?? []).filter((f) => f.kind !== 'AsyncSuspensionMarker').map(async (f, i) => ({ id: i, index: f.index, name: (f.code?.name ?? '').replace(/^\[\w+\] /, ''), file: fileOf(f.location?.script?.uri), line: await lineOf(f.location), raw: f })));
    const hit = (e.pauseBreakpoints ?? []).map((b) => set.find((s) => s.id === b.id)).filter(Boolean), fault = e.kind === 'PauseException';
    if (hit.length && hit.every((b) => b.when)) {
      const r = await Promise.all(hit.map((b) => ask('evaluateInFrame', { frameIndex: 0, expression: b.when }).catch(() => null)));
      if (!r.some((x) => x?.valueAsString === 'true')) return void ask('resume').catch(() => {});
    }
    if (stepping > 0 && !frames[0]?.file && !hit.length && !fault) { stepping -= 1; return void ask('resume', frames.some((f) => f.file) && stepping > 0 ? { step: 'Out' } : {}).catch(() => {}); }
    const stepped = stepping > 0; stepping = 0;
    let text = null; if (fault) text = (await ask('invoke', { targetId: e.exception.id, selector: 'toString', argumentIds: [] }).catch(() => null))?.valueAsString ?? show(e.exception);
    return on.parado({ reason: fault ? 'erro' : stepped && !hit.length ? 'passo' : 'ponto', text, frames: frames.map(({ raw, index, ...f }) => f) });
  };
  const enter = async (ref) => {
    if (!ref || /^(vm-service|kernel-service)$/.test(ref.name ?? '')) return;
    isolate = ref.id; tables.clear(); set = [];
    await ask('setIsolatePauseMode', { exceptionPauseMode: quiet ? 'None' : 'Unhandled' }).catch(() => {}); await apply();
    const now = await ask('getIsolate').catch(() => null); if (now?.pauseEvent && now.pauseEvent.kind !== 'Resume' && now.pauseEvent.kind !== 'None') await paused(now.pauseEvent);
  };
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id !== undefined && wanting.has(String(m.id))) { const f = wanting.get(String(m.id)); wanting.delete(String(m.id)); return f(m); }
    const e = m.params?.event; if (!e) return undefined;
    if (e.kind === 'IsolateRunnable') enter(e.isolate).catch(() => {});
    else if (e.isolate?.id !== isolate) return undefined;
    else if (/^Pause/.test(e.kind)) paused(e).catch(() => {});
    else if (e.kind === 'Resume' && !stepping) { frames = []; on.rodando(); }
    return undefined;
  };
  await send('streamListen', { streamId: 'Debug' }); await send('streamListen', { streamId: 'Isolate' });
  for (let i = 0; i < 20 && !isolate; i += 1) { const vm = await send('getVM'), ref = vm.isolates?.find((x) => x.name === 'main') ?? vm.isolates?.[0]; if (ref) await enter(ref); else await wait(250); }
  if (!isolate) throw new Error('O app Flutter não respondeu ao depurador.');

  // O medidor do Dart não funciona no simulador: as pilhas vêm de fora (engine/measure.py) com endereços, e o app diz de quem é cada um.
  const names = async (seen) => {
    const pcs = seen.quadros.filter((q) => q.pc); if (!pcs.length) return seen;
    await send('setFlag', { name: 'profiler', value: 'true' }).catch(() => {});      // só assim ele lista as funções
    const { functions } = await send('getCpuSamples', { isolateId: isolate, timeOriginMicros: 0, timeExtentMicros: 1 }, 60000), mine = functions.map(({ function: f, resolvedUrl }) => ({ f, arquivo: fileOf(f?.location?.script?.uri) ?? fileOf(resolvedUrl) })).filter((x) => x.arquivo && x.f.id).slice(0, 3000), codes = [];
    const one = async ({ f, arquivo }) => {
      const full = await ask('getObject', { objectId: f.id }).catch(() => null);
      for (const ref of new Set([full?.code?.id, full?._unoptimizedCode?.id].filter(Boolean))) {
        const c = await ask('getObject', { objectId: ref }).catch(() => null), a = parseInt(c?._startAddress, 16), b = parseInt(c?._endAddress, 16);
        if (a && b) codes.push({ a, b, nome: `${/Class$/.test(f.owner?.type ?? '') && f.owner.name ? `${f.owner.name}.` : ''}${f.name || '(anônima)'}`, arquivo, linha: await lineOf(f.location) });
      }
    };
    for (let i = 0; i < mine.length; i += 40) await Promise.all(mine.slice(i, i + 40).map(one));
    for (const q of pcs) { const at = parseInt(q.pc, 16), c = codes.find((x) => at >= x.a && at < x.b); q.de = 'Dart'; if (c) Object.assign(q, { nome: c.nome, arquivo: c.arquivo, linha: c.linha }); }
    return seen;
  };
  const inside = async (objectId) => {
    const o = await ask('getObject', { objectId, count: 300 }).catch(() => null); if (!o) return [];
    if (o.kind === 'Map') return (o.associations ?? []).map((a) => item(`[${show(a.key)}]`, a.value));
    if (o.elements) return o.elements.map((v, i) => item(`[${i}]`, v));
    if (o.bytes) return [...Buffer.from(o.bytes, 'base64').subarray(0, 300)].map((v, i) => ({ name: `[${i}]`, value: String(v), type: 'int', ref: null }));
    return (o.fields ?? []).map((f, i) => item(String(f.decl?.name ?? f.name ?? i), f.value));
  };
  return {
    kind: 'dart', names,
    points: (list) => { points = list; return apply(); },
    go: async (what) => {
      if (what === 'pausar') { stepping = 0; return void await ask('pause'); }
      const step = { passar: 'Over', entrar: 'Into', sair: 'Out' }[what]; stepping = step ? 25 : 0; frames = [];
      return void await ask('resume', step ? { step } : {});
    },
    vars: async (i) => (frames[i]?.raw.vars ?? []).filter((v) => v.name !== ':async_op').map((v) => item(v.name, v.value)),
    expand: inside,
    evaluate: async (i, expression) => {
      const f = frames[i]; if (!f) return { error: 'Pare o app em um ponto para calcular.' };
      const r = await ask('evaluateInFrame', { frameIndex: f.index, expression }).catch((e) => ({ type: '@Error', message: e.message }));
      if (/Error$/.test(r.type)) return { error: r.message.split('\n').filter(Boolean).at(-1) };
      const o = item('', r); return { value: o.value, type: o.type, ref: o.ref };
    },
    end: async () => { if (ended) return; await Promise.all(set.map((b) => ask('removeBreakpoint', { breakpointId: b.id }).catch(() => {}))); await ask('setIsolatePauseMode', { exceptionPauseMode: 'None' }).catch(() => {}); await ask('resume').catch(() => {}); ws.close(); over(); },
  };
}
