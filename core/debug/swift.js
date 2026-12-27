// Conversa com engine/debug/debugger.py, que controla o lldb do Swift no Linux. Uma linha JSON por mensagem.
// start(opts) liga o programa; waiting: o app ainda vai abrir e espera por nós.
export async function attachSwift({ start, points: first, waiting, on, limit = 60000 }) {
  const wanting = new Map(); let id = 0, over = false, ready, failed, last = '';
  const up = new Promise((r, j) => { ready = r; failed = j; });
  const end = (why) => { if (over) return; over = true; wanting.forEach((f) => f({ erro: why ?? 'O depurador foi desligado.' })); failed(new Error(why ?? (last || 'O depurador de Swift não abriu.'))); on.fim(why); };
  const p = start({ onLine: (l) => {
    if (!l.startsWith('NOMAC-DEP ')) { if (l.trim() && !/^(\(lldb\)|Process |\*|->|Target|\s)/.test(l)) last = l.trim(); return; }
    let m; try { m = JSON.parse(l.slice(10)); } catch { return; }
    if (m.id !== undefined) { const f = wanting.get(m.id); wanting.delete(m.id); f?.(m); }
    else if (m.e === 'pronto') ready();
    else if (m.e === 'parado') on.parado({ reason: m.reason, text: m.text, frames: m.frames });
    else if (m.e === 'rodando') on.rodando();
    else if (m.e === 'pontos') on.pontos(m.pontos);
    else if (m.e === 'erro') end(m.texto);
  } });
  p.done.then(() => end()); up.catch(() => {});
  const send = (m, a, ms = 15000) => new Promise((resolve, reject) => {
    if (over) return reject(new Error('O depurador foi desligado.'));
    id += 1; const mine = id, t = setTimeout(() => { wanting.delete(mine); reject(new Error('O depurador não respondeu.')); }, ms);
    wanting.set(mine, (r) => { clearTimeout(t); if (r.erro) reject(new Error(r.erro)); else resolve(r.r); });
    return p.write(`${JSON.stringify({ id: mine, m, a })}\n`);
  });
  const late = setTimeout(() => { p.kill(); end('O depurador de Swift demorou para abrir.'); }, limit);
  try { await up; } finally { clearTimeout(late); }
  await send('pontos', first);
  const link = () => send('ligar', null, 40000);
  if (!waiting) await link();
  return {
    kind: 'swift', link,
    points: (list) => send('pontos', list),
    go: (what) => send('ir', what),
    vars: (i) => send('vars', i), expand: (ref) => send('abrir', ref), evaluate: (i, text) => send('calcular', [i, text]),
    end: async () => { if (over) return; p.write(`${JSON.stringify({ m: 'fim' })}\n`); await Promise.race([p.done, new Promise((r) => { setTimeout(r, 4000); })]); p.kill(); end(); },
  };
}
