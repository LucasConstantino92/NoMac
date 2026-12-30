#!/usr/bin/env python3
"""crashes.py lista | ver ARQUIVO PASTA | limpar : os relatórios de falha dos apps do iPhone, com a linha do código quando dá.

Saída: uma linha JSON.
"""
import json, os, re, subprocess, sys, tempfile

HOME = os.environ.get('NOMAC_DADOS', os.path.expanduser('~/.local/share/nomac'))
PASTA = HOME + '/Library/Logs/DiagnosticReports'
MOTIVO = {'SIGILL': 'Erro do Swift: valor nil, índice fora da lista ou conta que passou do limite', 'SIGTRAP': 'Erro do Swift', 'SIGSEGV': 'Uso de memória inválida', 'SIGBUS': 'Uso de memória inválida', 'SIGABRT': 'O app se encerrou por um erro', 'SIGFPE': 'Conta inválida'}


def ler(nome):
    head, body = open(f'{PASTA}/{nome}', encoding='utf-8', errors='replace').read().split('\n', 1)
    return json.loads(head), json.loads(body)


def resumo(nome):
    h, b = ler(nome)
    why = ' '.join(x for v in (b.get('asi') or {}).values() for x in v) or (b.get('exceptionReason') or {}).get('composed_message') or b.get('isimExceptionReason') or ''
    kind = b.get('isimExceptionType') if isinstance(b.get('isimExceptionType'), str) and b['isimExceptionType'].startswith('NS') else ''
    sig = (b.get('exception') or {}).get('signal', '')
    return {'arquivo': nome, 'app': b.get('procName', ''), 'quando': b.get('captureTime', '')[:19], 'motivo': MOTIVO.get(sig, sig), 'texto': (f'{kind}: ' if kind else '') + why}, b


def curto(name):
    """'closure #1 in ContentView.body.getter' vira 'ContentView.body {…}'."""
    inner = re.match(r'(?:(?:partial apply for |implicit )*closure #\d+ in )+', name)
    name = re.sub(r'\.(getter|setter|modify|read)$', '', name[inner.end():] if inner else name)
    return name + ' {…}' if inner else name


def uuid(path):
    out = subprocess.run(['llvm-objdump', '--macho', '--private-headers', path], capture_output=True, text=True, errors='replace').stdout
    m = re.search(r'uuid ([0-9A-Fa-f-]{36})', out)
    return m and m[1].upper()


def ver(nome, pasta):
    r, b = resumo(nome)
    root = subprocess.run(['wslpath', '-u', pasta], capture_output=True, text=True).stdout.strip() if re.match(r'^[A-Za-z]:', pasta or '') else pasta or '-'
    t = next((x for x in b['threads'] if x.get('triggered')), b['threads'][0])
    images, frames, mine = b['usedImages'], [], {}
    for f in t['frames'][:60]:
        i = images[f['imageIndex']] if f.get('imageIndex') is not None and f['imageIndex'] < len(images) else {}
        frames.append({'nome': f.get('symbol') or hex(f.get('imageOffset', 0)), 'de': i.get('name', ''), 'arquivo': None, 'linha': None})
        if i.get('path', '').startswith(HOME + '/Applications/'):
            mine.setdefault(f['imageIndex'], []).append((len(frames) - 1, f['imageOffset']))
    with tempfile.TemporaryDirectory(dir='/dev/shm') as tmp:
        for k, places in mine.items():
            path = images[k]['path']
            if not os.path.isfile(path) or uuid(path) != images[k].get('uuid', '').upper():      # o app já foi recompilado
                continue
            dsym = f'{tmp}/{k}.dSYM'
            subprocess.run(['dsymutil', path, '-o', dsym], capture_output=True)
            deep = f'{dsym}/Contents/Resources/DWARF/{os.path.basename(path)}'
            if not os.path.isfile(deep):
                continue
            # o endereço de um quadro de cima é o da volta: a chamada está um byte antes
            asks = [hex(0x100000000 + off - (1 if n else 0)) for n, off in places]
            out = subprocess.run(['llvm-symbolizer', '--obj=' + deep, '--output-style=JSON', '--no-inlines', *asks], capture_output=True, text=True).stdout
            got = [y for x in map(json.loads, out.splitlines()) for y in (x if isinstance(x, list) else [x])]
            for (n, _), one in zip(places, got):
                s = (one.get('Symbol') or [{}])[0]
                if s.get('FileName', '').startswith(root + '/') and s.get('Line'):
                    frames[n].update(arquivo=s['FileName'][len(root) + 1:], linha=s['Line'])
    names = [f['nome'] for f in frames]
    swift = next((p for p in (os.path.join(d, 'swift-demangle') for d in toolchains()) if os.path.isfile(p)), None)
    if swift:
        names = subprocess.run([swift, '--simplified'], input='\n'.join(names), capture_output=True, text=True).stdout.splitlines()
    for f, n in zip(frames, names):
        f['nome'] = curto(n)[:200]
    return {**r, 'quadros': frames}


def toolchains():
    base = os.path.expanduser('~/.local/share/swiftly/toolchains')
    return [f'{base}/{d}/usr/bin' for d in sorted(os.listdir(base))] if os.path.isdir(base) else []


def lista():
    out = []
    names = [f for f in os.listdir(PASTA) if f.endswith('.ips')] if os.path.isdir(PASTA) else []
    for n in sorted(names, key=lambda f: os.path.getmtime(f'{PASTA}/{f}'), reverse=True)[:20]:
        try:
            out.append(resumo(n)[0])
        except (ValueError, KeyError, OSError):
            pass
    return out


if __name__ == '__main__':
    cmd = sys.argv[1] if len(sys.argv) > 1 else ''
    if cmd == 'lista':
        r = lista()
    elif cmd == 'ver' and re.fullmatch(r'[^/]+\.ips', sys.argv[2]):
        r = ver(sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else '')
    elif cmd == 'limpar':
        for n in os.listdir(PASTA) if os.path.isdir(PASTA) else []:
            if n.endswith('.ips'):
                os.remove(f'{PASTA}/{n}')
        r = []
    else:
        sys.exit('uso: crashes.py lista | ver ARQUIVO PASTA | limpar')
    print('NOMAC-FALHAS ' + json.dumps(r, ensure_ascii=False))
