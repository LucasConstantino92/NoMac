import os from 'node:os';

const NEW = 'https://github.com/lucaslessapacheco/NoMac/issues/new';
const LINES = 60, MAX_URL = 7000;

// Tira do texto o que identifica a pessoa, o computador ou o app dela.
export function scrub(text, { project, user = os.userInfo().username, host = os.hostname(), home = os.homedir(), names = [] } = {}) {
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const any = (s) => s.split(/[\\/]+/).filter(Boolean).map(esc).join('[\\\\/]+');
  const word = (s, to) => { if (s && s.length > 2) text = text.replace(new RegExp(`(?<![\\p{L}\\p{N}])${esc(s)}(?![\\p{L}\\p{N}])`, 'giu'), to); };
  // chaves e senhas primeiro, enquanto o texto em volta ainda está inteiro
  text = text
    .replace(/-----BEGIN [^-]+-----[\s\S]*?(?:-----END [^-]+-----|$)/g, '<secret>')
    .replace(/\b(?:gh[pousr]_|github_pat_|sk-|pk_|rk_|xox[abprs]-|AKIA|AIza|ya29\.|glpat-|npm_)[\w.-]{8,}/g, '<secret>')
    .replace(/\beyJ[\w-]+\.[\w-]+(?:\.[\w-]*)?/g, '<secret>')
    .replace(/\b(bearer|basic)\s+[\w.~+/=-]{8,}/gi, '$1 <secret>')
    .replace(/((?:pass(?:word|wd)?|senha|secret|token|api[_-]?key|authorization|credential|cookie)[\w-]*["']?\s*[:=]\s*)(?!<secret>)(?:"[^"]*"|'[^']*'|[^\s,;&]+)/gi, '$1<secret>')
    .replace(/(\w+:\/\/)[^\s/@]+@/g, '$1')
    .replace(/(https?:\/\/[^\s?#"']+)[?#][^\s"')]*/g, '$1')
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '<email>');
  if (project?.dir) text = text.replace(new RegExp(`(?:/mnt/)?${any(project.dir).replace(/^([a-z]):/i, '$1:?')}`, 'gi'), '<project>');
  if (home) text = text.replace(new RegExp(`(?:/mnt/)?${any(home).replace(/^([a-z]):/i, '$1:?')}`, 'gi'), '<home>');
  text = text.replace(/([a-z]:)?([\\/]+)(users|home)[\\/]+[^\\/\s:"']+/gi, '<home>')
    .replace(/\b(?!127\.0\.0\.1\b|0\.0\.0\.0\b)(?:\d{1,3}\.){3}\d{1,3}\b/g, '<ip>');
  word(project?.name, '<app>'); for (const n of names) word(n, '<app>');
  word(user, '<user>'); word(host, '<pc>');
  return text;
}

// Monta o relatório que a pessoa lê, corrige e só então abre no GitHub. Nada é enviado daqui.
export function report({ version, state, log, engine, windows = os.release(), ram = os.totalmem(), ...who }) {
  const p = state.project, clean = (t) => scrub(String(t), { project: p, names: p?.schemes, ...who });
  const error = state.setup?.error ?? state.error, last = log.slice(-LINES).map((l) => clean(l).slice(0, 300));
  const facts = [['NoMac', version], [process.platform === 'linux' ? 'Linux' : 'Windows', windows], ['Memory', `${Math.round(ram / 1e9)} GB`], ['Engine', engine?.isim ? engine.version : engine?.wsl ? 'not installed' : 'no WSL'],
    ['Linux', engine?.own ? 'created by NoMac' : engine?.wsl ? 'already on this PC' : null], ['Project', p?.kind], ['Setup step', state.setup && !state.setup.done ? state.setup.step : null]];
  return { title: error ? clean(error).split('\n')[0].slice(0, 100) : '', text: [...facts.filter(([, v]) => v).map(([k, v]) => `- ${k}: ${v}`), ...(error ? ['', '**Error**', clean(error).slice(0, 600)] : []), ...(last.length ? ['', '**Last messages**', '```', ...last.map((l) => l.replaceAll('```', "'''")), '```'] : [])].join('\n') };
}

// O endereço tem limite de tamanho: corta as mensagens mais antigas até caber.
export function issue({ title, what, text }) {
  const url = (t) => `${NEW}?${new URLSearchParams({ title: title || 'Problem in NoMac', body: `${what ? `${what}\n\n` : ''}${t}` })}`;
  const rows = text.split('\n'), at = rows.indexOf('```');
  while (url(rows.join('\n')).length > MAX_URL && at >= 0 && rows.length > at + 2) rows.splice(at + 1, 1);
  const u = url(rows.join('\n')); if (u.length > MAX_URL) throw new Error('O texto ficou grande demais. Encurte e tente de novo.');
  return u;
}
