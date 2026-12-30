import { spawn } from 'node:child_process';

export const LINUX = process.platform === 'linux';
// O motor é chamado sempre como no Windows, pelo wsl.exe. No Linux não há WSL no meio: roda direto o que vem depois de --exec.
export function direct(cmd, args, linux = LINUX) {
  const at = args.indexOf('--exec');
  if (!linux || cmd !== 'wsl.exe' || at < 0) return { cmd, args };
  const cd = args.indexOf('--cd');
  return { cmd: args[at + 1], args: args.slice(at + 2), cwd: cd >= 0 && cd < at ? args[cd + 1] : undefined };
}
export function open(cmd, args) { const d = direct(cmd, args); return spawn(d.cmd, d.args, { cwd: d.cwd, windowsHide: true, env: { ...process.env, WSL_UTF8: '1' } }); }

// Todo processo externo passa por aqui, para os testes poderem trocar por um falso.
export function start(cmd, args, { onLine = () => {}, cwd, env, input, shell = false, tree = false, hold = false } = {}) {
  const to = direct(cmd, args);
  const child = spawn(to.cmd, to.args, { cwd: to.cwd ?? cwd, shell, windowsHide: true, env: { ...process.env, WSL_UTF8: '1', ...env }, stdio: [input === undefined && !hold ? 'ignore' : 'pipe', 'pipe', 'pipe'] });
  child.stdin?.on('error', () => {}); if (!hold) child.stdin?.end(input);      // hold: a entrada fica aberta; os scripts do motor param quando ela fecha
  const done = new Promise((resolve) => {
    let failed;
    const pipe = (stream) => {
      let rest = '';
      stream.setEncoding('utf8');
      stream.on('data', (d) => {
        const parts = (rest + d.replaceAll('\0', '')).split(/\r?\n/);
        rest = parts.pop();
        parts.forEach(onLine);
      });
      stream.on('end', () => rest && onLine(rest));
    };
    pipe(child.stdout);
    pipe(child.stderr);
    child.on('error', (e) => { failed = e; resolve({ code: -1, error: e.message }); });
    child.on('close', (code) => failed || resolve({ code: code ?? -1 }));
  });
  // tree: encerra também os processos que ele abriu (um .cmd só repassa para outro programa)
  const kill = () => { if (tree && process.platform === 'win32' && child.pid && child.exitCode === null) spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true, stdio: 'ignore' }).on('error', () => child.kill()); else child.kill(); };
  return { done, kill, write: (t) => child.stdin?.write(t) };
}

export async function capture(run, cmd, args, { timeout = 15000 } = {}) {
  const lines = [];
  const p = run(cmd, args, { onLine: (l) => lines.push(l) });
  let timer;
  const late = new Promise((r) => { timer = setTimeout(() => { p.kill(); r({ code: -1, error: 'tempo esgotado' }); }, timeout); timer.unref?.(); });
  const res = await Promise.race([p.done, late]);
  clearTimeout(timer);
  return { ...res, out: lines.join('\n').trim() };
}

// Processo de longa duração que fala em blocos [tipo][tamanho][conteúdo]; ver engine/agent.py.
export function startFramed(cmd, args, onBlock) {
  const child = open(cmd, args);
  const read = blockReader(onBlock);
  child.stdout.on('data', read);
  child.stderr.on('data', (d) => onBlock('L', d));
  child.stdin.on('error', () => {});
  const done = new Promise((r) => { child.on('error', (e) => r({ code: -1, error: e.message })); child.on('close', (code) => r({ code: code ?? -1 })); });
  return { done, send: (o) => child.stdin.write(`${JSON.stringify(o)}\n`), end: () => child.stdin.end(), kill: () => child.kill() };
}

export function blockReader(onBlock) {
  let buf = Buffer.alloc(0);
  return (d) => {
    buf = Buffer.concat([buf, d]);
    while (buf.length >= 5) {
      const size = buf.readUInt32BE(1);
      if (buf.length < 5 + size) return;
      onBlock(String.fromCharCode(buf[0]), Buffer.from(buf.subarray(5, 5 + size)));
      buf = buf.subarray(5 + size);
    }
  };
}
