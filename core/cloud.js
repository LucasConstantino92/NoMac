import { generateKeyPairSync } from 'node:crypto';
import { access, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { expoFacts, native } from './publish.js';

// O envio final: a Apple só aceita app montado em um Mac, e estes serviços fazem isso na nuvem deles. O NoMac cria o arquivo de configuração e mostra o caminho; conta, senha e pagamento são da pessoa com cada serviço.
const FILE = { eas: 'eas.json', codemagic: 'codemagic.yaml', actions: '.github/workflows/ios-app-store.yml', device: '.github/workflows/ios-device.yml' };
export const KEY = 'NoMac';      // nome que a pessoa dá à chave da Apple no Codemagic
const there = (f) => access(f).then(() => true, () => false);
const okId = (id) => /^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/.test(id ?? '') && !/^(com|org)\.example\b|^com\.anonymous\b|^org\.reactjs\b/.test(id);

async function facts({ dir, kind }) {
  const names = await readdir(dir), ios = await readdir(path.join(dir, 'ios')).catch(() => []);
  const f = kind === 'expo' && !ios.some((n) => n.endsWith('.xcodeproj')) ? await expoFacts(dir, names) : await native(dir, kind === 'xcode' ? '' : 'ios');
  return { id: f?.id, names, ios };
}
export const EAS = `${JSON.stringify({ cli: { version: '>=16.0.0', appVersionSource: 'remote' }, build: { production: { autoIncrement: true } }, submit: { production: {} } }, null, 2)}\n`;

export function codemagic({ kind, id, container, scheme, pods, npm }) {
  const q = (s) => JSON.stringify(s), run = (name, ...lines) => `      - name: ${name}\n        script: |\n${lines.map((l) => `          ${l}`).join('\n')}`;
  const sh = (s) => `'${s.replaceAll("'", "'\\''")}'`, where = `${container.endsWith('.xcworkspace') ? '--workspace' : '--project'} ${sh(kind === 'xcode' ? container : `ios/${container}`)}`;
  const steps = kind === 'flutter'
    ? [run('Packages', 'flutter pub get'), ...(pods ? [run('CocoaPods', 'cd ios && pod install')] : []), run('Signing', 'xcode-project use-profiles'),
      run('Build', 'flutter build ipa --release --build-number=$PROJECT_BUILD_NUMBER --export-options-plist=/Users/builder/export_options.plist')]
    : [...(npm ? [run('Packages', npm)] : []), ...(pods ? [run('CocoaPods', kind === 'xcode' ? 'pod install' : 'cd ios && pod install')] : []), run('Signing', 'xcode-project use-profiles'),
      run('Build', `xcode-project build-ipa ${where} --scheme ${sh(scheme)} --archive-xcargs "CURRENT_PROJECT_VERSION=$PROJECT_BUILD_NUMBER"`)];
  return `# Created by NoMac. Builds the iPhone app on a Codemagic Mac and sends it to TestFlight.
# "${KEY}" is the name of your App Store Connect API key in Codemagic.
workflows:
  ios-app-store:
    name: iPhone, App Store
    instance_type: mac_mini_m2
    max_build_duration: 60
    integrations:
      app_store_connect: ${KEY}
    environment:
      ios_signing:
        distribution_type: app_store
        bundle_identifier: ${q(id)}
${kind === 'flutter' ? '      flutter: stable\n' : ''}      xcode: latest
${pods ? '      cocoapods: default\n' : ''}    scripts:
${steps.join('\n')}
    artifacts:
      - build/ios/ipa/*.ipa
      - /tmp/xcodebuild_logs/*.log
    publishing:
      app_store_connect:
        auth: integration
        submit_to_testflight: true
        submit_to_app_store: false
`;
}

// Mesmo caminho, num Mac do GitHub: as ferramentas abertas do Codemagic criam o certificado e o perfil com a chave da Apple. Só os dois passos que falam com a Apple recebem os segredos.
const TOOLS = '0.73.4', SECRETS = ['APP_STORE_CONNECT_ISSUER_ID', 'APP_STORE_CONNECT_KEY_IDENTIFIER', 'APP_STORE_CONNECT_PRIVATE_KEY'], CERT = 'CERTIFICATE_PRIVATE_KEY';
export const APP = 'NoMac-ipa';
// device: monta sem assinar e guarda o app por um dia. O NoMac baixa, assina no computador da pessoa e instala pelo cabo, então o GitHub não recebe chave nenhuma.
export function actions({ kind, id, container, scheme, pods, npm, device }) {
  const sh = (s) => `'${s.replaceAll("'", "'\\''")}'`, run = (name, lines, secrets = []) => `      - name: ${name}\n${secrets.length ? `        env:\n${secrets.map((s) => `          ${s}: \${{ secrets.${s} }}\n`).join('')}` : ''}        run: |\n${lines.map((l) => `          ${l}`).join('\n')}`;
  const uses = (what, ...opts) => `      - uses: ${what}${opts.length ? `\n        with:\n${opts.map((o) => `          ${o}`).join('\n')}` : ''}`, bare = kind === 'expo' && !container, ios = kind === 'xcode' ? '' : 'ios/';
  const where = bare ? '--workspace "ios/$APP.xcworkspace" --scheme "$APP"' : container && `${container.endsWith('.xcworkspace') ? '--workspace' : '--project'} ${sh(`${ios}${container}`)} --scheme ${sh(scheme)}`;
  const build = kind === 'flutter' ? ['flutter build ipa --release --build-number="$GITHUB_RUN_NUMBER" --export-options-plist="$HOME/export_options.plist"']
    : [...(bare ? [`APP=$(basename ios/*.xcworkspace .xcworkspace)`, '/usr/libexec/PlistBuddy -c "Set :CFBundleVersion $GITHUB_RUN_NUMBER" "ios/$APP/Info.plist"'] : []),
      `xcode-project build-ipa ${where} --disable-xcpretty --archive-xcargs "CURRENT_PROJECT_VERSION=$GITHUB_RUN_NUMBER"`];
  const raw = kind === 'flutter' ? ['flutter build ios --release --no-codesign', 'OUT=build/ios/iphoneos']
    : [...(bare ? [`APP=$(basename ios/*.xcworkspace .xcworkspace)`] : []), `xcodebuild ${where?.replace('--workspace', '-workspace').replace('--project', '-project').replace('--scheme', '-scheme')} -configuration Release -destination 'generic/platform=iOS' -derivedDataPath build/nomac CODE_SIGNING_ALLOWED=NO build`, 'OUT=build/nomac/Build/Products/Release-iphoneos'];
  const steps = [uses('actions/checkout@v7'),
    ...(npm ? [uses('actions/setup-node@v7', 'node-version: 24'), run('Packages', [npm])] : []),
    ...(kind === 'flutter' ? [uses('subosito/flutter-action@v2', 'channel: stable'), run('Packages', ['flutter pub get'])] : []),
    ...(bare ? [run('iOS project', ['npx expo prebuild --platform ios --no-install'])] : []),
    ...(pods || bare ? [run('CocoaPods', [ios ? 'cd ios && pod install' : 'pod install'])] : []),
    ...(device ? [run('Build', [...raw, 'mkdir -p build/nomac-ipa/Payload', 'cp -R "$(ls -d "$OUT"/*.app | head -1)" build/nomac-ipa/Payload/', 'cd build/nomac-ipa && zip -qry App.ipa Payload']), uses('actions/upload-artifact@v7', `name: ${APP}`, 'path: build/nomac-ipa/App.ipa', 'if-no-files-found: error', 'retention-days: 1')] : [
    run(`Signing tools`, [`pipx install codemagic-cli-tools==${TOOLS}`, 'gem list -i xcodeproj > /dev/null || gem install xcodeproj']),
    run('Signing', ['keychain initialize', `app-store-connect fetch-signing-files ${sh(id)} --type IOS_APP_STORE --create`, 'keychain add-certificates', 'xcode-project use-profiles'], [...SECRETS, CERT]),
    run('Build', build),
    run(`Send to TestFlight`, ['app-store-connect publish --path build/ios/ipa/*.ipa'], SECRETS)])];
  const head = device ? `# Created by NoMac. Builds the app on a GitHub Mac without signing it. No Apple key is used or stored here.
# NoMac starts it, downloads the app, signs it on your own computer and installs it over the cable.
name: iPhone, my device
run-name: iPhone, my device \${{ inputs.tag }}
on:
  workflow_dispatch:
    inputs:
      tag:
        description: Lets NoMac find this run
        required: false
` : null;
  return `${head ?? `# Created by NoMac. Builds the iPhone app on a GitHub Mac and sends it to TestFlight.
# It only runs when you start it: repository page, Actions, "iPhone, App Store", Run workflow.
name: iPhone, App Store
on: workflow_dispatch
`}permissions:
  contents: read
concurrency: ${device ? 'ios-device' : 'ios-app-store'}
jobs:
  ios:
    runs-on: macos-26
    timeout-minutes: 60
    defaults:
      run:
        shell: bash
    steps:
${steps.join('\n')}
`;
}
// A chave que assina o certificado nasce aqui e vai para a área de transferência; o NoMac não guarda.
export const newKey = () => generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } }).privateKey;
export function repoOf(remote) {
  const m = /^(?:https:\/\/(?:www\.)?github\.com\/|(?:ssh:\/\/)?git@github\.com[:/])([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i.exec(remote ?? '');
  return m ? `${m[1]}/${m[2]}` : null;
}
export function onGithub(remote, id) {
  const repo = repoOf(remote), page = { segredos: 'settings/secrets/actions', acoes: 'actions/workflows/ios-app-store.yml' }[id];
  return repo && page ? `https://github.com/${repo}/${page}` : null;
}

const services = (p) => [p.kind === 'expo' ? 'eas' : 'codemagic', 'actions'];
const choose = async (p, want) => { const all = services(p); if (all.includes(want)) return want; return !(await there(path.join(p.dir, FILE[all[0]]))) && await there(path.join(p.dir, FILE.actions)) ? 'actions' : all[0]; };
export async function plan(project, { remote, service } = {}) {
  const who = await choose(project, service), file = FILE[who], made = await there(path.join(project.dir, file)), step = (id, title, why, more = {}) => ({ id, title: [title].flat(), why: [why].flat(), ...more });
  const apple = step('apple', 'Conta de desenvolvedor da Apple', 'É paga por ano, direto para a Apple. Sem ela nenhum serviço consegue enviar.', { link: 'conta' });
  const config = step('arquivo', ['Arquivo {0}', file], made ? 'Já está no projeto.' : 'Diz ao serviço como montar o app. O NoMac cria para você.', { done: made, file: made ? file : undefined, act: made ? undefined : 'arquivo' });
  const end = step('fim', 'Mandar para revisão', 'Quando o app aparecer no App Store Connect, escolha a versão, preencha a ficha e envie. Quem aprova é a Apple.', { link: 'connect' });
  const github = !!onGithub(remote, 'acoes');
  if (who === 'actions') return { service: who, services: services(project), steps: [apple,
    step('app', 'App criado no App Store Connect', 'Crie o app lá com o mesmo identificador do projeto. Se ele não aparecer na lista, registre antes no site da Apple.', { link: 'connect' }), config,
    step('git', 'Código no GitHub', github ? 'O projeto já está ligado ao GitHub. Envie a versão mais nova, com o arquivo acima, no ramo principal.' : 'O arquivo só funciona em um repositório do GitHub. Pode ser privado.', { done: github, act: 'git' }),
    step('chave', 'Chave da Apple', 'Crie a chave no App Store Connect com a função App Manager e baixe o arquivo dela. A Apple só deixa baixar uma vez.', { link: 'chave' }),
    step('segredos', 'Segredos do repositório', ['No GitHub, cadastre {0}, {1} e {2} com os dados dessa chave. O último é o conteúdo do arquivo baixado.', ...SECRETS], { page: 'segredos', off: !github }),
    step('certificado', 'Chave do certificado', ['Copie uma chave nova e cadastre no GitHub como {0}. Guarde uma cópia em lugar seguro e use sempre a mesma, porque a Apple limita os certificados. O NoMac não guarda.', CERT], { act: 'copiar' }),
    step('montar', 'Montar e enviar', 'No GitHub, clique em Run workflow. Ele monta o app e manda para o TestFlight. Em repositório privado, o Mac gasta os minutos do plano mais rápido.', { page: 'acoes', off: !github || !made }), end] };
  return { service: who, services: services(project), steps: who === 'eas' ? [apple,
    step('servico', 'Conta na Expo', 'É grátis para começar. O plano grátis tem limite de envios por mês.', { link: 'expo-conta' }), config,
    step('montar', 'Montar e enviar', 'Abre um terminal com o programa oficial da Expo. Ele pede o login da Expo e o da Apple, monta o app na nuvem deles e manda para o App Store Connect.', { act: 'montar', off: !made }), end]
    : [apple, config,
      step('git', 'Código no GitHub, GitLab ou Bitbucket', remote ? 'O projeto já está ligado a um repositório. Envie a versão mais nova, com o arquivo acima.' : 'O serviço busca o código de lá. Pode ser um repositório privado.', { done: !!remote, act: 'git' }),
      step('servico', 'Conta no Codemagic', 'Entre e adicione o repositório do app. O plano grátis tem limite de minutos por mês.', { link: 'codemagic' }),
      step('chave', 'Chave da Apple no Codemagic', ['Crie a chave no App Store Connect com a função App Manager e cadastre no Codemagic com o nome {0}. Depois, lá mesmo, gere o certificado e busque o perfil do app.', KEY], { link: 'chave' }),
      step('montar', 'Montar e enviar', 'No Codemagic, abra o app e comece uma montagem. Ele manda o resultado para o TestFlight.', { link: 'codemagic-apps' }), end] };
}
// O GitHub só lê o arquivo na pasta principal do repositório.
async function inside(dir) {
  for (let d = path.dirname(dir), own = await there(path.join(dir, '.git')); !own && d !== path.dirname(d); d = path.dirname(d)) if (await there(path.join(d, '.git'))) return true;
  return false;
}
const install = (names) => (names.includes('pnpm-lock.yaml') ? 'npx --yes pnpm install --frozen-lockfile' : names.includes('bun.lock') || names.includes('bun.lockb') ? 'npx --yes bun install --frozen-lockfile'
  : names.includes('yarn.lock') ? 'yarn install --frozen-lockfile' : names.includes('package-lock.json') ? 'npm ci' : 'npm install');
export async function prepare(project, { scheme, service } = {}) {
  const device = service === 'device', who = device ? 'device' : await choose(project, service), mac = device || who === 'actions', out = path.join(project.dir, FILE[who]), { id, names, ios } = await facts(project);
  if (!okId(id)) throw new Error(device ? 'Antes, troque o identificador do app pelo da sua empresa, nos ajustes do app.' : 'Antes, troque o identificador do app pelo da sua empresa. Ele está na lista acima.');
  let text = EAS;
  if (mac && await inside(project.dir)) throw new Error('O app está dentro de um repositório maior, e o GitHub só lê esse arquivo na pasta principal dele. Use o outro serviço, ou deixe o app em um repositório próprio.');
  if (who !== 'eas') {
    const { kind } = project, xcode = kind === 'xcode' ? names : ios, proj = xcode.find((n) => n.endsWith('.xcodeproj') && n !== 'Pods.xcodeproj'), pods = xcode.includes('Podfile');
    const container = kind === 'xcode' ? project.container : pods ? proj?.replace('.xcodeproj', '.xcworkspace') : proj, bare = mac && kind === 'expo' && !container; if (!container && !bare) throw new Error('Falta a pasta ios com o projeto do Xcode.');
    const npm = kind === 'react-native' || kind === 'expo' ? install(names) : null;
    text = (mac ? actions : codemagic)({ device, kind, id, container, scheme: bare ? null : scheme || container.replace(/\.xc\w+$/, ''), pods, npm });
    if (mac) await mkdir(path.dirname(out), { recursive: true });
  }
  await writeFile(out, text, { flag: 'wx' }).catch((e) => { throw e.code === 'EEXIST' ? new Error('O arquivo já existe.') : e; });
  return { path: FILE[who] };
}
export async function check(project) {
  if (project.kind !== 'expo') throw new Error('Ação desconhecida.');
  let j; try { j = JSON.parse((await readFile(path.join(project.dir, 'eas.json'), 'utf8')).replace(/^\uFEFF/, '')); } catch { throw new Error('Crie o eas.json antes de enviar.'); }
  if (!j.build?.production) throw new Error('O eas.json não tem o perfil "production".');
  return { git: await there(path.join(project.dir, '.git')) };
}
