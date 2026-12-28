// Um gh de mentira: guarda o que foi pedido e responde como o programa do GitHub.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { FILE } from '../../core/cable/build.js';
export function fakeGh({ login = true, pub = false, file = true, secrets = [], ends = 'success', ipa = Buffer.from('x'), url = false, drop = 0 } = {}) {
  const calls = []; let tag = null, looks = 0;
  const answer = (a, input) => {
    const cmd = a.slice(0, 2).join(' ');
    if (cmd === 'auth status') return login ? ['ok'] : [null]; if (cmd === 'repo view') return [JSON.stringify({ isPrivate: !pub })]; if (a[0] === 'api') return file ? [FILE] : [null];
    if (cmd === 'secret list') return [JSON.stringify(secrets.map((name) => ({ name })))]; if (cmd === 'secret set') return [`set ${input.length}`];
    if (cmd === 'workflow run') { tag = a.at(-1).slice(4); return [url ? 'https://github.com/ana/loja/actions/runs/77' : '']; }
    if (cmd === 'run list') return [JSON.stringify(looks++ ? [{ databaseId: 77, displayTitle: `iPhone, my device ${tag}` }, { databaseId: 5, displayTitle: 'outro' }] : [])];
    if (a.includes('--log-failed')) return ['ios\tBuild\t2026-01-01T00:00:00Z error: no such module'];
    if (cmd === 'run view') { if (drop-- > 0) return [null]; const n = looks++, end = n > 4, at = ['Signing', 'Build'][n - 2] ?? 'Signing'; return [JSON.stringify({ status: end ? 'completed' : n < 2 ? 'queued' : 'in_progress', conclusion: end ? ends : '', jobs: n < 2 ? [] : [{ steps: [{ name: 'Set up job', status: 'completed', conclusion: 'success' }, { name: at, status: end ? 'completed' : 'in_progress', conclusion: end ? ends : '' }] }] })]; }
    if (cmd === 'run download') { const d = a.at(-1); mkdirSync(d, { recursive: true }); writeFileSync(path.join(d, 'Loja.ipa'), ipa); return ['']; }
    return [''];
  };
  const run = (exe, a, { onLine, input }) => { calls.push({ a, input }); const [out] = answer(a, input); return { done: new Promise((ok) => { setTimeout(() => { if (out) onLine(out); ok({ code: out === null ? 1 : 0 }); }, 1); }), kill() {} }; };
  return { run, calls, where: async () => 'gh' };
}
