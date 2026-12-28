// Avisa quando saiu uma versão nova. Pergunta ao GitHub no máximo uma vez a cada 12 horas e só manda o nome do programa.
const LAST = 'https://api.github.com/repos/lucaslessapacheco/NoMac/releases/latest', EVERY = 12 * 3600e3;
export const PAGE = 'https://github.com/lucaslessapacheco/NoMac/releases/latest';
const parts = (v) => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(v ?? '')?.slice(1).map(Number);
export function newer(a, b) {
  const x = parts(a), y = parts(b); if (!x || !y) return false;
  const i = x.findIndex((n, k) => n !== y[k]); return i >= 0 && x[i] > y[i];
}
export async function news({ version, store, get = fetch, now = Date.now() }) {
  let seen = store.get?.('novidade') ?? {};
  if (!(now - seen.at < EVERY) || seen.at > now) {
    try {
      const r = await get(LAST, { headers: { 'user-agent': 'NoMac', accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(8000) });
      if (r.ok) { const tag = String((await r.json()).tag_name ?? ''); if (parts(tag)) { seen = { ...seen, at: now, version: tag.replace(/^v/, '') }; store.put?.('novidade', seen); } }
    } catch { /* sem internet: tenta na próxima vez que abrir */ }
  }
  return { version: newer(seen.version, version) && seen.hidden !== seen.version ? seen.version : null };
}
