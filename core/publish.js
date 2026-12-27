import { createHash } from 'node:crypto';
import { open, readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { tree } from './files.js';

// O que falta para o app ser aceito na App Store. Só lê a pasta do projeto: não compila, não usa a internet e não muda nada.
// Níveis: falta (a Apple recusa ou o app fecha), rever (depende do caso), voce (só a pessoa pode fazer), ok.
const RULES = 'https://developer.apple.com/app-store/review/guidelines/', HELP = 'https://developer.apple.com/help/app-store-connect/', NEWS = 'https://developer.apple.com/news/upcoming-requirements/', PLIST = 'https://developer.apple.com/documentation/bundleresources/information-property-list/';
const LINKS = { privacidade: `${RULES}#5.1.1`, ia: `${RULES}#5.1.2`, login: `${RULES}#login-services`, compra: `${RULES}#in-app-purchase`, completo: `${RULES}#app-completeness`, minimo: `${RULES}#minimum-functionality`, novidades: NEWS, fotos: `${HELP}reference/screenshot-specifications/`,
  conta: 'https://developer.apple.com/programs/enroll/', motivo: 'https://developer.apple.com/documentation/bundleresources/privacy-manifest-files', plist: PLIST, expo: 'https://docs.expo.dev/submit/ios/', ajuda: HELP };
export const link = (id) => (Object.hasOwn(LINKS, id) ? LINKS[id] : null);

const CODE = /\.(swift|m|mm|[cm]?[jt]sx?|dart)$/, ALSO = /(^|\/)(\.env[\w.]*|[\w.-]*config\.json|Podfile)$/, TEST = /(^|\/)(__tests__|__mocks__|test|tests|integration_test|scripts|e2e|\w*Tests)\/|\.(test|spec)\.|_test\.dart$|\.config\.[cm]?[jt]s$/;
const DEFAULT_ICONS = new Set(['7770183009e914112de7d8ef1d235a6a30c5834424858e0d2f8253f6b8d31926', '119462bb78eb240a65c869fc067ee599639b3cb5a41953f25c07b17d2a8c7e0f']);
// chave do Info.plist: [nome para a pessoa, bibliotecas que pedem, código nativo que pede, ajuste do plugin do Expo]
export const ASKS = {
  NSCameraUsageDescription: ['câmera', /^(expo-camera|expo-image-picker|react-native-vision-camera|react-native-image-picker|image_picker|camera|mobile_scanner|qr_code_scanner)$/, /AVCaptureDevice|UIImagePickerController/, 'cameraPermission'],
  NSPhotoLibraryUsageDescription: ['fotos', /^(expo-image-picker|expo-media-library|@react-native-camera-roll\/camera-roll|image_picker|photo_manager)$/, /PHPhotoLibrary/, 'photosPermission'],
  NSLocationWhenInUseUsageDescription: ['localização', /^(expo-location|react-native-geolocation-service|@react-native-community\/geolocation|geolocator|location)$/, /CLLocationManager/, 'locationWhenInUsePermission'],
  NSMicrophoneUsageDescription: ['microfone', /^(expo-av|expo-audio|react-native-audio-recorder-player|record|flutter_sound|speech_to_text)$/, /AVAudioRecorder|requestRecordPermission/, 'microphonePermission'],
  NSFaceIDUsageDescription: ['Face ID', /^(expo-local-authentication|react-native-biometrics|react-native-keychain|local_auth)$/, /LAContext/, 'faceIDPermission'],
  NSContactsUsageDescription: ['contatos', /^(expo-contacts|react-native-contacts|flutter_contacts|contacts_service)$/, /CNContactStore/, 'contactsPermission'],
  NSCalendarsFullAccessUsageDescription: ['calendário', /^(expo-calendar|react-native-calendar-events|device_calendar)$/, /EKEventStore/, 'calendarPermission'],
  NSBluetoothAlwaysUsageDescription: ['Bluetooth', /^(react-native-ble-plx|react-native-ble-manager|flutter_blue_plus|flutter_reactive_ble)$/, /CBCentralManager/, 'bluetoothAlwaysPermission'],
  NSUserTrackingUsageDescription: ['rastreamento', /^(expo-tracking-transparency|react-native-tracking-transparency|app_tracking_transparency)$/, /ATTrackingManager/, 'userTrackingPermission'],
};
const SOCIAL = /^(@react-native-google-signin\/google-signin|google_sign_in|react-native-fbsdk-next|flutter_facebook_auth|firebase_ui_oauth_google)$/, SOCIAL_CODE = /GIDSignIn|providers\/(google|facebook)|provider:\s*['"](google|facebook)['"]|OAuthProvider\.(google|facebook)/;
const APPLE = /^(expo-apple-authentication|@invertase\/react-native-apple-authentication|sign_in_with_apple)$/, APPLE_CODE = /ASAuthorizationAppleID|SignInWithAppleButton|provider:\s*['"]apple['"]|OAuthProvider\.apple/;
const SIGNUP = /createUserWithEmail|createUserWithEmailAndPassword|\bsignUp(WithEmail)?\s*\(|Criar (uma )?conta|Create (an )?account|Crear (una )?cuenta/i, DELETE = /delete_?-?(my)?_?-?(account|user)|(account|user)\.delete\(|(excluir|apagar|deletar)( a| minha| sua)? conta|eliminar( mi| la| tu)? cuenta/i;
const SECRET = /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\bAKIA[0-9A-Z]{16}\b|\b[sr]k_live_[0-9A-Za-z]{16,}|\bsk-(?:ant|proj)-[\w-]{20,}|\bgh[pousr]_[0-9A-Za-z]{30,}|\bxox[bap]-[0-9A-Za-z-]{20,}/;
const LOCAL = /https?:\/\/(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)\b/, DEV = /__DEV__|kDebugMode|#if DEBUG/;
const REASON = /\bUserDefaults\b|systemUptime|mach_absolute_time|volumeAvailableCapacity|systemFreeSize|\.creationDate\b|\.modificationDate\b|activeInputModes/;

const text = (f) => readFile(f, 'utf8').catch(() => null);
export const plistValue = (xml, key) => { const m = new RegExp(`<key>${key}</key>\\s*(?:<string>([\\s\\S]*?)</string>|<(true|false)\\s*/>)`).exec(xml ?? ''); return m ? m[1] ?? m[2] === 'true' : undefined; };
const setting = (pbx, key) => /^"?([\s\S]*?)"?$/.exec(new RegExp(`\\b"?${key}"? = ("(?:[^"\\\\]|\\\\.)*"|[^;]+);`).exec(pbx ?? '')?.[1] ?? '')[1].replace(/\\(["\\])/g, '$1');

export async function native(dir, sub) {
  const root = path.join(dir, sub), proj = (await readdir(root).catch(() => [])).find((n) => n.endsWith('.xcodeproj') && n !== 'Pods.xcodeproj');
  if (!proj) return null;
  const whole = await text(path.join(root, proj, 'project.pbxproj')) ?? '';
  // só os ajustes do app: os testes têm identificador próprio
  const blocks = [...whole.matchAll(/buildSettings = \{([\s\S]*?)\n\t\t\t\};\n\t\t\tname = "?(\w+)/g)], app = blocks.filter(([, b]) => /PRODUCT_BUNDLE_IDENTIFIER/.test(b) && !/TEST_HOST|TEST_TARGET_NAME|BUNDLE_LOADER/.test(b));
  const pbx = (app.find((b) => b[2] === 'Release') ?? app[0])?.[1] ?? '', get = (k) => setting(pbx, k) || setting(whole, k);
  const rel = get('INFOPLIST_FILE').replace(/^\$\((SRCROOT|PROJECT_DIR)\)\//, ''), plist = rel ? await text(path.join(root, rel)) : null;
  const fill = (v) => (typeof v === 'string' ? v.replace(/\$[({](\w+)(?::\w+)?[)}]/g, (_, k) => (k === 'TARGET_NAME' ? proj.replace('.xcodeproj', '') : get(k))) : v);
  const info = (k) => fill(plistValue(plist, k) ?? (get(`INFOPLIST_KEY_${k}`) || undefined));
  return { file: rel && path.posix.join(sub, rel), id: fill(get('PRODUCT_BUNDLE_IDENTIFIER')), name: info('CFBundleDisplayName') || info('CFBundleName') || fill(get('PRODUCT_NAME')), version: info('CFBundleShortVersionString') || get('MARKETING_VERSION'), build: info('CFBundleVersion') || get('CURRENT_PROJECT_VERSION'),
    usage: Object.fromEntries(Object.keys(ASKS).map((k) => [k, info(k)])), encryption: [false, 'NO', true, 'YES'].includes(info('ITSAppUsesNonExemptEncryption')), open: /<key>NSAllowsArbitraryLoads<\/key>\s*<true/.test(plist ?? ''), min: parseFloat(get('IPHONEOS_DEPLOYMENT_TARGET')) || null, ipad: /2/.test(get('TARGETED_DEVICE_FAMILY')) };
}
export async function expoFacts(dir, files) {
  const raw = await text(path.join(dir, 'app.json')); let app = {};
  try { const j = JSON.parse((raw ?? '{}').replace(/^\uFEFF/, '')); app = j.expo ?? j; } catch { throw new Error('O app.json desta pasta não é um JSON válido.'); }
  const ios = app.ios ?? {}, plist = ios.infoPlist ?? {}, plugins = Object.assign({}, ...(app.plugins ?? []).filter(Array.isArray).map(([, o]) => o));
  return { expo: true, file: raw && 'app.json', dynamic: files.find((f) => /^app\.config\.[cm]?[jt]s$/.test(f)), id: ios.bundleIdentifier, name: app.name, version: ios.version ?? app.version, build: ios.buildNumber,
    usage: Object.fromEntries(Object.entries(ASKS).map(([k, a]) => [k, plist[k] ?? (typeof plugins[a[3]] === 'string' ? plugins[a[3]] : undefined)])), encryption: ios.config?.usesNonExemptEncryption !== undefined || plist.ITSAppUsesNonExemptEncryption !== undefined,
    open: plist.NSAppTransportSecurity?.NSAllowsArbitraryLoads === true, ipad: !!ios.supportsTablet, icon: typeof ios.icon === 'string' ? ios.icon : ios.icon?.light ?? app.icon };
}
export async function png(file) {
  const f = await open(file).catch(() => null); if (!f) return null;
  try {
    const b = Buffer.alloc(33); await f.read(b, 0, 33, 0);
    return b.toString('latin1', 1, 4) === 'PNG' ? { w: b.readUInt32BE(16), h: b.readUInt32BE(20), alpha: b[25] === 4 || b[25] === 6 } : { other: true };
  } finally { await f.close(); }
}
export async function iconOf(dir, f, files) {
  if (f.expo) return f.icon ? path.join(dir, f.icon) : null;
  for (const set of files.filter((x) => x.endsWith('.xcassets') && !/Tests?\//.test(x))) {
    const at = path.join(dir, set, 'AppIcon.appiconset'); let j; try { j = JSON.parse(await readFile(path.join(at, 'Contents.json'), 'utf8')); } catch { continue; }
    const img = j.images?.find((i) => i.filename && /^1024x1024$/.test(i.size) && !i.appearances) ?? j.images?.find((i) => i.filename && i.idiom === 'ios-marketing');
    return img ? path.join(at, img.filename) : null;
  }
  return null;
}
async function dependencies(dir) {
  const out = new Set(), pkg = await text(path.join(dir, 'package.json')), pub = await text(path.join(dir, 'pubspec.yaml'));
  try { Object.keys(JSON.parse((pkg ?? '{}').replace(/^\uFEFF/, '')).dependencies ?? {}).forEach((d) => out.add(d)); } catch { /* o projeto abriu, então só falta aqui o que não dá para ler */ }
  for (const m of (/^dependencies:\s*\n((?:[ \t#].*\n|\s*\n)*)/m.exec(`${pub ?? ''}\n`)?.[1] ?? '').matchAll(/^ {2}(\w+):/gm)) out.add(m[1]);
  return out;
}

export async function review(project, { problems = [], layout = [] } = {}) {
  const { dir, kind } = project, t0 = Date.now(), items = [...layout], add = (level, id, title, why, more = {}) => items.push({ level, id, title: [title].flat(), why: [why].flat(), ...more });
  const flat = (l) => l.flatMap((i) => (i.children ? flat(i.children) : [i.path])), files = flat(await tree(dir));
  const f = (kind === 'expo' && !files.some((x) => /^ios\/[^/]+\.xcodeproj$/.test(x)) ? await expoFacts(dir, files) : await native(dir, kind === 'xcode' ? '' : 'ios')) ?? { usage: {}, missing: true };
  const deps = await dependencies(dir);
  if (kind === 'flutter') { const [, v, b] = /^version:\s*([\d.]+)(?:\+(\d+))?/m.exec(await text(path.join(dir, 'pubspec.yaml')) ?? '') ?? []; f.version = v; f.build = b ?? '1'; }

  // Uma leitura só do código, para tudo o que depende dele.
  const seen = { asks: {}, count: 0 }, first = (k, file, line) => { seen[k] ??= { file, line }; };
  for (const p of files.filter((x) => (CODE.test(x) || ALSO.test(x)) && !TEST.test(x) && !/^(dist|coverage|web|android|macos|windows|linux)\//.test(x))) {
    const full = path.join(dir, p), info = await stat(full).catch(() => null);
    if (!info || info.size > 1_000_000) continue;
    const src = await readFile(full, 'utf8'), at = (re, k, skip) => { if (!seen[k] && re.test(src)) { const lines = src.split(/\r?\n/), i = lines.findIndex((l) => re.test(l) && !(skip && (skip.test(l) || /^\s*(\/\/|\*|#)/.test(l)))); if (i >= 0) first(k, p, i + 1); } };
    at(SECRET, 'secret');
    if (!CODE.test(p)) continue;
    seen.count += 1;
    at(LOCAL, 'local', DEV); at(/lorem ipsum/i, 'lorem'); at(SOCIAL_CODE, 'social'); at(APPLE_CODE, 'apple'); at(SIGNUP, 'signup'); at(DELETE, 'delete'); at(/api\.openai\.com|api\.anthropic\.com|generativelanguage\.googleapis\.com/, 'ai');
    if (/\.(swift|m|mm)$/.test(p)) { at(REASON, 'reason'); for (const [k, a] of Object.entries(ASKS)) if (!seen.asks[k] && a[2].test(src)) seen.asks[k] = p; }
  }
  const has = (re) => [...deps].find((d) => re.test(d));

  const errors = problems.filter((p) => p.kind === 'error').length;
  if (errors) add('falta', 'erros', errors === 1 ? 'O app tem 1 erro' : ['O app tem {0} erros', errors], 'Com erro ele não compila. Veja a lista em Problemas.');
  if (f.missing) add('falta', 'ios', 'O projeto não tem a parte do iPhone', 'Falta a pasta ios com o projeto do Xcode.');
  if (f.dynamic) add('rever', 'dinamico', ['Parte dos ajustes vem de {0}', f.dynamic], 'Esse arquivo é um programa, e o NoMac não executa ele aqui. O que estiver só nele pode aparecer como falta nesta lista.', { file: f.dynamic });

  const file = f.file || undefined;
  if (!f.missing) {
    if (!f.id) add('falta', 'id', 'Falta o identificador do app', 'É o nome único do app na Apple, como br.com.suaempresa.app.', { file, fix: true });
    else if (/^(com|org)\.example\b|^com\.anonymous\b|^org\.reactjs\b/.test(f.id)) add('falta', 'id', ['O identificador ainda é o de exemplo: {0}', f.id], 'A Apple não aceita. Use o da sua empresa, como br.com.suaempresa.app. Depois de publicar, ele não muda mais.', { file, fix: true });
    else if (!/^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/.test(f.id)) add('falta', 'id', ['O identificador tem algo que a Apple não aceita: {0}', f.id], 'Use só letras, números, hífen e ponto.', { file, fix: true });
    else add('ok', 'id', ['Identificador: {0}', f.id], '');

    if (!f.name) add('falta', 'nome', 'Falta o nome do app', 'É o que aparece embaixo do ícone.', { file, fix: true });
    else if (f.name.length > 30) add('rever', 'nome', 'O nome tem mais de 30 letras', 'Na App Store o limite é 30.', { file });
    else add('ok', 'nome', ['Nome: {0}', f.name], '');
    if (!/^\d+(\.\d+){0,2}$/.test(f.version ?? '')) add('falta', 'versao', 'Falta a versão do app', 'Use números, como 1.0.0.', { file, fix: true }); else add('ok', 'versao', ['Versão {0}', f.version], '');
    if (f.min && f.min < 13) add('falta', 'minimo', ['O app aceita iOS {0}, e a Apple exige 13 ou mais', f.min], 'Desde setembro de 2026, a versão mínima do app precisa ser iOS 13 ou mais nova.', { fix: true, link: 'novidades' });

    const icon = await iconOf(dir, f, files), image = icon && await png(icon), composer = files.some((x) => /\.icon\/icon\.json$/.test(x)) || /\.icon$/.test(icon ?? ''), here = icon && path.relative(dir, icon).replaceAll('\\', '/');
    if (composer) add('ok', 'icone', 'Ícone do app', '');
    else if (!image) add('falta', 'icone', 'Falta o ícone do app', 'A Apple pede uma imagem PNG quadrada de 1024 por 1024.', { file });
    else if (DEFAULT_ICONS.has(createHash('sha256').update(await readFile(icon)).digest('hex'))) add('falta', 'icone', 'O ícone ainda é o de exemplo', 'Troque pelo do seu app: um PNG de 1024 por 1024.', { where: here });
    else if (image.other || image.w !== image.h || image.w < 1024 || (!f.expo && image.w !== 1024)) add('falta', 'icone', 'O ícone não está no tamanho certo', image.other ? 'Ele precisa ser um PNG de 1024 por 1024.' : ['Ele tem {0} por {1}. A Apple pede um PNG de 1024 por 1024.', image.w, image.h], { where: here });
    else if (image.alpha && !f.expo) add('falta', 'icone', 'O ícone tem fundo transparente', 'A Apple recusa. Salve de novo sem transparência.', { where: here });
    else add('ok', 'icone', 'Ícone do app', '');

    for (const [key, [label, lib, , plugin]] of Object.entries(ASKS)) {
      const by = has(lib) ?? seen.asks[key], says = String(f.usage[key] ?? '').trim();
      if (!by) continue;
      if (says.length >= 12) add('ok', key, ['Explica por que usa: {0}', [label]], '');
      else if (f.expo && has(lib)) add('rever', key, ['Falta explicar por que o app usa: {0}', [label]], ['Sem isso, o iPhone mostra um texto genérico em inglês, e a Apple costuma recusar. Quem pede: {0}.', by], { file, fix: true, link: 'privacidade', key: `${key} / ${plugin}` });
      else add('falta', key, ['Falta explicar por que o app usa: {0}', [label]], ['Sem esse texto o app fecha sozinho ao pedir a permissão. Quem pede: {0}.', by], { file, fix: true, link: 'privacidade', key });
    }
    if (!f.encryption) add('rever', 'criptografia', 'Falta responder sobre criptografia', 'A Apple pergunta a cada envio. Se o app só usa internet segura (https), a resposta costuma ser "não": dá para deixar gravada.', { file, link: 'plist', fix: true, key: 'ITSAppUsesNonExemptEncryption' });
    if (f.open) add('rever', 'http', 'O app aceita conexões sem segurança', 'A opção NSAllowsArbitraryLoads está ligada. A Apple pede uma justificativa.', { file, fix: true });
    if (!f.expo && seen.reason && !files.some((x) => /PrivacyInfo\.xcprivacy$/.test(x))) add('falta', 'motivos', 'Falta o arquivo de privacidade (PrivacyInfo.xcprivacy)', 'O código usa um recurso do iOS que exige declarar o motivo. Sem isso, o envio é recusado.', { ...seen.reason, fix: true, link: 'motivo' });
  }
  if (seen.secret) add('falta', 'segredo', 'Há uma chave secreta dentro do app', 'Qualquer pessoa que baixar o app consegue ler. Tire do código e troque a chave por uma nova.', { ...seen.secret, fix: true });
  if (seen.local) add('rever', 'local', 'O app aponta para um endereço que só existe na sua rede', 'Na Apple e nos clientes ele não vai conectar.', { ...seen.local, fix: true, link: 'completo' });
  if (seen.lorem) add('rever', 'lorem', 'Sobrou texto de exemplo no app', 'A Apple recusa app com texto provisório.', { ...seen.lorem, fix: true, link: 'completo' });
  const social = has(SOCIAL);
  if ((social || seen.social) && !has(APPLE) && !seen.apple) add('rever', 'apple', 'Tem login com Google ou Facebook, mas não com a Apple', 'Quando ele é o login principal, a Apple pede também uma opção que proteja os dados, como Entrar com a Apple.', { ...seen.social, fix: true, link: 'login' });
  if (seen.signup && !seen.delete) add('rever', 'excluir', 'Não encontrei como a pessoa exclui a conta', 'Se o app cria conta, também precisa permitir excluir a conta dentro dele.', { ...seen.signup, fix: true, link: 'privacidade' });
  if (has(/^(@stripe\/stripe-react-native|flutter_stripe|react-native-paypal.*)$/)) add('rever', 'compra', 'O app cobra por fora da Apple', 'Pode para produtos e serviços do mundo real. Conteúdo digital precisa da compra da Apple.', { link: 'compra' });
  if (seen.ai || has(/^(openai|@anthropic-ai\/sdk|@google\/genai|@google\/generative-ai|google_generative_ai|dart_openai)$/)) add('rever', 'ia', 'O app manda dados para uma IA', 'Avise a pessoa e peça permissão antes de mandar dados pessoais.', { ...seen.ai, link: 'ia' });
  if (has(/^(react-native-webview|webview_flutter|flutter_inappwebview)$/) && seen.count < 6) add('rever', 'site', 'O app parece ser só um site dentro de uma janela', 'A Apple recusa quando o app não faz mais do que o site.', { link: 'minimo' });

  add('voce', 'conta', 'Conta paga no Apple Developer Program', 'Sem ela não dá para enviar o app. A inscrição é feita no site da Apple.', { link: 'conta' });
  add('voce', 'politica', 'Página de política de privacidade', 'O endereço dela vai na App Store e também dentro do app.', { link: 'privacidade' });
  add('voce', 'fotos', f.ipad ? 'Fotos do app para iPhone e para iPad' : 'Fotos do app', f.ipad ? 'As do iPhone 17 Pro você tira aqui, no botão Foto, já no tamanho aceito. O app também está marcado para iPad, então faltam as do iPad de 13 polegadas.' : 'Com o iPhone 17 Pro, o botão Foto do NoMac já salva no tamanho aceito.', { link: 'fotos' });
  add('voce', 'ficha', 'Ficha na App Store: descrição, idade e dados coletados', seen.signup || social || seen.social ? 'O app tem login: mande também um usuário e uma senha de teste para quem vai avaliar.' : 'São perguntas respondidas no site App Store Connect.', { link: 'ajuda' });
  add('voce', 'envio', 'Gerar a versão final e enviar', kind === 'expo' ? 'A Apple só aceita versão gerada no Xcode 26 ou mais novo, que só roda em Mac. O NoMac não gera essa versão. No Expo, o serviço EAS gera e envia pelo Windows: eas build e depois eas submit.'
    : 'A Apple só aceita versão gerada no Xcode 26 ou mais novo, que só roda em Mac. O NoMac não gera essa versão: aqui você precisa de um Mac ou de um serviço que compile em um.', { link: kind === 'expo' ? 'expo' : 'novidades' });
  const order = ['falta', 'rever', 'voce', 'ok'];
  return { items: items.sort((a, b) => order.indexOf(a.level) - order.indexOf(b.level)), ms: Date.now() - t0 };
}
