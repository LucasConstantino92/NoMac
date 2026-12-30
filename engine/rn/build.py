#!/usr/bin/env python3
"""isim build com três acertos: compila C/C++/Objective-C em paralelo, separa arquivos de mesmo nome e adapta o código Swift que não passar.

Usa o isim-build.py instalado (Apache-2.0), sem alterá-lo. Se ele não for o que conhecemos, roda como está.
"""
import io, os, re, shutil, sys, threading
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

BIN = os.path.dirname(os.path.realpath(os.path.expanduser('~/.local/bin/isim')))
ARQ = os.path.join(BIN, 'isim-build.py')
fonte = open(ARQ, encoding='utf-8').read()
TROCAS = [
    ("            obj = os.path.join(objdir, os.path.basename(f) + '.o')\n            os.makedirs(objdir, exist_ok=True)\n",
     "            obj = os.path.join(objdir, _nome(f, csrc) + '.o')\n            os.makedirs(objdir, exist_ok=True)\n"),
    ("\n            run_compiler([ISIM, 'cc', '-Wno-unused-command-line-argument'", "\n            _fila([ISIM, 'cc', '-Wno-unused-command-line-argument'"),
    ("        objs += deps['objs']\n        self.run_script_phases(target, s, 'link', kind, path)\n", "        _espera()\n        objs += deps['objs']\n        self.run_script_phases(target, s, 'link', kind, path)\n"),
]
g = {'__name__': 'isim_build', '__file__': ARQ}
with open('/proc/meminfo') as m:
    memoria = next(int(l.split()[1]) for l in m if l.startswith('MemAvailable')) // (1 << 20)      # GB, contando o que é só cache
N = int(os.environ.get('NOMAC_TAREFAS') or max(1, min((os.cpu_count() or 2) - 2, memoria)))
pool, tarefas, parar = ThreadPoolExecutor(N), [], threading.Event()


def _nome(f, todos):
    b = os.path.basename(f)
    iguais = [x for x in todos if os.path.basename(x) == b]
    if len(iguais) == 1:
        return b
    comum = os.path.commonpath([os.path.dirname(x) for x in iguais])
    return os.path.relpath(f, comum).replace('/', '_')


sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'extras'))
import extras as kit  # noqa: E402
PECAS = kit.preparar(Path(os.path.realpath(os.path.expanduser('~/.local/bin/isim'))))
SEGUE = os.environ.get('NOMAC_SEGUE')      # para quem desenvolve o NoMac: não para no primeiro erro


class Fala:
    """A saída de erro, separada por linha de execução: uma tentativa que ainda vai se repetir não aparece para a pessoa."""
    def __init__(self, tela):
        self.tela, self.meu = tela, threading.local()

    def write(self, t):
        return (getattr(self.meu, 'guarda', None) or self.tela).write(t)

    def __getattr__(self, n):
        return getattr(self.tela, n)


sys.stderr = Fala(sys.stderr)


def _calado(cmd):
    """Compila sem mostrar nada. Devolve o erro (None se deu certo) e o que seria mostrado."""
    sys.stderr.meu.guarda = guarda = io.StringIO()
    try:
        _original(cmd)
        return None, guarda.getvalue()
    except SystemExit as e:
        return e, guarda.getvalue()
    finally:
        sys.stderr.meu.guarda = None


QUADROS = Path(BIN).parent / 'sdk/System/Library/Frameworks'
pedidos = set()      # frameworks que os arquivos em Objective-C importam: no Xcode eles entram sozinhos


def _roda(cmd, **kw):
    """Os outros comandos passam direto; o que junta o app ganha os frameworks que faltarem."""
    cmd = [str(c) for c in cmd] if isinstance(cmd, (list, tuple)) else cmd
    if not (isinstance(cmd, list) and cmd[1:2] == ['cc'] and '-c' not in cmd and any('.app/' in c for c in cmd)):
        return _direto(cmd, **kw)
    fora, i = [], 0
    while i < len(cmd):
        # SwiftUI e Combine, no motor, são bibliotecas do Swift e já entram por elas.
        if cmd[i] in ('-framework', '-weak_framework') and cmd[i + 1] in ('SwiftUI', 'Combine'):
            i += 2
            continue
        fora.append(cmd[i])
        i += 1
    tem = {fora[i + 1] for i, c in enumerate(fora) if c == '-framework'}
    for f in sorted(pedidos - tem - {'JavaScriptCore'}):
        if (QUADROS / f'{f}.framework' / f).exists():
            fora += ['-framework', f]
    return _direto(fora, **kw)


def _anota(fonte):
    for f in (Path(fonte), Path(fonte).with_suffix('.h')):
        if f.exists():
            pedidos.update(re.findall(r'^\s*#\s*(?:import|include)\s*<(\w+)/', f.read_text(errors='replace'), re.M))


def _swift(cmd):
    """Compila; se uma biblioteca esbarrar em uma diferença do motor, tenta de novo com uma cópia adaptada (engine/extras)."""
    cmd = [str(c) for c in cmd]
    if len(cmd) < 2 or cmd[1] != 'swiftc' or '-c' not in cmd or '-module-name' not in cmd or not PECAS:
        return _original(cmd)
    fontes = [c for c in cmd if c.endswith('.swift') and os.path.isabs(c)] or [c for c in cmd if c.endswith('.swift')]
    modulo = cmd[cmd.index('-module-name') + 1]
    copia = kit.Copia(Path(cmd[cmd.index('-o') + 1]).resolve().parent / f'nomac-{modulo}-{PECAS.name}')
    for velha in copia.pasta.parent.glob(f'nomac-{modulo}-*'):      # de outra versão do NoMac
        if velha != copia.pasta:
            shutil.rmtree(velha, ignore_errors=True)
    marca, extras = copia.pasta / 'pecas', []
    if marca.exists():
        extras = kit.sinais(PECAS, fontes)
    if kit.ATALHOS.is_dir():
        cmd += ['-Xcc', '-I' + str(kit.ATALHOS)]
    copia.antes(fontes)
    tentados = set()
    for vez in range(15):
        fim, saida = _calado([copia.usar(c) if c.endswith('.swift') else c for c in cmd] + extras)
        if fim is None:
            sys.stderr.write(saida)
            return None
        atalho = kit.atalhos(saida, tentados)
        if atalho and '-I' + str(kit.ATALHOS) not in cmd:
            cmd += ['-Xcc', '-I' + str(kit.ATALHOS)]
            continue
        if vez < 13 and (atalho or kit.cabecalhos(saida) or copia.adaptar(fontes, saida, vez == 0)):
            continue
        if not extras:      # o que falta pode estar nas nossas peças
            extras = kit.sinais(PECAS, fontes)
            copia.pasta.mkdir(parents=True, exist_ok=True)
            marca.touch()
            continue
        marca.unlink(missing_ok=True)
        sys.stderr.write(saida)
        if SEGUE:
            print(f'NOMAC-FALHOU {modulo}', flush=True)
            Path('/tmp/nomac-vazio.c').write_text('')
            _original([cmd[0], 'cc', '-c', '/tmp/nomac-vazio.c', '-o', cmd[cmd.index('-o') + 1]])
            for a in ('-emit-objc-header-path', '-emit-module-path'):
                if a in cmd:
                    Path(cmd[cmd.index(a) + 1]).touch()
            return None
        raise fim


def _um(cmd):
    if parar.is_set():
        return None
    cmd = [str(c) for c in cmd]
    fonte, o = cmd[cmd.index('-c') + 1], cmd[cmd.index('-o') + 1]
    mais_isto = ['-I', str(PECAS), '-I', str(kit.ATALHOS), '-include', str(PECAS / 'NoMacShared.h'), '-w'] if PECAS and fonte.endswith(('.m', '.mm')) else []
    if fonte.endswith('/sqlite3.c'):      # o SQLite inteiro: sem os recursos do Mac (memória por zonas e travas de rede)
        cmd += ['-DSQLITE_WITHOUT_ZONEMALLOC', '-DSQLITE_ENABLE_LOCKING_STYLE=0']
    _anota(fonte)
    marca = Path(o + '.nomac')      # já se sabe que este arquivo precisa das nossas peças
    try:
        if mais_isto and not marca.exists():
            fim, _ = _calado(cmd)
            if fim is None:
                return None
            marca.touch()
        tentados = set()
        for _ in range(8):
            fim, saida = _calado(cmd + mais_isto)
            if fim is None or not kit.atalhos(saida, tentados):
                break
        sys.stderr.write(saida)
        if fim:
            marca.unlink(missing_ok=True)
            raise fim
    except SystemExit as e:
        if SEGUE:
            print('NOMAC-FALHOU', fonte, flush=True)
            Path('/tmp/nomac-vazio.c').write_text('')
            _original([cmd[0], 'cc', '-c', '/tmp/nomac-vazio.c', '-o', o])
            return None
        parar.set()
        return e
    return None


def _espera():
    erros = [e for e in [t.result() for t in tarefas] if e]
    tarefas.clear()
    if erros:
        raise erros[0]


if all(fonte.count(a) == 1 for a, _ in TROCAS):
    for a, b in TROCAS:
        fonte = fonte.replace(a, b)
    g.update(_nome=_nome, _fila=lambda cmd: tarefas.append(pool.submit(_um, cmd)), _espera=_espera)
else:
    print('Aviso: versão do motor diferente; compilando um arquivo por vez.', flush=True)
sys.argv[0] = ARQ
if PECAS:      # os consertos do motor na hora de rodar (camadas, janelas, filas): os mesmos dos apps em Swift
    sys.argv.append(f'OTHER_LDFLAGS=$(inherited) {PECAS}/NoMacObjC.o {PECAS}/NoMacTroca.o -framework UIKit -framework UserNotifications -L{PECAS} ' + ' '.join(f'-l{m}' for m in (*kit.MODULOS, 'NoMacSistema')))
sys.path.insert(0, BIN)
exec(compile(fonte, ARQ, 'exec'), g)
_original, g['run_compiler'] = g['run_compiler'], _swift
_direto, g['run'] = g['run'], _roda
g['main']()
