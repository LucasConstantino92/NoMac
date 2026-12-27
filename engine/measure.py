#!/usr/bin/env python3
"""measure.py NOME.app PASTA pilha|sem : memória, processador e travadas do app aberto no iPhone.

De tempo em tempo sai uma linha {"e": "tique"}; quando a linha principal fica presa, {"e": "travou"}.
Ao receber qualquer linha na entrada (ou o fim dela), para e manda {"e": "fim"} com as pilhas colhidas.
As pilhas vêm da linha principal, 100 vezes por segundo, só enquanto ela trabalha: parada esperando toque não custa nada.
"""
import bisect, ctypes, json, os, select, struct, subprocess, sys, tempfile, time

from crashes import curto, toolchains

HOME = os.environ.get('NOMAC_DADOS', os.path.expanduser('~/.local/share/nomac'))
PASSO, TIQUE, PRESA, MAXIMO = 0.01, 0.5, 0.1, 18000
ESPERA = {7, 271, 232, 281, 441}          # poll, ppoll, epoll_*: a linha principal sem nada para fazer
libc = ctypes.CDLL(None, use_errno=True)
libc.ptrace.argtypes = [ctypes.c_ulong, ctypes.c_ulong, ctypes.c_void_p, ctypes.c_void_p]
libc.ptrace.restype = ctypes.c_long
SEIZE, INTERRUPT, GETREGS, DETACH, WALL = 0x4206, 0x4207, 12, 17, 0x40000000
HZ, CORES = os.sysconf('SC_CLK_TCK'), os.cpu_count() or 1


def fala(**k):
    print('NOMAC-MEDE ' + json.dumps(k, ensure_ascii=False), flush=True)


def acha(app):
    fim = f'/Applications/{app}/'
    for p in filter(str.isdigit, os.listdir('/proc')):
        try:
            args = open(f'/proc/{p}/cmdline', 'rb').read().decode(errors='replace').split('\0')
        except OSError:
            continue
        if 'isim-runtime' in args[0] and any(a.startswith(HOME) and fim in a and '.appex/' not in a for a in args[1:]):
            return int(p)
    return None


class Alvo:
    def __init__(self, pid):
        self.pid, self.mem = pid, os.open(f'/proc/{pid}/mem', os.O_RDONLY)
        self.mapas()

    def mapas(self):
        self.faixas, self.base = [], {}
        for l in open(f'/proc/{self.pid}/maps'):
            p = l.rstrip('\n').split(None, 5)
            a, b = (int(x, 16) for x in p[0].split('-'))
            nome = p[5] if len(p) > 5 else ''
            self.faixas.append((a, b, 'x' in p[1], nome))
            if nome.startswith('/') and int(p[2], 16) == 0:
                self.base.setdefault(nome, a)
        self.inicios = [f[0] for f in self.faixas]
        # O motor copia o código de cada arquivo para outro lugar da memória, sem dizer de quem é: acha pelos primeiros bytes.
        soltos = [(a, b) for a, b, x, n in self.faixas if x and not n]
        self.imagens = sorted(filter(None, (self.lugar(n, soltos) for n in self.base)))

    def lugar(self, nome, soltos):
        """(início, fim, arquivo, quanto somar ao endereço do arquivo)"""
        try:
            with open(nome, 'rb') as f:
                h = f.read(32)
                if h[:4] != b'\xcf\xfa\xed\xfe':
                    return None
                n, tam = struct.unpack_from('<II', h, 16)
                c, p = f.read(tam), 0
                for _ in range(n):
                    tipo, sz = struct.unpack_from('<II', c, p)
                    if tipo == 0x19 and c[p + 8:p + 24].rstrip(b'\0') == b'__TEXT':
                        for k in range(struct.unpack_from('<I', c, p + 64)[0]):
                            s = p + 72 + 80 * k
                            if c[s:s + 16].rstrip(b'\0') == b'__text':
                                va, size, off = struct.unpack_from('<QQI', c, s + 32)
                                f.seek(off)
                                cara = f.read(64)
                                for a, b in soltos:
                                    if size <= b - a <= size * 2 + (32 << 20) and (at := os.pread(self.mem, min(b - a, 1 << 20), a).find(cara)) >= 0:
                                        return a + at, a + at + size, nome, a + at - va
                    p += sz
        except (OSError, struct.error):
            pass
        return None

    def imagem(self, pc):
        i = bisect.bisect_right(self.imagens, (pc, 1 << 64)) - 1
        return self.imagens[i][2:] if i >= 0 and pc < self.imagens[i][1] else ('', 0)

    def faixa(self, pc):
        i = bisect.bisect_right(self.inicios, pc) - 1
        return self.faixas[i] if i >= 0 and pc < self.faixas[i][1] else None

    def cpu(self):
        f = open(f'/proc/{self.pid}/stat').read().rsplit(')', 1)[1].split()
        return (int(f[11]) + int(f[12])) / HZ, int(f[17])

    def memoria(self):
        for l in open(f'/proc/{self.pid}/smaps_rollup'):
            if l.startswith('Anonymous:'):
                return int(l.split()[1]) // 1024
        return 0

    def ocupada(self):
        """2: trabalhando; 1: esperando outra coisa (uma trava, um arquivo, a rede); 0: à toa, esperando toque."""
        s = open(f'/proc/{self.pid}/task/{self.pid}/syscall').read()
        return 2 if s.startswith('running') else 0 if int(s.split()[0]) in ESPERA else 1

    def pilha(self):
        """Para a linha principal por um instante e anota por onde ela está passando."""
        t = self.pid
        if libc.ptrace(SEIZE, t, None, None):
            return None
        try:
            libc.ptrace(INTERRUPT, t, None, None)
            _, st = os.waitpid(t, WALL)
            if not os.WIFSTOPPED(st):
                return None
            sinal = os.WSTOPSIG(st) if st >> 16 == 0 else 0
            regs = (ctypes.c_ulonglong * 27)()
            ok = libc.ptrace(GETREGS, t, None, ctypes.byref(regs)) == 0
            rbp, rip, rsp = regs[4], regs[16], regs[19]
            fim = (self.faixa(rsp) or (0, 0))[1]
            dados = os.pread(self.mem, min(fim - rsp, 1 << 19), rsp) if ok and fim else b''
        except (OSError, ChildProcessError):
            return None
        finally:
            libc.ptrace(DETACH, t, None, ctypes.c_void_p(locals().get('sinal', 0)))
        return self.anda(rip, rbp, rsp, dados)

    def anda(self, rip, rbp, rsp, dados):
        lido = lambda a: struct.unpack_from('<Q', dados, a - rsp)[0] if rsp <= a <= rsp + len(dados) - 8 else None
        codigo = lambda a: a and (f := self.faixa(a)) and f[2]
        out, fp = [rip], rbp
        if not codigo(lido(fp + 8) if fp % 8 == 0 else None):      # funções do Linux não guardam o quadro: acha o primeiro de verdade
            fp = next((a for a in range(rsp & ~7, rsp + min(len(dados), 8192) - 16, 8) if a < (lido(a) or 0) < rsp + len(dados) and codigo(lido(a + 8))), 0)
        while fp and len(out) < 200:
            volta, acima = lido(fp + 8), lido(fp)
            if not volta:
                break
            out.append(volta - 1)      # a chamada fica um byte antes da volta
            if not acima or acima <= fp:
                break
            fp = acima
        return out


def nomes(alvo, pcs, pasta):
    """Nome, arquivo e linha de cada endereço; do sistema fica só o nome da biblioteca."""
    root = subprocess.run(['wslpath', '-u', pasta], capture_output=True, text=True).stdout.strip() if pasta[1:2] == ':' else pasta
    res, meus = {}, {}
    for pc in pcs:
        img, soma = alvo.imagem(pc)
        res[pc] = {'nome': '', 'de': os.path.basename(img), 'arquivo': None, 'linha': None}
        if not img and (f := alvo.faixa(pc)) and f[2] and not f[3]:      # código criado na hora (o Dart): quem sabe o nome é o app
            res[pc]['pc'] = hex(pc)
        if '/Applications/' in img:
            meus.setdefault((img, soma), []).append(pc)
    with tempfile.TemporaryDirectory(dir='/dev/shm') as tmp:
        for k, ((img, soma), lista) in enumerate(meus.items()):
            deep = f'{tmp}/{k}.dSYM/Contents/Resources/DWARF/{os.path.basename(img)}'
            subprocess.run(['dsymutil', img, '-o', f'{tmp}/{k}.dSYM'], capture_output=True)
            asks = '\n'.join(hex(pc - soma) for pc in lista) + '\n'
            out = subprocess.run(['llvm-symbolizer', '--obj=' + (deep if os.path.isfile(deep) else img), '--output-style=JSON', '--no-inlines'], input=asks, capture_output=True, text=True).stdout
            got = [y for x in map(json.loads, filter(None, out.splitlines())) for y in (x if isinstance(x, list) else [x])]
            for pc, one in zip(lista, got):
                s = (one.get('Symbol') or [{}])[0]
                res[pc]['nome'] = s.get('FunctionName', '')
                if s.get('FileName', '').startswith(root + '/') and s.get('Line'):
                    res[pc].update(arquivo=s['FileName'][len(root) + 1:], linha=s.get('StartLine') or s['Line'], onde=s['Line'])
    swift = next((p for p in (os.path.join(d, 'swift-demangle') for d in toolchains()) if os.path.isfile(p)), None)
    todos = [p for p in res if res[p]['nome']]
    if swift and todos:
        out = subprocess.run([swift, '--simplified'], input='\n'.join(res[p]['nome'] for p in todos), capture_output=True, text=True).stdout.splitlines()
        for p, n in zip(todos, out):
            res[p]['nome'] = curto(n)[:200]
    return res


def main():
    app, pasta, quer = sys.argv[1:4]
    alvo, cpu, amostras, presa, livre, avisou = None, 0, [], None, 0, False
    tique, proximo = 0, time.monotonic()
    while True:
        if select.select([sys.stdin], [], [], max(0, proximo - time.monotonic()))[0]:
            break
        agora = time.monotonic()
        proximo = max(proximo + PASSO, agora)
        try:
            if not alvo:
                if agora >= tique:
                    tique = agora + TIQUE
                    p = acha(app)
                    if p:
                        alvo, amostras, presa = Alvo(p), [], None
                        cpu, visto = alvo.cpu()[0], agora
                    else:
                        fala(e='tique', t=int(time.time() * 1000), fechado=True)
                continue
            if agora >= tique:
                tique = agora + TIQUE
                c, linhas = alvo.cpu()
                fala(e='tique', t=int(time.time() * 1000), cpu=round(100 * (c - cpu) / max(agora - visto, .001)), mem=alvo.memoria(), linhas=linhas)
                cpu, visto = c, agora
            faz = alvo.ocupada()
            p = alvo.pilha() if faz and quer == 'pilha' else None
            # O iOS também dorme fora da espera normal; só é travada se foi o código da pessoa que mandou esperar.
            if faz == 1 and (quer != 'pilha' or p and sum('/Applications/' in alvo.imagem(x)[0] for x in p) <= 2):
                faz = 0
            if faz:
                livre = 0
                presa = presa or agora
                if quer == 'pilha':
                    if p:
                        amostras.append((int(time.time() * 1000), p))
                        del amostras[:-MAXIMO]
                    elif not avisou:
                        avisou = True
                        fala(e='aviso', texto='Não deu para ver as funções do app. Desligue o depurador e meça de novo.')
            elif presa:
                livre += 1
                if livre > 1:
                    ms = round((agora - presa - PASSO) * 1000)
                    if ms >= PRESA * 1000:
                        fala(e='travou', t=int(time.time() * 1000) - ms, ms=ms)
                    presa = None
        except (OSError, IndexError, ValueError):
            if alvo and not os.path.exists(f'/proc/{alvo.pid}'):
                os.close(alvo.mem)
                alvo = None      # o app fechou: espera abrir de novo
    fim = {'quadros': [], 'amostras': []}
    if alvo and amostras:
        fala(e='juntando')
        try:
            alvo.mapas()
        except OSError:
            pass
        n = nomes(alvo, {pc for _, p in amostras for pc in p}, pasta)
        lugar, quadros, marca = {}, [], lambda q: (q['nome'], q['de'], q['arquivo'], q.get('onde'), q.get('pc'))
        for _, p in amostras:
            for pc in p:
                q = n[pc]
                k = marca(q)
                if k not in lugar:
                    lugar[k] = len(quadros)
                    quadros.append(q)
        limpa = lambda ids: [x for i, x in enumerate(ids) if not i or x != ids[i - 1]]
        fim = {'quadros': quadros, 'amostras': [[t, limpa([lugar[marca(n[pc])] for pc in p])] for t, p in amostras]}
    fala(e='fim', **fim)


if __name__ == '__main__':
    main()
