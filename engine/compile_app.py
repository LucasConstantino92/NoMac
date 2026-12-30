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
import threading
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
TROCAS, BINARIOS, PEDIDOS, ONDE = [], [], set(), []      # @import em Objective-C: textos adaptados, módulos pedidos e a pasta dos resumos deles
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


class Tela:
    """O que cada compilação em paralelo escreve fica com ela, para poder ser lido."""
    def __init__(self, real):
        self.real, self.meu = real, threading.local()

    def write(self, t):
        (getattr(self.meu, 'texto', None) or self.real).write(t)

    def __getattr__(self, nome):
        return getattr(self.real, nome)


sys.stderr = Tela(sys.stderr)


def compila_um(cmd):
    """Um arquivo em C. Se faltar um cabeçalho que a Apple tem separado, cria o atalho e tenta de novo."""
    plugin = '/.packages/' in cmd[cmd.index('-c') + 1]
    tentados = set()
    for vez in range(12):
        sys.stderr.meu.texto = saida = io.StringIO()
        try:
            compiler(cmd)
            fim = None
        except SystemExit as e:
            fim = e
        finally:
            sys.stderr.meu.texto = None
        if fim and extras.atalhos(saida.getvalue(), tentados):
            continue
        # Um plugin escrito sem ARC, ou que chama algo que o motor não declara, só compila sem ele.
        if fim and plugin and '-fobjc-arc' in cmd and re.search(r'error: .*(?:ARC|no known (?:class|instance) method|no visible @interface)', saida.getvalue()):
            cmd = ['-fno-objc-arc' if c == '-fobjc-arc' else c for c in cmd]
            continue
        break
    sys.stderr.write(saida.getvalue())
    if fim:
        raise fim


def compila_c(cmd):
    if '-fno-objc-arc' in cmd and not cmd[-1].endswith('-arc'):
        cmd[cmd.index('-fno-objc-arc')] = '-fobjc-arc'      # o SwiftPM liga o ARC em Objective-C
    cmd += ['-w', '-D_POSIX_THREADS=200112L']      # no iPhone vem do unistd.h
    i = cmd.index('-o') + 1
    fonte, o = cmd[cmd.index('-c') + 1], cmd[i]
    if PECAS and fonte.endswith(('.c', '.m', '.mm', '.cc', '.cpp', '.cxx')):
        cmd += ['-I', str(PECAS), '-I', str(extras.ATALHOS), '-include', str(PECAS / 'NoMacObjC.h')]
        cmd += ['-ivfsoverlay', str(PECAS / 'troca-c.yaml')] + [x for t in TROCAS for x in ('-ivfsoverlay', t)] + [x for p in ONDE for x in ('-I', p)]
    # Dois arquivos com o mesmo nome em pastas diferentes não podem virar o mesmo objeto.
    n = OBJETOS.setdefault(o, [])
    if n:
        cmd[i] = f'{o[:-2]}.{len(n)}.o'
    n.append(cmd[i])
    FILA.append(equipe.submit(compila_um, cmd))


def espera():
    feitos, FILA[:] = FILA[:], []
    erros = [e for e in (f.exception() for f in feitos) if e]
    if erros:
        raise erros[0]


def importa(path):
    """@import só existe com os módulos do clang, que o motor não liga em Objective-C: vira um #import do resumo do módulo."""
    if not PECAS or not ('/checkouts/' in path or '/.packages/' in path):
        return
    r = subprocess.run(['grep', '-rlE', '--include=*.h', '--include=*.m', '--include=*.mm', r'^\s*@import |-Swift\.h[">]|isEqual:\(id\)|^@implementation +' + extras.REDE.replace('(?:', '(').replace(r'\w', '[A-Za-z]') + r' *\(|^- *\(nullable instancetype\) *init *\{' + ''.join('|' + re.escape(de) for v in extras.TRECHOS.values() for de, _ in v), path], capture_output=True, text=True)
    roots, pasta = [], PECAS / 'importa' / re.sub(r'\W', '_', path)
    for f in sorted(r.stdout.split('\n')):
        if not f or re.search(r'/(?:tests?|examples?|samples?)/', f[len(path):], re.I):
            continue
        t = Path(f).read_text(errors='replace')
        PEDIDOS.update(re.findall(r'^\s*@import\s+(\w+)', t, re.M) + re.findall(r'([\w]+)-Swift\.h[">]', t))
        n = re.sub(r'^([ \t]*)@import\s+(\w+)\s*;', r'\1#import <NoMacModulo/\2.h>', t, flags=re.M)
        n = re.sub(r'^([ \t]*)@import\s+(\w+)\.(\w+)\s*;', r'\1#import <\2/\3.h>', n, flags=re.M)
        if 'NS_ASSUME_NONNULL_BEGIN' in n and f.endswith(('.m', '.mm')):
            n = n.replace('isEqual:(id)', 'isEqual:(nullable id)')      # o motor declara este valor como opcional
        for de, para in extras.TRECHOS.get(os.path.basename(f), []):
            n = n.replace(de, para)
        if f.endswith(('.m', '.mm')):
            n = extras.categorias(n)
            n = re.sub(r'^(-[ \t]*\()nullable (instancetype\)[ \t]*init[ \t]*\{)', r'\1\2', n, flags=re.M)      # no motor o init nunca volta vazio
        if n != t:
            copia = pasta / os.path.relpath(f, path)
            copia.parent.mkdir(parents=True, exist_ok=True)
            grava(str(copia), n)
            roots.append({'name': f, 'type': 'file', 'external-contents': str(copia)})
    if roots:
        grava(f'{pasta}.yaml', json.dumps({'version': 0, 'case-sensitive': 'true', 'use-external-names': False, 'roots': roots}))
        if f'{pasta}.yaml' not in TROCAS:
            TROCAS.append(f'{pasta}.yaml')


def binario(self, pkg_dir, m, t):
    """Uma biblioteca que já vem pronta (xcframework): só os textos dela passam por ajuste, em cópia."""
    if (extras.AQUI / 'prontos' / t['name']).is_dir():      # esta não abre no motor de jeito nenhum: entra a nossa, com os mesmos nomes
        nossa = {'name': t['name'], 'type': 'regular', 'path': t['name'], 'dependencies': []}
        return self.source_target(str(extras.AQUI / 'prontos'), {**m, 'targets': [nossa]}, nossa, self.empty())
    vistos = []
    add = self.b.add_binary
    self.b.add_binary = lambda caminho, res: (vistos.append(caminho), add(caminho, res))[1]
    try:
        r = pronto(self, pkg_dir, m, t)
    finally:
        del self.b.add_binary
    roots, pasta = [], PECAS and PECAS / 'importa' / re.sub(r'\W', '_', t['name'])
    for f in (f for v in vistos if PECAS for f in sorted(Path(v).glob('*-simulator/**/*'))):
        if f.suffix not in ('.h', '.swiftinterface') or not f.is_file():
            continue
        antes = f.read_text(errors='replace')
        if f.suffix == '.h':       # para o Swift do motor uma fila é um ponteiro, e não pode ser guardada como objeto
            depois = re.sub(r'(@property\s*\([^)]*\bstrong\b[^)]*\)\s*)dispatch_queue_t\b', r'\1NSObject *', antes)
        else:                      # no iOS novo parte do SwiftUI mudou de nome por dentro
            depois = re.sub(r'\bSwiftUICore\b', 'SwiftUI', antes)
            depois = re.sub(r'^((?:@\w+ )*import ObjectiveC)\.\w+$', r'\1', depois, flags=re.M)
        if depois != antes:
            copia = pasta / str(f).lstrip('/')
            copia.parent.mkdir(parents=True, exist_ok=True)
            grava(str(copia), depois)
            roots.append({'name': str(f.resolve()), 'type': 'file', 'external-contents': str(copia)})
    if roots:
        grava(f'{pasta}.yaml', json.dumps({'version': 0, 'case-sensitive': 'true', 'use-external-names': False, 'roots': roots}))
        if f'{pasta}.yaml' not in BINARIOS:
            BINARIOS.append(f'{pasta}.yaml')
    return r


def resumos(builder):
    """A pasta com NoMacModulo/NOME.h de cada módulo que alguém pede com @import. Quem não é de um pacote é um framework."""
    base = Path(builder.outdir).resolve() / 'obj/nomac-modulos'
    if str(base) not in ONDE:
        (base / 'NoMacModulo').mkdir(parents=True, exist_ok=True)
        ONDE[:] = [str(base)]
    for m in PEDIDOS:
        if not (base / f'NoMacModulo/{m}.h').exists():
            (base / f'NoMacModulo/{m}.h').write_text(f'#import <{m}/{m}.h>\n#if __has_include(<{m}/{m}-Swift.h>)\n#import <{m}/{m}-Swift.h>\n#endif\n')
    return base


def resume(base, pkg_dir, t, m):
    nome = t['name']
    if nome not in PEDIDOS:
        return
    if (base / f'{nome}-Swift.h').exists():
        # O cabeçalho que o Swift escreve conta com os módulos que ele cita.
        cita = re.findall(r'^@import (\w+);', (base / f'{nome}-Swift.h').read_text(), re.M)
        texto = ''.join(f'#import "{base}/NoMacModulo/{x}.h"\n' for x in cita if x in PEDIDOS and (base / f'NoMacModulo/{x}.h').exists()) + f'#import "{base}/{nome}-Swift.h"\n'
    else:
        texto = cabecalhos(pkg_dir, t)
        # Na Apple, tocar em um cabeçalho de outro alvo do pacote traz o alvo inteiro.
        for d in t.get('dependencies', []):
            x = next((x for x in m['targets'] if x['name'] in (d.get('byName') or d.get('target') or [''])[:1] and x.get('type') == 'regular'), None)
            texto = (cabecalhos(pkg_dir, x) if x else '') + texto
    if texto:
        grava(str(base / f'NoMacModulo/{nome}.h'), texto)


def cabecalhos(pkg_dir, t):
    nome = t['name']
    inc = os.path.join(pkg_dir, t.get('path') or f'Sources/{nome}', t.get('publicHeadersPath') or 'include')
    mapa = os.path.join(inc, 'module.modulemap')
    cab = [os.path.join(inc, h) for h in re.findall(r'^\s*(?:umbrella\s+)?header\s+"([^"]+)"', Path(mapa).read_text(), re.M)] if os.path.exists(mapa) else []
    cab = cab or [c for c in (f'{inc}/{nome}/{nome}.h', f'{inc}/{nome}.h') if os.path.exists(c)][:1]
    cab = cab or sorted(os.path.join(d, f) for d, _, fs in os.walk(inc) for f in fs if f.endswith('.h'))
    return ''.join(f'#import "{os.path.normpath(c)}"\n' for c in cab)


USA, PLUGINS = {}, set()      # de quem cada módulo ou produto precisa, e os produtos que são de plugins do Flutter


def culpa(nome):
    """Os plugins do Flutter que precisam deste módulo, direto ou por dentro de outro pacote. O flutter.sh tira esses e segue."""
    achados = []
    for plugin, partida in sorted(PLUGINS):
        vistos, fila = set(), [partida]
        while fila:
            x = fila.pop()
            if x not in vistos:
                vistos.add(x)
                fila += USA.get(x, ())
        if nome in vistos and plugin not in achados:
            achados.append(plugin)
    return achados


def source_target(self, *a, **k):
    base = resumos(self.b) if PECAS else None
    try:
        r = origem(self, *a, **k)
        espera()
    except SystemExit:
        if quem := culpa(a[2]['name']):
            print('nomac-culpa:', *quem, file=sys.stderr)
        raise
    if base:
        resume(base, a[0], a[2], a[1])
    vez = {}
    for i, o in enumerate(r['objs']):
        if len(OBJETOS.get(o, [])) > 1:
            r['objs'][i] = OBJETOS[o][vez.get(o, 0)]
            vez[o] = vez.get(o, 0) + 1
    # No iPhone, incluir <Framework/Framework.h> já liga o framework ao app.
    usa, sdk = set(), exe.parent.parent / 'sdk'
    for o in r['objs']:
        try:
            deps = json.loads(Path(o + '.isimdeps').read_text())
            if deps['cmd'][1] == 'cc':
                texto = Path(deps['cmd'][deps['cmd'].index('-c') + 1]).read_text(errors='replace')
                usa.update(re.findall(r'^[ \t]*#[ \t]*(?:import|include)[ \t]*<(\w+)/', texto, re.M))
                if re.search(r'^[ \t]*#[ \t]*(?:import|include)[ \t]*<sqlite3\.h>', texto, re.M) and '-lsqlite3' not in r['link']:
                    r['link'].append('-lsqlite3')
        except (OSError, ValueError, KeyError):
            pass
    for f in sorted(usa):
        if (sdk / f'System/Library/Frameworks/{f}.framework').is_dir():
            r['link'] += ['-framework', f]
    # Um framework que o motor só tem em Swift é ligado pela biblioteca dele.
    for i, x in enumerate(r['link'][:-1]):
        f = r['link'][i + 1]
        if x == '-framework' and not (sdk / f'System/Library/Frameworks/{f}.framework').is_dir() and (sdk / f'usr/lib/swift/libswift{f}.dylib').exists():
            r['link'][i:i + 2] = [f'-L{sdk}/usr/lib/swift', f'-lswift{f}']
    return r


def escreve(caminho, texto, *a, **k):
    # O mapa que o motor cria para o Swift enxergar um pacote em Objective-C: passa antes pela nossa ponte.
    caminho = str(caminho)
    m = re.search(r'umbrella (header )?"([^"]+)"', str(texto)) if PECAS and caminho.endswith('/module/module.modulemap') else None
    cab = [] if not m else [m.group(2)] if m.group(1) else sorted(os.path.join(d, f) for d, _, fs in os.walk(m.group(2)) for f in fs if f.endswith('.h'))
    if any(re.search(r'^\s*(#import|@class|@import)', Path(c).read_text(errors='replace'), re.M) for c in cab):
        ponte = caminho.replace('module.modulemap', 'NoMac-ponte.h')
        grava(ponte, f'#import "{PECAS}/NoMacBridge.h"\n' + ''.join(f'#import "{c}"\n' for c in cab))
        # Cada arquivo continua sendo deste módulo: sem isso, um pacote que o inclui ficaria com uma segunda versão das mesmas classes.
        todos = {}
        for d, _, fs in os.walk(os.path.dirname(cab[0]) if m.group(1) else m.group(2)):
            for f in fs:
                if f.endswith('.h'):
                    todos.setdefault(f, os.path.join(d, f))
        donos, fila = [], list(cab)
        while fila:
            c = fila.pop(0)
            if c not in donos:
                donos.append(c)
                fila += [todos[n] for n in re.findall(r'^\s*#\s*(?:import|include)\s*[<"](?:[^">]*/)?([^"/>]+)[">]', Path(c).read_text(errors='replace'), re.M) if n in todos]
        texto = texto.replace(m.group(0), '\n  '.join(f'header "{x}"' for x in [ponte, *donos]))
    return grava(caminho, texto, *a, **k)


grava, b.write_if_changed = b.write_if_changed, escreve
dona = next(c for c in vars(b).values() if isinstance(c, type) and 'source_target' in vars(c))
origem, dona.source_target = dona.source_target, source_target
pronto, dona.binary_target = dona.binary_target, binario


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
        if modulo in PEDIDOS and ONDE and '-emit-objc-header-path' not in cmd:      # alguém em Objective-C usa este módulo em Swift
            (Path(ONDE[0]) / modulo).mkdir(exist_ok=True)
            (Path(ONDE[0]) / modulo / f'{modulo}-Swift.h').write_text(f'#import "../{modulo}-Swift.h"\n')
            cmd += ['-emit-objc-header', '-emit-objc-header-path', f'{ONDE[0]}/{modulo}-Swift.h']
        if modulo in LINGUA:
            cmd[cmd.index('-swift-version') + 1] = LINGUA[modulo]
    fontes = [c for c in cmd if c.endswith('.swift') and os.path.isabs(c)]
    if PECAS and fontes:
        cmd += extras.sinais(PECAS, fontes) + [x for t in BINARIOS for x in ('-vfsoverlay', t, '-Xcc', '-ivfsoverlay', '-Xcc', t)]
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


def nomes(m, path):
    """Um alvo como GoogleUtilities-NSData vira o módulo GoogleUtilities_NSData, como no SwiftPM."""
    novo = {t['name']: re.sub(r'\W', '_', t['name']) for t in m.get('targets', []) if re.search(r'\W', t['name']) and t.get('type') in ('regular', 'executable', 'system')}
    if not novo:
        return
    for t in m['targets']:
        if t['name'] in novo:
            t['path'] = t.get('path') or next((f'{d}/{t["name"]}' for d in ('Sources', 'Source', 'src', 'srcs') if os.path.isdir(os.path.join(path, d, t['name']))), f'Sources/{t["name"]}')
            t['name'] = novo[t['name']]
        for d in t.get('dependencies', []):
            for tipo in ('byName', 'target'):
                if tipo in d and d[tipo][0] in novo:
                    d[tipo][0] = novo[d[tipo][0]]
    for p in m.get('products', []):
        p['targets'] = [novo.get(x, x) for x in p['targets']]


def dump_package(path, *a, **k):
    m = dump(path, *a, **k)
    if m:
        nomes(m, path)
        importa(str(path))
    for t in (m or {}).get('targets', []):
        # Dependência só para outros sistemas (Linux, por exemplo) não entra no app.
        t['dependencies'] = [d for d in t.get('dependencies', []) if not any(isinstance(c, dict) and c.get('platformNames') and 'ios' not in c['platformNames'] for v in d.values() if isinstance(v, list) for c in v)]
        if t.get('publicHeadersPath') == '':      # os cabeçalhos ficam junto do código
            t['publicHeadersPath'] = '.'
        # Sem "path", o SwiftPM procura também nestas pastas, não só em Sources.
        if not t.get('path') and t.get('type') in ('regular', 'executable') and not os.path.isdir(os.path.join(path, 'Sources', t['name'])):
            found = next((f'{d}/{t["name"]}' for d in ('Source', 'src', 'srcs') if os.path.isdir(os.path.join(path, d, t['name']))), None)
            if found:
                t['path'] = found
        # Um alvo na raiz do pacote (path: "."): o motor não reconhecia a lista de arquivos dele.
        if t.get('path') and (t['path'] == '.' or t['path'].startswith('./')):
            t['path'] = os.path.normpath(os.path.join(os.path.abspath(path), t['path']))
        # A versão da linguagem pode vir em cada alvo (swiftSettings).
        for s in t.get('settings', []):
            v = (s.get('kind') or {}).get('swiftLanguageMode')
            if v:
                LINGUA[t['name']] = '6' if str(v.get('_0', '')).startswith('6') else '5'
        USA.setdefault(t['name'], set()).update(v[0] for d in t['dependencies'] for v in d.values() if isinstance(v, list) and v and isinstance(v[0], str))
        if '/.packages/' in str(path) + '/' and os.path.basename(str(path)) != 'FlutterFramework':
            PLUGINS.add((os.path.basename(str(path)), t['name']))
    for p in (m or {}).get('products', []):
        USA.setdefault(p['name'], set()).update(x for x in p['targets'] if x != p['name'])
    return m


b.run_compiler, b.copy_resource, b.dump_package = run_compiler, copy_resource, dump_package


def ligadas(args):
    """As opções com as peças do NoMac somadas às do projeto."""
    if PECAS:
        liga = f'{PECAS}/NoMacObjC.o {PECAS}/NoMacTroca.o -framework UIKit -framework UserNotifications -L{PECAS} ' + ' '.join(f'-l{m}' for m in (*extras.MODULOS, 'NoMacSistema'))
        # Variáveis por linha de execução não podem ser vistas de fora do app no motor. São de uso interno destas bibliotecas.
        liga += ''.join(f' -Wl,-unexported_symbol,{s}*' for s in ('__ZN9grpc_core', '__ZN4absl'))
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
