import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { capture, LINUX, start } from './exec.js';
import { MOTOR_DIR, OWN, wslArgs } from './isim.js';
import { installItunes } from './itunes.js';

const UBUNTU = 'https://releases.ubuntu.com/26.04/';
const HAND = { code: 3 };      // setup.sh: precisa de senha de administrador do Linux

// Instala tudo o que falta neste computador: WSL, um Linux só do NoMac (sem senha), o motor, o Swift e, se pedido, o que Expo e Flutter usam e o iTunes.
// Pode ser chamado de novo: cada etapa pula o que já existe. onStep recebe { step, pct, detail }.
export async function setup(engine, { home, elevate, react = true, flutter = true, itunes = false, lang = 'pt', signal, run = start, linux = LINUX, apple = installItunes, get = fetch, onStep = () => {}, onLine = () => {} }) {
  const stop = () => { if (signal?.aborted) throw new Error('Preparação cancelada.'); };
  const exec = async (args, onOut = onLine) => {
    stop();
    const p = run('wsl.exe', args, { onLine: onOut }), kill = () => p.kill();
    signal?.addEventListener('abort', kill);
    const r = await p.done;
    signal?.removeEventListener('abort', kill);
    stop();
    return r;
  };
  const quiet = (args) => capture(run, 'wsl.exe', args, { timeout: 60000 });

  if (!linux) onStep({ step: 'wsl' });
  let state = await engine.check();
  if (!state.wsl && (await quiet(['--version'])).code !== 0) {
    if (!await elevate('wsl.exe', ['--install', '--no-distribution'])) throw new Error('O Windows precisa da sua permissão para instalar o WSL. Tente de novo e clique em Sim.');
    // o Windows só liga a virtualização depois de reiniciar
    if ((await quiet(['--version'])).code !== 0 || (await capture(run, 'sc.exe', ['query', 'vmcompute'])).code !== 0) return { restart: true };
  }

  const create = async () => {
    onStep({ step: 'linux', pct: 0 });
    const names = (await (await get(`${UBUNTU}SHA256SUMS`, { signal })).text()).matchAll(/^([0-9a-f]{64}) \*?(ubuntu-[\d.]+-wsl-amd64\.wsl)$/gm);
    const [, sum, name] = [...names].sort((a, b) => a[2].localeCompare(b[2], 'en', { numeric: true })).at(-1) ?? [];
    if (!name) throw new Error('Não foi possível encontrar o Linux para baixar.');
    await mkdir(home, { recursive: true });
    const file = path.join(home, 'linux.wsl');
    try {
      const res = await get(UBUNTU + name, { signal });
      if (!res.ok) throw new Error('Não foi possível baixar o Linux.');
      const total = +res.headers.get('content-length'), hash = createHash('sha256');
      let got = 0, last = 0;
      await pipeline(Readable.fromWeb(res.body), new Transform({ transform(chunk, _, next) {
        hash.update(chunk); got += chunk.length;
        const pct = total ? Math.floor((got / total) * 100) : 0;
        if (pct !== last) onStep({ step: 'linux', pct: last = pct });
        next(null, chunk);
      } }), createWriteStream(file), { signal });
      if (hash.digest('hex') !== sum) throw new Error('O Linux baixado veio com defeito. Tente de novo.');
      onStep({ step: 'linux' });
      const r = await exec(['--import', OWN, path.join(home, 'linux'), file, '--version', '2']);
      if (r.code !== 0) throw new Error('O Windows não conseguiu criar o Linux. Reinicie o computador; se continuar, ligue a virtualização na BIOS.');
    } catch (e) { stop(); throw e; } finally { await rm(file, { force: true }); }
    const r = await exec(['-d', OWN, '-u', 'root', '--cd', MOTOR_DIR, '--exec', 'bash', 'linux.sh']);
    if (r.code !== 0) { await quiet(['--unregister', OWN]); throw new Error('Não foi possível configurar o Linux.'); }
    await quiet(['--terminate', OWN]);
    state = await engine.check();
  };
  const script = async (step, file, error, ...args) => {
    onStep({ step });
    const r = await exec(wslArgs(['bash', file, ...args], MOTOR_DIR), (l) => { onLine(l); if (/^(Baixando|Preparando) .*\.\.\.$/.test(l)) onStep({ step, detail: l }); });
    if (r.code !== 0 && r.code !== HAND.code) throw new Error(error);
    return r.code;
  };
  // No Linux da própria pessoa, os programas do sistema precisam da senha dela: quem pergunta é o sistema (pkexec), o NoMac não vê.
  const system = async () => {
    onStep({ step: 'tools' });
    const need = await capture(run, 'bash', [path.join(MOTOR_DIR, 'setup.sh'), lang, 'falta', itunes ? 'usbmuxd' : ''], { timeout: 60000 });
    if (need.code === 4) throw new Error('Por enquanto o NoMac prepara sozinho só o Ubuntu e o Debian.');
    if (need.code === 0) return;
    const p = run('pkexec', ['bash', path.join(MOTOR_DIR, 'setup.sh'), lang, 'sistema', itunes ? 'usbmuxd' : ''], { onLine }), kill = () => p.kill();
    signal?.addEventListener('abort', kill); const r = await p.done; signal?.removeEventListener('abort', kill); stop();
    if (r.code !== 0) throw new Error(r.code === 126 || r.code === 127 || r.code === -1 ? 'O Linux precisa da sua permissão para instalar as ferramentas. Tente de novo e digite a sua senha.' : 'Não foi possível instalar as ferramentas do Linux. Confira a internet e tente de novo.');
  };
  // Um Linux que a pessoa já tinha só é usado se o motor já estiver nele.
  if (!linux && !state.own && !state.isim) await create();
  const tools = () => script('tools', 'setup.sh', 'Não foi possível instalar o motor. Confira a internet e tente de novo.', lang, 'janela');
  if (linux) await system();
  if (await tools() === HAND.code) {
    if (state.own || linux) throw new Error('Não foi possível configurar o Linux.');
    await create();
    await tools();
  }
  if (react) await script('react', 'rn/setup.sh', 'Não foi possível preparar o Expo. Tente de novo.');
  if (flutter) await script('flutter', 'flutter/flutter.sh', 'Não foi possível preparar o Flutter.', 'preparar');
  // Por último e sem travar o resto: só o cabo precisa dele.
  if (itunes) { stop(); onStep({ step: 'itunes' }); const ok = await apple({ run, signal, onLine }).catch(() => false); stop(); if (!ok) return { restart: false, itunes: false }; }
  return { restart: false };
}
