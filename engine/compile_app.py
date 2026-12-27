#!/usr/bin/env python3
"""isim build com o que pacotes Swift de terceiros pedem e o motor ainda não faz.
compile_app.py ARGUMENTOS DO isim build
compile_app.py --testes ARGUMENTOS DO isim test"""
import importlib.util
import io
import json
import os
import re
import shutil
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

exe = Path(shutil.which('isim') or sys.exit('isim build: error: motor não encontrado')).resolve()
sys.path.insert(0, str(exe.parent))
spec = importlib.util.spec_from_file_location('isim_build', exe.parent / 'isim-build.py')
b = importlib.util.module_from_spec(spec)
spec.loader.exec_module(b)
sys.path.insert(0, str(Path(__file__).resolve().parent / 'extras'))
import extras  # noqa: E402
compiler, resource, dump = b.run_compiler, b.copy_resource, b.dump_package
PECAS, LINGUA = extras.preparar(exe), {}
FILA, OBJETOS = [], {}      # os arquivos em C de um pacote compilam juntos
equipe = ThreadPoolExecutor(max_workers=max(2, min(6, (os.cpu_count() or 2) - 2)))


class Sistema:
    """O os do motor, seguindo as pastas que são só um atalho dentro de um pacote (o SwiftPM segue)."""
    def __getattr__(self, nome):
        return getattr(os, nome)

    @staticmethod
    def walk(topo, *a, **k):
        if '/checkouts/' not in str(topo):
            yield from os.walk(topo, *a, **k)
            return
        vistas = set()
        for d, pastas, arquivos in os.walk(topo, followlinks=True):
            real = os.path.realpath(d)
            if real in vistas:
                pastas[:] = []
                continue
            vistas.add(real)
            yield d, pastas, arquivos


b.os = Sistema()


def compila_c(cmd):
    if '-fno-objc-arc' in cmd and not cmd[-1].endswith('-arc'):
        cmd[cmd.index('-fno-objc-arc')] = '-fobjc-arc'      # o SwiftPM liga o ARC em Objective-C
    cmd += ['-w', '-D_POSIX_THREADS=200112L']      # no iPhone vem do unistd.h
    i = cmd.index('-o') + 1
    fonte, o = cmd[cmd.index('-c') + 1], cmd[i]
    if PECAS and fonte.endswith(('.c', '.m', '.mm', '.cc', '.cpp', '.cxx')):
        cmd += ['-I', str(PECAS), '-include', str(PECAS / 'NoMacObjC.h')]
    # Dois arquivos com o mesmo nome em pastas diferentes não podem virar o mesmo objeto.
    n = OBJETOS.setdefault(o, [])
    if n:
        cmd[i] = f'{o[:-2]}.{len(n)}.o'
    n.append(cmd[i])
    FILA.append(equipe.submit(compiler, cmd))


def espera():
    feitos, FILA[:] = FILA[:], []
    erros = [e for e in (f.exception() for f in feitos) if e]
    if erros:
        raise erros[0]


def source_target(self, *a, **k):
    r = origem(self, *a, **k)
    espera()
    vez = {}
    for i, o in enumerate(r['objs']):
        if len(OBJETOS.get(o, [])) > 1:
            r['objs'][i] = OBJETOS[o][vez.get(o, 0)]
            vez[o] = vez.get(o, 0) + 1
    # No iPhone, incluir <Framework/Framework.h> já liga o framework ao app.
    usa = set()
    for o in r['objs']:
        try:
            deps = json.loads(Path(o + '.isimdeps').read_text())
            if deps['cmd'][1] == 'cc':
                usa.update(re.findall(r'^[ \t]*#[ \t]*(?:import|include)[ \t]*<(\w+)/', Path(deps['cmd'][deps['cmd'].index('-c') + 1]).read_text(errors='replace'), re.M))
        except (OSError, ValueError, KeyError):
            pass
    for f in sorted(usa):
        if (exe.parent.parent / f'sdk/System/Library/Frameworks/{f}.framework').is_dir():
            r['link'] += ['-framework', f]
    return r


def escreve(caminho, texto, *a, **k):
    # O mapa que o motor cria para o Swift enxergar um pacote em Objective-C: passa antes pela nossa ponte.
    caminho = str(caminho)
    m = re.search(r'umbrella header "([^"]+)"', str(texto)) if PECAS and caminho.endswith('/module/module.modulemap') else None
    if m and re.search(r'^\s*(#import|@class|@import)', Path(m.group(1)).read_text(errors='replace'), re.M):
        ponte = caminho.replace('module.modulemap', 'NoMac-ponte.h')
        grava(ponte, f'#import "{PECAS}/NoMacBridge.h"\n#import "{m.group(1)}"\n')
        texto = texto.replace(m.group(0), f'header "{ponte}"')
    return grava(caminho, texto, *a, **k)


grava, b.write_if_changed = b.write_if_changed, escreve
dona = next(c for c in vars(b).values() if isinstance(c, type) and 'source_target' in vars(c))
origem, dona.source_target = dona.source_target, source_target


def macro_target(self, pkg_dir, m, t):
    """Uma macro que usa outro módulo do mesmo pacote: o motor só monta as que se bastam. Compilamos o módulo para este
    computador, como a própria macro, e entregamos pronto."""
    alvos = {x['name']: x for x in m['targets']}
    nome = lambda d: (d.get('byName') or d.get('target') or d.get('product') or [''])[0]
    meu = lambda d: nome(d) in alvos and nome(d) not in b.SWIFT_SYNTAX_HOST
    ordem = []

    def visita(x):
        for d in x.get('dependencies', []):
            if meu(d):
                visita(alvos[nome(d)])
        if x not in ordem:
            ordem.append(x)
    visita(t)
    ajuda = ordem[:-1]
    if not ajuda:
        return macro(self, pkg_dir, m, t)
    pasta = Path(self.b.outdir).resolve() / 'obj/packages/plugins/ajuda'
    pasta.mkdir(parents=True, exist_ok=True)
    host = exe.parent.parent / 'swift/host'
    th = Path(b.swift_toolchain()) / 'lib/swift/host'
    usa = ['-I', str(pasta)]
    for x in ajuda:
        base = Path(pkg_dir) / (x.get('path') or f'Sources/{x["name"]}')
        fontes = sorted(os.path.join(d, f) for d, _, fs in b.os.walk(str(base)) for f in fs if f.endswith('.swift'))
        o = pasta / f'{x["name"]}.o'
        if not o.exists() or o.stat().st_mtime < max(os.path.getmtime(f) for f in fontes):
            b.log(f'{x["name"]}: ajuda da macro {t["name"]}')
            r = subprocess.run(b.swift_tool('swiftc', '-O', '-parse-as-library', '-wmo', '-module-name', x['name'], *self.settings_of(x, 'swift')[1], '-I', str(host), '-I', str(th), '-I', str(pasta),
                                            '-emit-module', '-emit-module-path', str(pasta / f'{x["name"]}.swiftmodule'), '-c', '-o', str(o), *fontes), capture_output=True, text=True)
            if r.returncode:
                b.fail(f'{x["name"]}: building the macro helper failed:\n{r.stdout}{r.stderr}')
        usa.append(str(o))
    regras = self.settings_of
    self.settings_of = lambda alvo, tipo: (lambda d, f, h: (d, f + usa if alvo['name'] == t['name'] and tipo == 'swift' else f, h))(*regras(alvo, tipo))
    try:
        return macro(self, pkg_dir, m, {**t, 'dependencies': [d for d in t.get('dependencies', []) if not meu(d)]})
    finally:
        del self.settings_of


macro, dona.macro_target = dona.macro_target, macro_target


def run_compiler(cmd, *a, **k):
    cmd = [str(c) for c in cmd]
    if cmd[1] == 'cc' and '-DSWIFT_PACKAGE=1' in cmd:
        return compila_c(cmd)
    espera()
    if cmd[1] != 'swiftc' or '-c' not in cmd:
        return compiler(cmd, *a, **k)
    modulo = cmd[cmd.index('-module-name') + 1]
    if 'SWIFT_PACKAGE' in cmd:
        # .docc é documentação: os exemplos dentro dela não entram no app.
        cmd = [c for c in cmd if '.docc/' not in c]
        place = next((c for c in cmd if '/checkouts/' in c and c.endswith('.swift')), None)
        name = place.split('/checkouts/')[1].split('/')[0].split('@')[0] if place else 'nomac'
        # O SwiftPM passa o nome do pacote (para o "package" do Swift).
        cmd += ['-package-name', name.replace('-', '_').replace('.', '_')]
        cmd.append('-suppress-warnings')        # avisos de dentro de uma biblioteca não são do app
        if modulo in LINGUA:
            cmd[cmd.index('-swift-version') + 1] = LINGUA[modulo]
    fontes = [c for c in cmd if c.endswith('.swift') and os.path.isabs(c)]
    if PECAS and fontes:
        cmd += extras.sinais(PECAS, fontes)
    copia = extras.Copia(Path(cmd[cmd.index('-o') + 1]).resolve().parent / f'nomac-{modulo}-{PECAS.name if PECAS else 0}')
    copia.antes(fontes)
    for vez in range(9):
        tela, sys.stderr = sys.stderr, io.StringIO()
        try:
            r = compiler([copia.usar(c) if c.endswith('.swift') else c for c in cmd], *a, **k)
            saida, fim = sys.stderr.getvalue(), None
        except SystemExit as e:
            saida, fim = sys.stderr.getvalue(), e
        finally:
            sys.stderr = tela
        if fim is None or vez == 8 or not copia.adaptar(fontes, saida, vez == 0):
            sys.stderr.write(saida)
            if fim:
                raise fim
            return r


def copy_resource(path, bundle):
    # Um recurso opcional declarado no pacote e que não veio na versão baixada: o SwiftPM só avisa.
    if not os.path.exists(path) and '/checkouts/' in str(path):
        return b.log(f'warning: recurso ausente no pacote: {os.path.basename(path)}')
    return resource(path, bundle)


def dump_package(path, *a, **k):
    m = dump(path, *a, **k)
    for t in (m or {}).get('targets', []):
        # Dependência só para outros sistemas (Linux, por exemplo) não entra no app.
        t['dependencies'] = [d for d in t.get('dependencies', []) if not any(isinstance(c, dict) and c.get('platformNames') and 'ios' not in c['platformNames'] for v in d.values() if isinstance(v, list) for c in v)]
        # Sem "path", o SwiftPM procura também nestas pastas, não só em Sources.
        if not t.get('path') and t.get('type') in ('regular', 'executable') and not os.path.isdir(os.path.join(path, 'Sources', t['name'])):
            found = next((f'{d}/{t["name"]}' for d in ('Source', 'src', 'srcs') if os.path.isdir(os.path.join(path, d, t['name']))), None)
            if found:
                t['path'] = found
        # A versão da linguagem pode vir em cada alvo (swiftSettings).
        for s in t.get('settings', []):
            v = (s.get('kind') or {}).get('swiftLanguageMode')
            if v:
                LINGUA[t['name']] = '6' if str(v.get('_0', '')).startswith('6') else '5'
    return m


b.run_compiler, b.copy_resource, b.dump_package = run_compiler, copy_resource, dump_package


def ligadas(args):
    """As opções com as peças do NoMac somadas às do projeto."""
    if PECAS:
        liga = f'{PECAS}/NoMacObjC.o -framework UIKit -L{PECAS} ' + ' '.join(f'-l{m}' for m in extras.MODULOS)
        i = next((i for i, x in enumerate(args) if x.startswith('OTHER_LDFLAGS=')), None)
        if i is None:
            args.append(f'OTHER_LDFLAGS=$(inherited) {liga}')
        else:
            args[i] += f' {liga}'
    return args


def testes(args):
    """O isim test, montando com as mesmas peças."""
    import fonts
    os.environ.update(fonts.arruma())
    spec = importlib.util.spec_from_file_location('isim_test', exe.parent / 'isim-test.py')
    t = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(t)
    t.ib = b
    sys.argv = [str(exe.parent / 'isim-test.py'), *ligadas(args)]
    t.main()


if __name__ == '__main__':
    if sys.argv[1:2] == ['--testes']:
        testes(sys.argv[2:])
    else:
        sys.argv = [str(exe.parent / 'isim-build.py'), *ligadas(sys.argv[1:])]
        b.main()
