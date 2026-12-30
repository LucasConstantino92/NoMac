#!/usr/bin/env python3
"""prepare.py COPIA PASTA_FLUTTER [plugin fora...] : deixa a parte iOS da cópia de um projeto Flutter pronta para o motor.

Faz o que a ferramenta do Flutter só faz no Mac: reúne os plugins em um pacote Swift e escreve as configurações.
Mostra "fora: NOME motivo" para cada plugin que não dá para usar aqui.
"""
import glob, json, os, re, shutil, sys

W, NF, FORA = sys.argv[1], sys.argv[2], set(sys.argv[3:])
IOS, PAC = os.path.join(W, 'ios'), os.path.join(W, 'ios/Flutter/ephemeral/Packages')
ler = lambda p: open(p, encoding='utf-8').read()


def grava(p, t):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, 'w', encoding='utf-8', newline='\n') as f:
        f.write(t)


def deixa_de_fora(nome, motivo):
    FORA.add(nome)
    print(f'fora: {nome} {motivo}')


def fontes(d):
    return [os.path.join(r, f) for r, _, fs in os.walk(d) for f in fs if f.endswith(('.swift', '.m', '.mm', '.c', '.cc', '.cpp'))]


# Trechos de plugins conhecidos, só na cópia: o que o motor escreve de outro jeito.
TRECHOS = {
    'AppSettingsPlugin.swift': [(r'\bUIApplicationOpenNotificationSettingsURLString\b', 'UIApplication.openNotificationSettingsURLString')],
    'CLGeocoderProxyApiDelegate.swift': [(r'\.geocodePostalAddress\(postalAddress, preferredLocale', '.geocodeAddressString([postalAddress.street, postalAddress.city, postalAddress.state, postalAddress.postalCode, postalAddress.country].filter { !$0.isEmpty }.joined(separator: ", "), in: nil, preferredLocale')],
    # O motor entrega este erro como uma lista de valores, sem o tipo de fora.
    'FirebaseInstallationsPlugin.swift': [(r'InstallationsErrorCode\(\s*InstallationsErrorCode\s*\.Code\(rawValue: Int\(code\)\) \?\? InstallationsErrorCode\.unknown\s*\)', 'InstallationsErrorCode(rawValue: Int(code)) ?? InstallationsErrorCode.unknown')],
    'FirebaseAppCheckPlugin.swift': [(r'AppCheckErrorCode\.Code\(rawValue:', 'AppCheckErrorCode(rawValue:')],
    'GoogleSignInPlugin.swift': [(r'\bGIDSignInError\.', 'GIDSignInErrorCode.')],
    'ImageDataRequesting.swift': [(r'(?<!\.)\bCGImagePropertyOrientation\b', 'Photos.CGImagePropertyOrientation')],
    'ImagePickerPhotoAssetUtil.swift': [(r'\[(kCGImagePropertyGIF\w+)\]', r'[\1 as String]')],
    'ImagePickerPlugin.swift': [(r'previousKeyWindow\?\.makeKey\(\)', 'previousKeyWindow?.makeKeyAndVisible()')],
    # O nome CVPixelBuffer existe duas vezes aqui, no motor e no Flutter. É o mesmo objeto.
    'SwiftPdfxPlugin.swift': [(r'^import CoreGraphics$', 'import CoreGraphics\nimport CoreVideo'), (r'(var pixBuf ?: )CVPixelBuffer', r'\1CoreVideo.CVPixelBuffer'), (r'-> Unmanaged<CVPixelBuffer>', '-> Unmanaged<Flutter.CVPixelBuffer>'),
                              (r'Unmanaged<CVPixelBuffer>\.passRetained\(pixBuf!\)', 'Unmanaged<Flutter.CVPixelBuffer>.fromOpaque(Unmanaged.passRetained(pixBuf!).toOpaque())')],
}


def ajusta_swift(raiz):
    """Só na cópia: marca como @MainActor as classes que na Apple já são por causa do delegate."""
    for f in fontes(raiz):
        if f.endswith('.swift') and os.path.basename(f) != 'Package.swift':
            t = ler(f)
            n = re.sub(r'(?<!@MainActor\n)^((?:(?:public|final|open|internal|private|fileprivate) )*class \w+\s*:[^{]*\b(?:(?:SF|UI|PH|WK|MF|SK|AS)\w*(?:Delegate|DataSource|Providing)|FlutterPlugin)\b)', r'@MainActor \1', t, flags=re.M)
            for de, para in TRECHOS.get(os.path.basename(f), []):
                n = re.sub(de, para, n, flags=re.M)
            if re.search(r'\bfunc dealloc\(\)', n):      # sensors_plus: no motor este nome é o do fim do objeto
                n = re.sub(r'\bdealloc\(\)', 'nomacFim()', re.sub(r'\bfunc dealloc\(\)', '@MainActor func dealloc()', n))
            if n != t:
                grava(f, n)


def ajustes_c(pasta):
    """O SwiftPM da Apple compila Objective-C com ARC; o do motor não. Liga só em quem não compila sem ele, porque o ARC também recusa chamadas que o SDK daqui não conhece."""
    objc = [f for f in fontes(pasta) if f.endswith(('.m', '.mm'))]
    if not objc:
        return ''
    arc = any('__weak' in ler(f) for f in objc)
    for f in fontes(pasta):      # o que a localização da Apple tem e a do motor não; a posição daqui é sempre simulada
        t = ler(f)
        n = re.sub(r'@\(\w+\.sourceInformation\.isSimulatedBySoftware\)', '@YES', t).replace('CLActivityTypeMaritime', '((CLActivityType)6)') if f.endswith(('.m', '.mm')) else t
        if n != t:
            grava(f, n)
    # O Xcode junta sozinho os frameworks citados no código; aqui é preciso dizer quais são.
    usa = sorted({x for f in fontes(pasta) + [os.path.join(r, h) for r, _, fs in os.walk(pasta) for h in fs if h.endswith('.h')] for x in re.findall(r'^\s*[#@]import\s+[<"]?(\w+)(?:/\w+\.h[>"]|;)', ler(f), re.M)
                  if glob.glob(os.path.expanduser(f'~/.local/lib/isim/*/sdk/System/Library/Frameworks/{x}.framework'))})
    return ('\nfor t in package.targets where t.type == .regular { ' + ('t.cSettings = (t.cSettings ?? []) + [.unsafeFlags(["-fobjc-arc"])]; ' if arc else '') +
            't.linkerSettings = (t.linkerSettings ?? []) + [' + ', '.join(f'.linkedFramework("{x}")' for x in usa) + '] }\n')


def escreve_pacote(nome, destino, swift):
    grava(os.path.join(destino, 'Package.swift'), f'''// swift-tools-version: 5.9
import PackageDescription
let package = Package(name: "{nome}", platforms: [.iOS("13.0")],
  products: [.library(name: "{nome.replace('_', '-')}", targets: ["{nome}"])],
  dependencies: [.package(name: "FlutterFramework", path: "../FlutterFramework")],
  targets: [.target(name: "{nome}", dependencies: [.product(name: "FlutterFramework", package: "FlutterFramework")]{'' if swift else ', publicHeadersPath: "."'})])
''' + ajustes_c(destino))
    ajusta_swift(destino)
    return nome.replace('_', '-')


def pacote_do_plugin(nome, raiz, destino):
    """Copia o plugin como pacote Swift; se ele só tiver a receita antiga (podspec), escreve o pacote."""
    nossa = os.path.join(os.path.dirname(os.path.abspath(__file__)), {'sentry_flutter': 'sentry'}.get(nome, '/'))
    if nossa != '/':      # plugins com a parte iOS escrita por nós
        shutil.copytree(nossa, os.path.join(destino, 'Sources', nome))
        return escreve_pacote(nome, destino, True)
    for sub in ('ios', 'darwin'):
        d = os.path.join(raiz, sub, nome)
        if os.path.isfile(os.path.join(d, 'Package.swift')):
            shutil.copytree(d, destino)
            m = os.path.join(destino, 'Package.swift')
            t = ler(m)
            if 'FlutterFramework' not in t:
                t += ('\npackage.dependencies.append(.package(name: "FlutterFramework", path: "../FlutterFramework"))\n'
                      'for t in package.targets where t.type == .regular { t.dependencies.append(.product(name: "FlutterFramework", package: "FlutterFramework")) }\n')
            grava(m, t + ajustes_c(destino))
            ajusta_swift(destino)
            return (re.search(r'\.library\(\s*name:\s*"([^"]+)"', t) or [0, nome.replace('_', '-')])[1]
        spec = os.path.join(raiz, sub, nome + '.podspec')
        classes = os.path.join(raiz, sub, 'Classes')
        if os.path.isfile(spec) and os.path.isdir(classes):
            deps = [x for x in re.findall(r'\.dependency\s*\(?\s*[\'"]([^\'"]+)', ler(spec)) if x not in ('Flutter', 'FlutterMacOS')]
            if deps:
                return deixa_de_fora(nome, 'usa ' + ', '.join(deps))
            swift = [f.endswith('.swift') for f in fontes(classes)]
            if any(swift) and not all(swift):      # o pacote Swift não mistura; o plugin em Swift puro ainda traz às vezes só a ponte antiga
                pontes = [f for f in fontes(classes) if not f.endswith('.swift')]
                if len(pontes) > 1 or 'registerWithRegistrar' not in ler(pontes[0]):
                    return deixa_de_fora(nome, 'mistura Swift e Objective-C')
            shutil.copytree(classes, os.path.join(destino, 'Sources', nome), ignore=(lambda d, fs: [f for f in fs if f.endswith(('.m', '.h'))]) if any(swift) else None)
            return escreve_pacote(nome, destino, any(swift))
    deixa_de_fora(nome, 'não tem parte iOS que eu conheça')


def plugins():
    shutil.rmtree(PAC, ignore_errors=True)
    ff = os.path.join(PAC, '.packages/FlutterFramework')
    os.makedirs(ff)
    os.symlink(os.path.join(NF, 'ios/Flutter.xcframework'), os.path.join(ff, 'Flutter.xcframework'))
    grava(os.path.join(ff, 'Package.swift'), '''// swift-tools-version: 5.9
import PackageDescription
let package = Package(name: "FlutterFramework", products: [.library(name: "FlutterFramework", targets: ["Flutter"])],
  targets: [.binaryTarget(name: "Flutter", path: "Flutter.xcframework")])
''')
    try:
        lista = json.loads(ler(os.path.join(W, '.flutter-plugins-dependencies')))['plugins']['ios']
    except (OSError, KeyError, ValueError):
        lista = []
    usados = {}
    for p in lista:
        if p.get('native_build', True) and p['name'] not in FORA:
            produto = pacote_do_plugin(p['name'], p['path'], os.path.join(PAC, '.packages', p['name']))
            if produto:
                usados[p['name']] = produto
    deps = ''.join(f'    .package(name: "{n}", path: "../.packages/{n}"),\n' for n in ['FlutterFramework', *usados])
    alvos = ''.join(f'      .product(name: "{p}", package: "{n}"),\n' for n, p in {'FlutterFramework': 'FlutterFramework', **usados}.items())
    g = os.path.join(PAC, 'FlutterGeneratedPluginSwiftPackage')
    grava(os.path.join(g, 'Package.swift'), f'''// swift-tools-version: 5.9
import PackageDescription
let package = Package(name: "FlutterGeneratedPluginSwiftPackage", platforms: [.iOS("15.0")],
  products: [.library(name: "FlutterGeneratedPluginSwiftPackage", type: .static, targets: ["FlutterGeneratedPluginSwiftPackage"])],
  dependencies: [
{deps}  ],
  targets: [.target(name: "FlutterGeneratedPluginSwiftPackage", dependencies: [
{alvos}  ])])
''')
    grava(os.path.join(g, 'Sources/FlutterGeneratedPluginSwiftPackage/Vazio.swift'), 'public let nomacPlugins = true\n')


def registro():
    """Reescreve a lista de plugins procurando cada classe pelo nome, e acrescenta a ligação com o motor."""
    p = os.path.join(IOS, 'Runner/GeneratedPluginRegistrant.m')
    t = ler(p) if os.path.isfile(p) else ''
    pares = re.findall(r'#import <(\w+)/(\w+)\.h>', t) or re.findall(r'nomacPlugin\(registry, @"(\w+)", @"(\w+)"\)', t)
    linhas = ''.join(f'  nomacPlugin(registry, @"{m}", @"{c}");\n' for m, c in pares)
    grava(p, '''// Escrito pelo NoMac.
#import "GeneratedPluginRegistrant.h"
#include <dlfcn.h>
static void nomacPlugin(NSObject<FlutterPluginRegistry> *r, NSString *modulo, NSString *nome) {
  Class c = NSClassFromString(nome) ?: NSClassFromString([NSString stringWithFormat:@"%@.%@", modulo, nome]);
  if (c) [c registerWithRegistrar:[r registrarForPlugin:nome]];
}
@implementation GeneratedPluginRegistrant
+ (void)registerWithRegistry:(NSObject<FlutterPluginRegistry> *)registry {
''' + linhas + '''}
@end
// ajustes que precisam rodar antes do app começar
__attribute__((constructor)) static void nomacLiga(void) { void (*f)(void) = (void (*)(void))dlsym(RTLD_DEFAULT, "NoMacFlutterLiga"); if (f) f(); }
''')
    h = os.path.join(IOS, 'Runner/GeneratedPluginRegistrant.h')
    if not os.path.isfile(h):
        grava(h, '#import <Flutter/Flutter.h>\n@interface GeneratedPluginRegistrant : NSObject\n+ (void)registerWithRegistry:(NSObject<FlutterPluginRegistry>*)registry;\n@end\n')


def projeto():
    p = os.path.join(IOS, 'Runner.xcodeproj/project.pbxproj')
    t = ler(p)
    t = re.sub(r'shellScript = "(?:[^"\\]|\\.)*(?:xcode_backend|Podfile|Pods-)(?:[^"\\]|\\.)*";', 'shellScript = "true";', t)
    t = re.sub(r'^.*Pods_\w+\.framework.*\n', '', t, flags=re.M)
    if 'XCLocalSwiftPackageReference' not in t:      # projetos antigos: mesma mudança que o Flutter faz sozinho no Mac
        B, R, P, N = 'A0A0A0A00000000000000001', 'A0A0A0A00000000000000002', 'A0A0A0A00000000000000003', 'FlutterGeneratedPluginSwiftPackage'
        alvo = re.search(r'^\t\t(\w+) /\* Runner \*/ = \{\n\t\t\tisa = PBXNativeTarget;.*?^\t\t\};', t, re.M | re.S)
        fw = re.search(r'(\w+) /\* Frameworks \*/', alvo[0])[1]
        novo = alvo[0].replace('\t\t\tproductName =', f'\t\t\tpackageProductDependencies = (\n\t\t\t\t{P} /* {N} */,\n\t\t\t);\n\t\t\tproductName =', 1)
        t = t.replace(alvo[0], novo)
        t = t.replace('/* End PBXBuildFile section */', f'\t\t{B} /* {N} in Frameworks */ = {{isa = PBXBuildFile; productRef = {P} /* {N} */; }};\n/* End PBXBuildFile section */', 1)
        t = re.sub(r'(\t\t%s /\* Frameworks \*/ = \{.*?files = \(\n)' % fw, lambda m: m[1] + f'\t\t\t\t{B} /* {N} in Frameworks */,\n', t, count=1, flags=re.S)
        t = re.sub(r'(isa = PBXProject;.*?)(\t\t\tproductRefGroup)', lambda m: m[1] + f'\t\t\tpackageReferences = (\n\t\t\t\t{R} /* {N} */,\n\t\t\t);\n' + m[2], t, count=1, flags=re.S)
        t = re.sub(r'\n\t\};\n\trootObject', lambda m: f'\n\t\t{R} /* {N} */ = {{\n\t\t\tisa = XCLocalSwiftPackageReference;\n\t\t\trelativePath = Flutter/ephemeral/Packages/{N};\n\t\t}};\n'
                   f'\t\t{P} /* {N} */ = {{\n\t\t\tisa = XCSwiftPackageProductDependency;\n\t\t\tproductName = {N};\n\t\t}};' + m[0], t, count=1)
    grava(p, t)
    v = re.search(r'^version:\s*[\'"]?([\d.]+)(?:\+(\w+))?', ler(os.path.join(W, 'pubspec.yaml')), re.M)
    grava(os.path.join(IOS, 'Flutter/Generated.xcconfig'), f'FLUTTER_ROOT={NF}/flutter\nFLUTTER_APPLICATION_PATH={W}\nFLUTTER_TARGET=lib/main.dart\nFLUTTER_BUILD_DIR=build\n'
          f'FLUTTER_BUILD_NAME={v[1] if v else "1.0.0"}\nFLUTTER_BUILD_NUMBER={v[2] if v and v[2] else 1}\nPACKAGE_CONFIG=.dart_tool/package_config.json\n')
    for n in ('Debug', 'Release'):
        c = os.path.join(IOS, f'Flutter/{n}.xcconfig')
        linhas = [l for l in (ler(c) if os.path.isfile(c) else '').splitlines() if 'Pods/' not in l]
        grava(c, '\n'.join(linhas or ['#include "Generated.xcconfig"']) + '\n')


plugins()
registro()
projeto()
