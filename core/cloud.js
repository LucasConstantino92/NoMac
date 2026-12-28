import { access, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { expoFacts, native } from './publish.js';

// O envio final: a Apple só aceita app montado em um Mac, e estes serviços fazem isso na nuvem deles. O NoMac cria o arquivo de configuração e mostra o caminho; conta, senha e pagamento são da pessoa com cada serviço.
const FILE = { eas: 'eas.json', codemagic: 'codemagic.yaml' };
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

const service = (p) => (p.kind === 'expo' ? 'eas' : 'codemagic');
export async function plan(project, { remote } = {}) {
  const who = service(project), file = FILE[who], made = await there(path.join(project.dir, file)), step = (id, title, why, more = {}) => ({ id, title: [title].flat(), why: [why].flat(), ...more });
  const apple = step('apple', 'Conta de desenvolvedor da Apple', 'É paga por ano, direto para a Apple. Sem ela nenhum serviço consegue enviar.', { link: 'conta' });
  const config = step('arquivo', ['Arquivo {0}', file], made ? 'Já está no projeto.' : 'Diz ao serviço como montar o app. O NoMac cria para você.', { done: made, file: made ? file : undefined, act: made ? undefined : 'arquivo' });
  const end = step('fim', 'Mandar para revisão', 'Quando o app aparecer no App Store Connect, escolha a versão, preencha a ficha e envie. Quem aprova é a Apple.', { link: 'connect' });
  return { service: who, steps: who === 'eas' ? [apple,
    step('servico', 'Conta na Expo', 'É grátis para começar. O plano grátis tem limite de envios por mês.', { link: 'expo-conta' }), config,
    step('montar', 'Montar e enviar', 'Abre um terminal com o programa oficial da Expo. Ele pede o login da Expo e o da Apple, monta o app na nuvem deles e manda para o App Store Connect.', { act: 'montar', off: !made }), end]
    : [apple, config,
      step('git', 'Código no GitHub, GitLab ou Bitbucket', remote ? 'O projeto já está ligado a um repositório. Envie a versão mais nova, com o arquivo acima.' : 'O serviço busca o código de lá. Pode ser um repositório privado.', { done: !!remote, act: 'git' }),
      step('servico', 'Conta no Codemagic', 'Entre e adicione o repositório do app. O plano grátis tem limite de minutos por mês.', { link: 'codemagic' }),
      step('chave', 'Chave da Apple no Codemagic', ['Crie a chave no App Store Connect com a função App Manager e cadastre no Codemagic com o nome {0}. Depois, lá mesmo, gere o certificado e busque o perfil do app.', KEY], { link: 'chave' }),
      step('montar', 'Montar e enviar', 'No Codemagic, abra o app e comece uma montagem. Ele manda o resultado para o TestFlight.', { link: 'codemagic-apps' }), end] };
}
export async function prepare(project, { scheme } = {}) {
  const who = service(project), out = path.join(project.dir, FILE[who]), { id, names, ios } = await facts(project);
  if (!okId(id)) throw new Error('Antes, troque o identificador do app pelo da sua empresa. Ele está na lista acima.');
  let text = EAS;
  if (who === 'codemagic') {
    const { kind } = project, xcode = kind === 'xcode' ? names : ios, proj = xcode.find((n) => n.endsWith('.xcodeproj') && n !== 'Pods.xcodeproj'), pods = xcode.includes('Podfile');
    const container = kind === 'xcode' ? project.container : pods ? proj?.replace('.xcodeproj', '.xcworkspace') : proj; if (!container) throw new Error('Falta a pasta ios com o projeto do Xcode.');
    const npm = kind !== 'react-native' ? null : names.includes('yarn.lock') ? 'yarn install --frozen-lockfile' : names.includes('package-lock.json') ? 'npm ci' : 'npm install';
    text = codemagic({ kind, id, container, scheme: scheme || container.replace(/\.xc\w+$/, ''), pods, npm });
  }
  await writeFile(out, text, { flag: 'wx' }).catch((e) => { throw e.code === 'EEXIST' ? new Error('O arquivo já existe.') : e; });
  return { path: FILE[who] };
}
export async function check(project) {
  if (service(project) !== 'eas') throw new Error('Ação desconhecida.');
  let j; try { j = JSON.parse((await readFile(path.join(project.dir, 'eas.json'), 'utf8')).replace(/^\uFEFF/, '')); } catch { throw new Error('Crie o eas.json antes de enviar.'); }
  if (!j.build?.production) throw new Error('O eas.json não tem o perfil "production".');
  return { git: await there(path.join(project.dir, '.git')) };
}
