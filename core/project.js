import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

const LABEL = { xcode: 'Projeto Xcode', swiftpm: 'Pacote Swift', expo: 'Expo', 'react-native': 'React Native', flutter: 'Flutter' };

export async function detectProject(dir) {
  if (!path.isAbsolute(dir)) throw new Error('Informe o caminho completo da pasta.');
  const info = await stat(dir).catch(() => null);
  if (!info?.isDirectory()) throw new Error('Essa pasta não existe.');
  const names = await readdir(dir);
  const base = { dir, name: path.basename(dir) };
  const make = (kind, extra = {}) => ({ ...base, kind, label: LABEL[kind], runnable: false, ...extra });

  // Flutter: a pasta tem o pubspec.yaml; o projeto Xcode fica dentro de ios.
  if (names.includes('pubspec.yaml') && /^\s*sdk:\s*flutter\b/m.test(await readFile(path.join(dir, 'pubspec.yaml'), 'utf8'))) {
    if (!names.includes('lib')) throw new Error('Este projeto Flutter não tem a pasta lib.');
    const pkg = (await readFile(path.join(dir, 'pubspec.yaml'), 'utf8')).match(/^name:\s*['"]?([a-z_][a-z0-9_]*)/m)?.[1];
    return make('flutter', { runnable: true, live: true, pkg });
  }
  // Expo e React Native vêm antes: a pasta deles também pode conter um projeto Xcode gerado.
  if (names.includes('package.json')) {
    let pkg = {};
    try { pkg = JSON.parse((await readFile(path.join(dir, 'package.json'), 'utf8')).replace(/^\uFEFF/, '')); }
    catch { throw new Error('O package.json desta pasta não é um JSON válido.'); }
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    if (deps.expo) return make('expo', { version: deps.expo, runnable: true, live: true });
    if (deps['react-native']) return make('react-native', { version: deps['react-native'], runnable: true, live: true });
  }
  // Com CocoaPods, é o workspace que compila; o .xcodeproj sozinho falha.
  const container = names.find((n) => n.endsWith('.xcworkspace')) ?? names.find((n) => n.endsWith('.xcodeproj'));
  if (container) return make('xcode', { container, runnable: true });
  if (names.includes('Package.swift'))
    return make('swiftpm', { reason: 'Um pacote Swift sozinho não gera um app. Abra a pasta do projeto Xcode que o usa.' });
  throw new Error('Não encontrei um projeto de iOS nesta pasta.');
}
