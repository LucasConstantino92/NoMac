// Os ajustes que o NoMac faz em uma cópia do código Swift antes de compilar (engine/extras/extras.py).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';

const pasta = path.join(import.meta.dirname, '../engine/extras');
const py = ['python3', 'python'].find((p) => spawnSync(p, ['-c', 'import sys; sys.exit(sys.version_info < (3, 9))']).status === 0);
const roda = (codigo, texto) => {
  const r = spawnSync(py, ['-B', '-c', `import sys, json\nsys.path.insert(0, ${JSON.stringify(pasta)})\nimport extras\nt = json.loads(sys.stdin.buffer.read())\nsys.stdout.buffer.write(json.dumps(${codigo}).encode())`], { input: JSON.stringify(texto) });
  assert.equal(r.status, 0, String(r.stderr));
  return JSON.parse(r.stdout);
};
const pula = { skip: py ? false : 'sem Python neste computador' };

test('bibliotecas: a posição da tela é lida durante o desenho, sem mudar as linhas', pula, () => {
  const t = 'GeometryReader { p in\n  Color.clear.onAppear { y = p.frame(in: .global).minY }\n}\n';
  const n = roda('extras.posicoes(t)', t);
  assert.match(n, /^GeometryReader \{ p in let _ = p\.frame\(in: \.global\);\n/);
  assert.equal(n.split('\n').length, t.split('\n').length);
  assert.equal(roda('extras.posicoes(t)', n), n);                                    // repetir não soma de novo
  assert.match(roda('extras.posicoes(t)', 'GeometryReader { (g: GeometryProxy) -> AnyView in\n g.frame(in: .local) }'), /in let _ = g\.frame/);
  for (const igual of ['GeometryReader { p in Text("\\(p.size)") }', 'GeometryReader { _ in a.frame(in: .local) }', 'let x = 1']) assert.equal(roda('extras.posicoes(t)', igual), igual);
});

test('bibliotecas: @MainActor entra uma vez só', pula, () => {
  assert.equal(roda('extras.geral(t)', 'struct A: ViewModifier {\n}\n'), '@MainActor struct A: @preconcurrency ViewModifier {\n}\n');
  for (const ja of ['@MainActor\nstruct A: ViewModifier {\n}\n', '@MainActor struct A: ViewModifier {\n}\n']) assert.equal(roda('extras.geral(t)', ja).match(/@MainActor/g).length, 1);
});

test('bibliotecas: conserta só os erros que conhece', pula, () => {
  const conserta = (t, l, c, erro) => roda('extras.conserta(t["t"], t["l"], t["c"], t["erro"])', { t, l, c, erro });
  assert.equal(conserta('d?.fim()\n', 1, 2, "cannot use optional chaining on non-optional value of type 'D'"), 'd.fim()\n');
  assert.equal(conserta('switch a {\ncase .b: x()\n}\n', 1, 1, 'switch covers known cases, but x may have others').includes('@unknown default'), true);
  assert.equal(conserta('let a = 1\n', 1, 1, "cannot find 'b' in scope"), null);
});

test('bibliotecas: observar câmera e vídeo usa a versão do NoMac só quando ela serve', pula, () => {
  const vale = 'import AVFoundation\na.observe(\\.rate, options: [.new]) { [weak self] p, _ in x(p) }\n';
  const roda2 = (t, pronta) => roda(`(extras.PRONTAS.append("x") if ${pronta ? 'True' : 'False'} else None, extras.sempre(t))[1]`, t);
  assert.equal(roda2(vale, true), vale.replace('.observe(', '.nomacObserve('));
  assert.equal(roda2(vale, false), vale);                                          // sem as nossas peças prontas, fica como veio
  for (const igual of [vale.replace('p, _ in', 'p, mudou in'), vale.replace('AVFoundation', 'Foundation')]) assert.equal(roda2(igual, true), igual);
});

test('motor: os arquivos que o NoMac chama no Linux existem', async () => {
  const { existsSync, readFileSync, readdirSync } = await import('node:fs'), { MOTOR_DIR } = await import('../core/isim.js'), core = path.join(import.meta.dirname, '../core');
  const names = readdirSync(core).filter((f) => f.endsWith('.js')).flatMap((f) => [...readFileSync(path.join(core, f), 'utf8').replace(/\/\/.*$/gm, '').matchAll(/'((?:[\w-]+\/)?[\w-]+\.(?:sh|py))'/g)].map((m) => m[1]));
  assert.ok(names.length > 8); for (const n of new Set(names)) assert.ok(existsSync(path.join(MOTOR_DIR, n)), n);
});
