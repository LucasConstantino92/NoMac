import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { capture, LINUX, start, startFramed } from './exec.js';

// Motor isim (Apache-2.0): recria o iOS no Linux; no Windows roda dentro do WSL2.
export const MOTOR_DIR = fileURLToPath(new URL('../engine', import.meta.url));
// id, nome e raio do canto da tela, em fração da largura
export const DEVICES = [
  ['iphone17pro', 'iPhone 17 Pro', 0.137], ['iphone17promax', 'iPhone 17 Pro Max', 0.137], ['iphone17', 'iPhone 17', 0.137],
  ['iphoneair', 'iPhone Air', 0.137], ['iphone16pro', 'iPhone 16 Pro', 0.137], ['iphone15', 'iPhone 15', 0.137],
  ['iphonese', 'iPhone SE', 0], ['ipadair11', 'iPad Air 11', 0.022], ['ipadpro13', 'iPad Pro 13', 0.017],
];

// O Linux que o NoMac cria só para ele. Sem ele, usa o Linux padrão da pessoa (instalações antigas).
export const OWN = process.env.NOMAC_DISTRO || 'NoMac';
let distro = null;
// --exec evita que o shell do WSL interprete os argumentos; eles chegam ao isim intactos.
export function wslArgs(args, dir) {
  return [...(distro ? ['-d', distro] : []), ...(dir ? ['--cd', dir] : []), '--exec', 'bash', '-lc',
    `PATH=${LINUX ? `'${MOTOR_DIR.replaceAll("'", `'\\''`)}/host':` : ''}$HOME/.local/bin:$PATH; exec $0 "$@"`, ...args];
}

export function createIsim(run = start, framed = startFramed, linux = LINUX) {
  // Peças que vão junto com o app Swift para ele poder ser depurado; sem elas o app compila do mesmo jeito.
  let parts;
  const kit = () => parts ??= capture(run, 'wsl.exe', wslArgs(['bash', 'debug/debug.sh', 'preparar'], MOTOR_DIR), { timeout: 60000 }).then((r) => {
    const dir = r.code === 0 ? r.out.split('\n').at(-1).trim() : ''; if (!dir.startsWith('/')) { parts = null; return []; }
    return ['OTHER_SWIFT_FLAGS=$(inherited) -g', 'OTHER_CFLAGS=$(inherited) -g', `OTHER_LDFLAGS=$(inherited) ${dir}/Ver.o ${dir}/espera.o ${dir}/faltam.o`];
  });
  // A pasta xml tem a libxml2 que o baixador de pacotes do Swift pede (engine/debug/debug.sh).
  const isim = (args, opts = {}) => run('wsl.exe', wslArgs(['bash', '-c', 'export LD_LIBRARY_PATH=$HOME/.local/share/nomac/depurador/xml; exec isim "$@"', 'isim', ...args], opts.dir), opts);
  // compile_app.py é o isim build com o que os pacotes de terceiros pedem.
  const build = (args, opts) => run('wsl.exe', wslArgs(['bash', '-c', 'export LD_LIBRARY_PATH=$HOME/.local/share/nomac/depurador/xml; c=$(wslpath -a "$1"); shift; exec python3 "$c" "$@"', 'nomac', path.join(MOTOR_DIR, 'compile_app.py'), ...args], opts.dir), opts);
  const rn = (what, project, onLine) => run('wsl.exe', wslArgs(['bash', project.kind === 'flutter' ? 'flutter/flutter.sh' : 'rn/rn.sh', what, project.dir, 'janela'], MOTOR_DIR), { onLine, hold: true });
  const target = (p) => [p.container.endsWith('.xcworkspace') ? '-workspace' : '-project', p.container];
  return {
    async check() {
      const wsl = linux ? { code: 0, out: 'Linux' } : await capture(run, 'wsl.exe', ['-l', '-q']);
      const own = wsl.code === 0 && wsl.out.split('\n').some((l) => l.trim() === OWN);
      distro = own ? OWN : null;
      if (wsl.code !== 0 || !wsl.out) return { wsl: false, isim: false, tools: false, own };
      const v = await capture(run, 'wsl.exe', wslArgs(['isim', 'version']), { timeout: 40000 });
      // "toolchain status" sai com erro quando o Swift falta ou não consegue rodar.
      const tools = v.code === 0 && (await Promise.all([['isim', 'toolchain', 'status'], ['which', 'clang', 'ld64.lld']]
        .map((a) => capture(run, 'wsl.exe', wslArgs(a), { timeout: 40000 })))).every((r) => r.code === 0);
      return { wsl: true, own, isim: v.code === 0, tools, version: v.code === 0 ? v.out.split('\n')[0] : undefined };
    },
    async schemes(project) {
      if (project.live) return [];
      const r = await capture(run, 'wsl.exe', wslArgs(['isim', 'build', ...target(project), '-list'], project.dir), { timeout: 40000 });
      const list = r.out.split(/^\s*Schemes:\s*$/m)[1] ?? '';
      return list.split('\n').map((l) => l.trim()).filter(Boolean);
    },
    async create(name, org, parent, tech = 'swift') {
      const args = tech === 'swift' ? wslArgs(['isim', 'new', name, '--org', org, '--tests'], parent) : wslArgs(['bash', 'create.sh', tech, name, org, path.join(parent, name)], MOTOR_DIR);
      const r = await capture(run, 'wsl.exe', args, { timeout: tech === 'swift' ? 40000 : 240000 });
      if (r.code !== 0) throw new Error(r.out.split('\n').slice(-4).join('\n') || r.error || 'Não foi possível criar o app.');
    },
    // Expo e React Native usam um conjunto de ferramentas, Flutter usa outro; cada um pode já estar pronto ou não.
    async kits() {
      const r = await capture(run, 'wsl.exe', wslArgs(['bash', '-c', 'cd ~/.local/share/nomac 2>/dev/null || exit 0; [ -x rn/node/bin/node ] && [ -x rn/gems/bin/pod ] && [ -f rn/compat/.marca ] && echo react; [ -x flutter/flutter/bin/flutter ] && [ -f flutter/pronto/.marca ] && echo flutter; true']), { timeout: 40000 });
      const has = r.out.split('\n').map((l) => l.trim());
      return { react: has.includes('react'), flutter: has.includes('flutter') };
    },
    build(project, { scheme, onLine }) {
      let app;
      const line = (l) => { app = l.match(/^(?:isim build: )?done: (.+\.app)\s*$/)?.[1] ?? app; onLine(l); };
      if (project.live) { const p = rn('rodar', project, line); return { kill: p.kill, done: p.done.then((r) => ({ ...r, app })) }; }
      let p, gone = false, quit; const left = new Promise((r) => { quit = r; });      // Parar não espera as peças ficarem prontas
      const done = Promise.race([kit(), left]).then((extra) => (gone ? { code: -1 } : (p = build([...target(project), ...(scheme ? ['-scheme', scheme] : []), ...extra], { dir: project.dir, onLine: line })).done)).then((r) => ({ ...r, app }));
      return { kill: () => { gone = true; quit(); p?.kill(); }, done };
    },
    // Edição ao vivo de Expo, React Native e Flutter: avisa com NOMAC-VIVO quando está pronta e termina com kill().
    live: (project, { onLine }) => rn('vivo', project, onLine),
    // Desenha os #Preview de um arquivo (engine/preview.py).
    previews: (app, file, { device, dark, onLine }) => run('wsl.exe', wslArgs(['python3', 'preview.py', app, file, device, dark ? 'escuro' : 'claro'], MOTOR_DIR), { onLine }),
    // Relatórios de falha dos apps (engine/crashes.py).
    async crashes(what, ...more) {
      const r = await capture(run, 'wsl.exe', wslArgs(['python3', '-I', 'crashes.py', what, ...more], MOTOR_DIR), { timeout: 30000 });
      const line = r.out.split('\n').find((l) => l.startsWith('NOMAC-FALHAS ')); if (!line) throw new Error('Não foi possível ler os relatórios de falha.');
      return JSON.parse(line.slice(13));
    },
    // Depurador de Swift: conversa por linhas (core/debug/swift.js).
    // Memória, processador e travadas do app aberto (engine/measure.py).
    measure: (name, dir, stacks, { onLine }) => run('wsl.exe', wslArgs(['python3', 'measure.py', name, dir, stacks ? 'pilha' : 'sem'], MOTOR_DIR), { onLine, hold: true }),
    debug: (app, dir, { onLine }) => run('wsl.exe', wslArgs(['bash', 'debug/debug.sh', 'swift', app, dir], MOTOR_DIR), { onLine, hold: true }),
    // Foto ou vídeo que a câmera do iPhone mostra; sem arquivo, volta a paisagem (engine/camera.py).
    async camera(file) {
      const r = await capture(run, 'wsl.exe', wslArgs(['python3', 'camera.py', file ?? '--padrao'], MOTOR_DIR), { timeout: 300000 });
      if (r.code !== 0) throw new Error(r.out.split('\n').at(-1) || 'Não foi possível usar esse arquivo na câmera.');
    },
    test: (project, { scheme, device, onLine }) =>
      build(['--testes', ...target(project), '-scheme', scheme, '--device', device, '--os', '26'], { dir: project.dir, onLine }),
    device: (device, app, { onFrame, onLine, lang = 'pt', espera, extra, ajuste }) =>
      framed('wsl.exe', wslArgs(['python3', 'agent.py', `--idioma=${lang}`, ...(espera ? ['--espera'] : []), ...(extra ? ['--extra'] : []), ...(ajuste ? [`--ajuste=${JSON.stringify(ajuste)}`] : []), device, ...(app ? [app] : [])], MOTOR_DIR),
        (kind, data) => (kind === 'F' ? onFrame(data) : data.toString().split('\n').filter(Boolean).forEach(onLine))),
  };
}
