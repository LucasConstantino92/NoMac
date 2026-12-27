#!/usr/bin/env python3
"""maps.py COPIA : troca, só na cópia do projeto, a parte iPhone do google_maps_flutter pela do NoMac (pasta maps).

Roda depois do "pub get". Não mexe no pacote baixado nem na pasta de quem usa.
"""
import glob, json, os, re, shutil, sys

W, AQUI = sys.argv[1], os.path.join(os.path.dirname(os.path.realpath(__file__)), 'maps')
ler = lambda p: open(p, encoding='utf-8').read()


def grava(p, t):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, 'w', encoding='utf-8', newline='\n') as f:
        f.write(t)


def pacote(nome):
    d = os.path.join(W, '.nomac/maps', nome)
    shutil.rmtree(d, ignore_errors=True)
    grava(f'{d}/pubspec.yaml', f'''name: {nome}
version: 0.0.1
environment:
  sdk: ^3.5.0
  flutter: ">=3.24.0"
dependencies:
  flutter:
    sdk: flutter
  google_maps_flutter_platform_interface: any
flutter:
  plugin:
    implements: google_maps_flutter
    platforms:
      ios:
        pluginClass: GoogleMapsPlugin
        dartPluginClass: GoogleMapsFlutterIOS
''')
    grava(f'{d}/lib/{nome}.dart', ler(f'{AQUI}/google_maps.dart'))
    s = f'{d}/ios/{nome}'
    grava(f'{s}/Package.swift', f'''// swift-tools-version: 5.9
import PackageDescription
let package = Package(name: "{nome}", platforms: [.iOS("13.0")],
  products: [.library(name: "{nome.replace('_', '-')}", targets: ["{nome}"])],
  dependencies: [.package(name: "FlutterFramework", path: "../FlutterFramework")],
  targets: [.target(name: "{nome}", dependencies: [.product(name: "FlutterFramework", package: "FlutterFramework")],
    cSettings: [.unsafeFlags(["-fobjc-arc"])], linkerSettings: [.linkedFramework("Foundation"), .linkedFramework("CoreLocation")])])
''')
    grava(f'{s}/Sources/{nome}/GoogleMapsPlugin.m', ler(f'{AQUI}/GoogleMapsPlugin.m'))
    grava(f'{s}/Sources/{nome}/include/GoogleMapsPlugin.h', '#import <Flutter/Flutter.h>\n@interface GoogleMapsPlugin : NSObject <FlutterPlugin>\n@end\n@interface FLTGoogleMapsPlugin : GoogleMapsPlugin\n@end\n')
    return d


def chave_do_google():
    """O AppDelegate entrega a chave ao SDK do Google; aqui a chamada continua, mas não faz nada."""
    for f in glob.glob(f'{W}/ios/Runner/**/*', recursive=True):
        if not f.endswith(('.swift', '.m', '.mm')):
            continue
        t = ler(f)
        if f.endswith('.swift'):
            n = re.sub(r'^[ \t]*import GoogleMaps[ \t]*$', 'fileprivate enum GMSServices { @discardableResult static func provideAPIKey(_ k: String) -> Bool { true } }', t, count=1, flags=re.M)
        else:
            n = re.sub(r'^[ \t]*(?:#import\s*[<"]GoogleMaps/GoogleMaps\.h[>"]|@import GoogleMaps;).*$', '#import <Foundation/Foundation.h>\n@interface GMSServices : NSObject\n+ (BOOL)provideAPIKey:(NSString *)k;\n@end\n@implementation GMSServices\n+ (BOOL)provideAPIKey:(NSString *)k { return YES; }\n@end', t, count=1, flags=re.M)
        if n != t:
            grava(f, n)


c = os.path.join(W, '.dart_tool/package_config.json')
conf = json.loads(ler(c))
achei = {p['name']: pacote(p['name']) for p in conf['packages'] if re.fullmatch(r'google_maps_flutter_ios(_sdk\d+)?', p['name'])}
if achei:
    for p in conf['packages']:
        if p['name'] in achei:
            p.update(rootUri='file://' + achei[p['name']], languageVersion='3.7')
    grava(c, json.dumps(conf, indent=2))
    l = os.path.join(W, '.flutter-plugins-dependencies')
    dep = json.loads(ler(l))
    for p in dep['plugins'].get('ios', []):
        if p['name'] in achei:
            p['path'] = achei[p['name']] + '/'
    grava(l, json.dumps(dep))
    chave_do_google()
