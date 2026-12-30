#!/usr/bin/env python3
"""plan.py PASTA_DO_CACHE SWIFT [opções do isim build] : descobre como cada arquivo Swift do projeto é compilado.

Roda o compile_app.py do NoMac (o isim build com as nossas peças), mas troca a compilação do app por uma anotação:
o que o app usa (pacotes, frameworks) é compilado de verdade; o app só vira uma linha em compile_commands.json.
"""
import json, os, sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import compile_app  # noqa: E402  (as mesmas peças e os mesmos ajustes de quando o app é compilado)

cache, tc = sys.argv[1], sys.argv[2]
BIN = str(compile_app.exe.parent)
RAIZ = os.path.dirname(BIN)
SDK = os.path.join(RAIZ, 'sdk')
de_verdade = compile_app.run_compiler

# as mesmas opções que o "isim swiftc" acrescenta
FIXAS = ['-target', f"x86_64-apple-ios{os.environ.get('ISIM_MIN_IOS', '17.0')}-simulator", '-sdk', SDK, '-resource-dir', os.path.join(RAIZ, 'swift', 'resource'),
         '-plugin-path', os.path.join(RAIZ, 'swift', 'host', 'plugins'), '-runtime-compatibility-version', 'none', '-Xfrontend', '-enable-cross-import-overlays']
SAIDAS = {'-o', '-emit-module-path', '-emit-objc-header-path', '-emit-dependencies-path'}
entradas = []


def anota(cmd):
    if len(cmd) < 2 or cmd[1] != 'swiftc' or 'SWIFT_PACKAGE' in cmd or not any(str(c).endswith('.swift') for c in cmd):      # bibliotecas não são arquivos do projeto
        return de_verdade(cmd)
    args, pula = [], False
    for a in cmd[2:]:
        if pula or a in SAIDAS:
            pula = not pula
        elif a not in ('-c', '-wmo', '-emit-module', '-O', '-Osize'):
            args.append(a)
    arquivos = [os.path.abspath(a) for a in args if a.endswith('.swift') and os.path.isfile(a)]
    if compile_app.PECAS:
        args += compile_app.extras.sinais(compile_app.PECAS, arquivos)
    args = [os.path.abspath(a) if a.endswith('.swift') and os.path.isfile(a) else a for a in args]
    for f in arquivos:
        entradas.append({'directory': os.getcwd(), 'file': f, 'arguments': [os.path.join(tc, 'bin', 'swiftc'), *FIXAS, *args, '-index-store-path', os.path.join(cache, 'usos')]})
    if '-emit-module' in cmd or not entradas:
        return de_verdade(cmd)          # um framework: outros alvos importam este módulo
    raise SystemExit(0)                 # o app: já se sabe o que era preciso


compile_app.b.run_compiler = anota
sys.argv = [os.path.join(BIN, 'isim-build.py'), *sys.argv[3:], '-skip-script-phases', '-o', os.path.join(cache, 'saida')]
try:
    compile_app.b.main()
except SystemExit as e:
    if e.code and not entradas:
        raise
os.makedirs(cache, exist_ok=True)
novo, alvo = json.dumps(entradas), os.path.join(cache, 'compile_commands.json')
if not os.path.exists(alvo) or open(alvo).read() != novo:
    open(alvo, 'w').write(novo)
for e in entradas:
    print('ARQUIVO:' + e['file'])
