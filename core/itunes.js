import net from 'node:net';
import { find } from './assist.js';
import { PORT } from './cable/usb.js';
import { capture, LINUX, start } from './exec.js';

// O iTunes traz o serviço da Apple que fala com o iPhone no cabo. Só o cabo precisa dele: sem ele, o resto do NoMac funciona igual.
export const ITUNES = ['install', '--id', 'Apple.iTunes', '-e', '--source', 'winget'];
const answers = () => new Promise((resolve) => { const s = net.connect(typeof PORT === 'string' ? { path: PORT } : { port: PORT, host: '127.0.0.1' }), end = (ok) => { s.destroy(); resolve(ok); }; s.setTimeout(1000, () => end(false)); s.once('connect', () => end(true)); s.once('error', () => end(false)); });

// O serviço instalado (mesmo parado) ou outro programa da Apple já respondendo, como o Dispositivos Apple.
// No Linux o usbmuxd só acorda quando um iPhone é ligado: basta estar instalado.
export async function hasItunes({ run = start, live = answers, linux = LINUX } = {}) {
  if (linux) return (await capture(run, 'bash', ['-c', 'PATH=$PATH:/usr/sbin:/sbin; command -v usbmuxd'])).code === 0 || live();
  return (await capture(run, 'sc.exe', ['query', 'Apple Mobile Device Service'])).code === 0 || live();
}

// O winget baixa do site da Apple e confere o arquivo; o Windows pede a permissão. Devolve se ficou instalado.
export async function installItunes({ run = start, winget = () => find('winget'), live, signal, onLine } = {}) {
  if (await hasItunes({ run, live })) return true;
  if (LINUX) return false;      // instalado junto com as ferramentas do sistema; ver setup.js
  const tool = await winget(); if (!tool || signal?.aborted) return false;
  // onLine sem os desenhos de progresso
  const p = run(tool, [...ITUNES, '--disable-interactivity'], { onLine: (l) => { const t = l.split('\r').at(-1).trim(); if (/\p{L}{3}/u.test(t)) onLine?.(t); } }), kill = () => p.kill();
  signal?.addEventListener('abort', kill); await p.done; signal?.removeEventListener('abort', kill);
  return hasItunes({ run, live });
}
