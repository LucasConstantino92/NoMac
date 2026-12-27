import { access, cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const TECHS = ['swift', 'expo', 'react-native', 'flutter'];
export const ARCHS = ['simple', 'mvvm', 'layers'];
// Textos do app de exemplo, no idioma de quem cria.
const WORDS = {
  pt: { TITLE: 'Tarefas', NEW: 'Nova tarefa', ADD: 'Adicionar', EMPTY: 'Nenhuma tarefa ainda.', MEMORY: 'Guarda só na memória. Troque pelo AsyncStorage ou pela sua API.' },
  en: { TITLE: 'Tasks', NEW: 'New task', ADD: 'Add', EMPTY: 'No tasks yet.', MEMORY: 'Kept in memory only. Replace with AsyncStorage or your API.' },
  es: { TITLE: 'Tareas', NEW: 'Nueva tarea', ADD: 'Agregar', EMPTY: 'Aún no hay tareas.', MEMORY: 'Se guarda solo en memoria. Cámbialo por AsyncStorage o por tu API.' },
};

// Cada modelo é um arquivo só, com "=== caminho" antes de cada parte.
export async function template(tech, arch, words) {
  const text = await readFile(path.join(ROOT, 'templates', `${tech === 'expo' || tech === 'react-native' ? 'rn' : tech}-${arch}.txt`), 'utf8');
  return text.replaceAll('\r', '').split(/^=== /m).slice(1).map((part) => {
    const cut = part.indexOf('\n');
    return [part.slice(0, cut), part.slice(cut + 1).replace(/@@(\w+)@@/g, (_, k) => words[k])];
  });
}

async function expo(name, org, dir) {
  const example = path.join(ROOT, 'examples/AppExpo'), id = name.toLowerCase();
  const { dependencies: d } = JSON.parse(await readFile(path.join(example, 'package.json'), 'utf8'));
  const app = JSON.parse(await readFile(path.join(example, 'app.json'), 'utf8'));
  Object.assign(app.expo, { name, slug: id });
  app.expo.ios.bundleIdentifier = app.expo.android.package = `${org}.${id}`.replaceAll('-', '');
  const json = (file, data) => writeFile(path.join(dir, file), `${JSON.stringify(data, null, 2)}\n`);
  await mkdir(dir, { recursive: true });
  await cp(path.join(example, 'assets'), path.join(dir, 'assets'), { recursive: true });
  await cp(path.join(example, 'index.js'), path.join(dir, 'index.js'));
  await json('app.json', app);
  await json('package.json', { name: id, version: '1.0.0', private: true, main: 'index.js',
    scripts: { start: 'expo start', ios: 'expo run:ios', android: 'expo run:android' },
    dependencies: { expo: d.expo, react: d.react, 'react-native': d['react-native'], 'react-native-safe-area-context': '~5.11.1' },
    devDependencies: { '@types/react': '~19.3.0', typescript: '~6.0.3' } });
  await json('tsconfig.json', { extends: 'expo/tsconfig.base', compilerOptions: { strict: true } });
  await writeFile(path.join(dir, '.gitignore'), 'node_modules/\n.expo/\ndist/\n/ios\n/android\n.env*.local\n*.p8\n*.p12\n*.key\n*.jks\n*.mobileprovision\n');
}

// Cria o projeto e devolve a pasta. O que cada tecnologia exige vem da ferramenta oficial dela; a arquitetura vem do modelo.
export async function create(engine, { name, org, parent, tech = 'swift', arch = 'simple', lang = 'pt' }) {
  if (!TECHS.includes(tech)) throw new Error('Tecnologia desconhecida.');
  if (!ARCHS.includes(arch)) throw new Error('Arquitetura desconhecida.');
  const dir = path.join(parent, name);
  if (await access(dir).then(() => true, () => false)) throw new Error('Já existe uma pasta com esse nome nesse lugar.');
  try {
    if (tech === 'expo') await expo(name, org, dir);
    else await engine.create(name, org, parent, tech);
    const base = tech === 'swift' ? path.join(dir, name) : dir;
    for (const [file, text] of await template(tech, arch, { ...WORDS[lang] ?? WORDS.pt, NAME: name })) {
      const to = path.join(base, file);
      await mkdir(path.dirname(to), { recursive: true });
      await writeFile(to, text);
    }
  } catch (e) { await rm(dir, { recursive: true, force: true }); throw e; }      // a pasta não existia antes: não sobra nada pela metade
  return dir;
}
