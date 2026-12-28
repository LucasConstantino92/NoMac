#!/usr/bin/env python3
"""Roda no Linux ao lado do isim: liga o aparelho sem janela, manda a tela para o NoMac e repassa os toques.

Entrada (uma linha JSON por pedido): {"cmd": "home"}, {"toque": ["d 10 20", "u 10 20"]} (ver touch.c) ou {"app": "/caminho/App.app"}
Saída: blocos [tipo: 1 byte][tamanho: 4 bytes][conteúdo], com tipo F (quadro, só com as faixas que mudaram; ver touch.c) ou L (linha de registro).
"""
import hashlib, json, mmap, os, plistlib, select, shutil, struct, subprocess, sys, tempfile, threading, time

import camera
import fonts
import motion
import net
import screens

AQUI = os.path.dirname(os.path.abspath(__file__))
ISIM = os.path.expanduser('~/.local/bin/isim')
FAST, IDLE = 0.0, 0.2          # pausa entre quadros: com a tela mudando / parada
out_lock = threading.Lock()


def send(kind, data):
    with out_lock:
        sys.stdout.buffer.write(kind + struct.pack('>I', len(data)) + data)
        sys.stdout.buffer.flush()


def log(text):
    send(b'L', text.encode())


def marca(*fontes):
    """Muda quando a fonte ou o motor muda."""
    conta = hashlib.sha256(os.path.realpath(ISIM).encode())
    for fonte in fontes:
        with open(os.path.join(AQUI, fonte), 'rb') as f:
            conta.update(f.read())
    return conta.hexdigest()[:12]


def biblioteca(fonte, nome, *mais):
    """Compila um pedaço em C que entra no motor; o nome leva a marca da fonte, para uma versão nova do NoMac valer."""
    try:
        with open(os.path.join(AQUI, fonte), 'rb') as f:
            saida = os.path.expanduser(f'~/.local/share/nomac/depurador/{nome}-{hashlib.sha256(f.read()).hexdigest()[:12]}.so')
        if not os.path.isfile(saida):
            os.makedirs(os.path.dirname(saida), exist_ok=True)
            novo = f'{saida}.{os.getpid()}'
            subprocess.run(['clang', '-shared', '-fPIC', '-O2', os.path.join(AQUI, fonte), '-o', novo, *mais], capture_output=True, timeout=30, check=True)
            os.replace(novo, saida)
        return saida
    except (OSError, subprocess.SubprocessError):
        return ''


class SemToque:
    """Sem a peça do toque ao vivo o motor só recebe o gesto inteiro: junta tudo e manda quando o dedo solta."""
    def __init__(self, command):
        self.command, self.inicio, self.t = command, None, 0

    def __call__(self, eventos):
        for e in eventos:
            tipo, x, y, *resto = e.split()
            if tipo == 'd':
                self.inicio, self.t = (x, y), time.time()
            elif tipo == 'w':
                self.command(f'scroll {x} {y} {resto[0]} {resto[1]} 0.05')
            elif tipo == 'u' and self.inicio:
                (a, b), s, self.inicio = self.inicio, time.time() - self.t, None
                if abs(float(x) - float(a)) + abs(float(y) - float(b)) > 6:
                    self.command(f'drag {a} {b} {x} {y} {min(max(s, 0.08), 0.6):.2f}')
                elif s > 0.45:
                    self.command(f'longdrag {a} {b} {a} {b} {min(s, 2):.2f} 0.01')
                else:
                    self.command(f'tap {a} {b}')


def main():
    idioma = next((a[9:] for a in sys.argv[1:] if a.startswith('--idioma=')), 'pt')
    extra = '--extra' in sys.argv      # aparelho ao lado do principal (core/sizes.js): começa limpo e não deixa nada para trás
    ajuste = json.loads(next((a[9:] for a in sys.argv[1:] if a.startswith('--ajuste=')), '{}'))
    device, first_app = ([a for a in sys.argv[1:] if not a.startswith('--')] + [''])[:2]      # sem app: liga só o iPhone
    lingua, regiao, relogio = {'en': ('en-US', 'en_US', '12'), 'es': ('es-ES', 'es_ES', '24')}.get(idioma, ('pt-BR', 'pt_BR', '24'))
    try:
        screens.main(log)
    except Exception as e:                  # só aparência: o aparelho liga do mesmo jeito
        log(f'A tela inicial ficou sem os acertos do NoMac: {e}')
    tmp = tempfile.mkdtemp(prefix='nomac-', dir='/dev/shm')
    fifo, shot = tmp + '/controle', tmp + '/tela.png'
    os.mkfifo(fifo)
    env = dict(os.environ, ISIM_SHOT_SCALE='2', ISIM_LANGUAGES=lingua, ISIM_LOCALE=regiao, ISIM_HOUR_CYCLE=relogio, ISIM_NO_HANG_WATCHDOG='1',      # parado no depurador não é travado
               ISIM_DATA=os.environ.get('NOMAC_DADOS', os.path.expanduser('~/.local/share/nomac')))
    if extra:
        pasta = os.path.expanduser('~/.local/share/nomac/tamanhos')
        for velha in os.listdir(pasta) if os.path.isdir(pasta) else []:      # de um aparelho que não terminou direito
            if not os.path.exists('/proc/' + velha.rsplit('-', 1)[-1]):
                shutil.rmtree(f'{pasta}/{velha}', ignore_errors=True)
        env.update(ISIM_DATA=f'{pasta}/{os.path.basename(device)}-{os.getpid()}', NOMAC_EXTRA=os.path.basename(device))
        os.makedirs(env['ISIM_DATA'])
    env.update(fonts.arruma())
    env['PATH'] = env.get('PATH', '/usr/bin:/bin') + ':' + os.path.expanduser('~/.local/share/nomac/midia/bin')      # media.sh
    env.setdefault('ISIM_CAMERA', camera.atual())
    # Correções do motor para React Native: texto em várias linhas de execução e emoji (ver rn/env.sh).
    fix = next((p for p in map(os.path.expanduser, ('~/.local/share/nomac/rn/compat/nomac_trava.so', '~/.local/share/nomac/flutter/apoio/compat/nomac_trava.so')) if os.path.isfile(p)), '')
    permite = os.path.expanduser('~/.local/share/nomac/depurador/permite.so')      # deixa medir e depurar os apps
    if not os.path.isfile(permite):
        os.makedirs(os.path.dirname(permite), exist_ok=True)
        try:
            subprocess.run(['clang', '-shared', '-fPIC', '-O1', os.path.join(AQUI, 'debug', 'allow.c'), '-o', permite], capture_output=True, timeout=20)
        except (OSError, subprocess.SubprocessError):
            pass
    pre = [f for f in (fix, permite) if f and os.path.isfile(f)]
    ao_vivo, toque, tela = biblioteca('touch.c', 'toque', '-ldl', '-lpthread'), tmp + '/toque', tmp + '/tela'
    if ao_vivo:
        pre.append(ao_vivo)
        os.mkfifo(toque)
        os.mkfifo(tela)
        env.update(NOMAC_TOQUE=toque, NOMAC_TELA=tela, SDL_VIDEODRIVER='offscreen', SDL_VIDEO_DRIVER='offscreen', ISIM_CHROME='0', ISIM_MUTE='1')
        env.pop('ISIM_ZOOM', None)
    rede = None
    freio = biblioteca('net.c', 'rede', '-ldl', '-lpthread')
    if freio:
        pre.append(freio)
        rede = net.Rede(tmp + '/rede')
        env['NOMAC_REDE'] = tmp + '/rede'
    movimento = motion.Movimento(tmp + '/movimento')
    env['NOMAC_MOVIMENTO'] = tmp + '/movimento'
    sensores = os.path.expanduser('~/.local/share/nomac/movimento/' + marca('motion/CoreMotion.swift', 'motion/Extras.swift', 'motion/motion.sh') + '/libswiftCoreMotion.dylib')
    desvio = biblioteca('motion/motion.c', 'movimento', '-ldl', '-fno-delete-null-pointer-checks')
    if desvio:
        pre.append(desvio)
        env['NOMAC_COREMOTION'] = sensores
    if pre:
        env['LD_PRELOAD'] = ':'.join(pre)
    flag = env['ISIM_DATA'] + '/depurar-espera'      # existe enquanto o app deve esperar o depurador (engine/debug/wait.c)
    if os.path.exists(flag):
        os.remove(flag)
    control = os.open(fifo, os.O_RDWR)      # leitura e escrita: abrir não trava e o aparelho nunca vê fim de arquivo
    dedo, quadros = [os.open(f, os.O_RDWR) for f in (toque, tela)] if ao_vivo else (None, None)
    busy_until = [time.time() + 5]
    open_bundle = [None]
    opened, sem_janela = threading.Event(), threading.Event()

    def command(text):
        busy_until[0] = time.time() + 1.5
        os.write(control, (text.replace('\n', ' ') + '\n').encode())

    def ajusta(novo, avisa=True):
        """Internet e acessibilidade (core/simulate.js). Os Ajustes do iPhone ficam neste arquivo; cada app lê de novo quando algum muda pelo aparelho."""
        if rede:
            rede.muda(novo.get('rede', 'normal'))
        arquivo = env['ISIM_DATA'] + '/Library/Preferences/.GlobalPreferences.plist'
        try:
            with open(arquivo, 'rb') as f:
                antes = plistlib.load(f)
        except (OSError, plistlib.InvalidFileException, ValueError):
            antes = {}
        letra = novo.get('letra', 'L')
        quer = {'ISIMContentSizeCategory': f'UICTContentSizeCategory{letra}' if letra != 'L' else None, 'ISIMBoldText': novo.get('negrito'),
                'ISIMIncreaseContrast': novo.get('contraste'), 'ISIMReduceMotion': novo.get('movimento')}
        depois = {**{k: v for k, v in antes.items() if k not in quer}, **{k: v for k, v in quer.items() if v}}
        if depois == antes:
            return
        os.makedirs(os.path.dirname(arquivo), exist_ok=True)
        with open(arquivo + '.novo', 'wb') as f:
            plistlib.dump(depois, f)
        os.replace(arquivo + '.novo', arquivo)
        if avisa:
            command('contrast ' + ('on' if novo.get('contraste') else 'off'))

    ajusta(ajuste, avisa=False)
    movimento.vai(*ajuste.get('posicao', ()))
    sem_toque = SemToque(command)

    def tocar(eventos):
        if ao_vivo and not sem_janela.is_set():
            os.write(dedo, ''.join(e + '\n' for e in eventos).encode())
        else:
            sem_toque(eventos)

    def usa(app, framework):
        nome = os.path.splitext(os.path.basename(app))[0]
        partes = [f'{app}/{nome}', f'{app}/{nome}.debug.dylib']
        for pasta, _, arquivos in os.walk(app + '/Frameworks'):
            if os.path.basename(pasta) == 'Flutter.framework':      # ele cita o WebKit mesmo quando o app não abre página nenhuma; quem abre é o plugin, dentro do app
                continue
            partes += [f'{pasta}/{a}' for a in arquivos if a.endswith('.dylib') or a == os.path.basename(pasta)[:-10]]
        for f in partes:
            try:
                with open(f, 'rb') as b, mmap.mmap(b.fileno(), 0, access=mmap.ACCESS_READ) as m:
                    if any(m.find(c.encode(), 0, 1 << 20) >= 0 for c in (f'/{framework}.framework/{framework}\0', f'/libswift{framework}.dylib\0')):      # o que ele carrega fica no começo
                        return True
            except (OSError, ValueError):
                pass
        return False

    def prepara(script, *mais):
        try:
            p = subprocess.Popen(['bash', os.path.join(AQUI, script), *mais], stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
            for linha in p.stdout:
                log(linha.rstrip())
            p.wait()
        except Exception as e:      # sem isso o app abre do mesmo jeito
            log(f'{script}: {e}')

    def extras(app):
        """O que o motor pede ao Linux e só alguns apps usam vem na primeira vez: páginas web (WebKit); câmera, vídeo e som (ffmpeg)."""
        if usa(app, 'WebKit'):
            prepara('web.sh')
        if usa(app, 'AVFoundation') or usa(app, 'AVKit'):
            prepara('media.sh')
        if desvio and not os.path.isfile(sensores) and usa(app, 'CoreMotion'):
            prepara('motion/motion.sh', sensores)

    def install(app):
        extras(app)
        with open(app + '/Info.plist', 'rb') as f:
            bundle = plistlib.load(f)['CFBundleIdentifier']
        r = subprocess.run([ISIM, 'install', app], env=env, stdin=subprocess.DEVNULL, capture_output=True, text=True)
        if r.returncode:
            log((r.stdout + r.stderr).strip() or 'Não foi possível instalar o app.')
            return None
        return bundle

    def open_app(app, espera=False):
        if open_bundle[0]:
            command('terminate ' + open_bundle[0])
            time.sleep(0.3)
        bundle = install(app)
        if bundle:
            open_bundle[0] = bundle
            # A tela inicial pode ainda não conhecer o app recém-instalado: repete até ele abrir.
            opened.clear()
            if espera:
                open(flag, 'w').close()
            for _ in range(8):
                command('launch ' + bundle)
                if opened.wait(1):
                    return
            log('O app foi instalado, mas não abriu. Toque no ícone dele na tela inicial.')

    phone = subprocess.Popen([ISIM, 'boot', '--device', device, '--os', '26', *([] if ao_vivo else ['--headless']), '--control', fifo], env=env,
                             stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)

    def read_log():
        for line in phone.stdout:
            text = line.decode('utf-8', 'replace').rstrip()
            if 'isim: launching' in text and f'({open_bundle[0]})' in text:
                opened.set()
            if ao_vivo and ('isim shell: SDL_' in text or 'no window surface' in text):
                sem_janela.set()
            if 'isim host: screenshot' not in text:
                log(text)

    def le_tela():
        """Manda os elementos da tela, com posição e tamanho (core/layout.js)."""
        saida, texto, antes = f'{tmp}/layout-{time.time_ns()}', '', None
        if open_bundle[0]:
            command('dump ' + saida)
            fim = time.time() + 3
            while time.time() < fim:
                time.sleep(0.05)
                try:
                    with open(saida, encoding='utf-8', errors='replace') as f:
                        texto = f.read()
                except FileNotFoundError:
                    continue
                if texto and texto == antes:      # parou de crescer
                    break
                antes = texto
            if os.path.exists(saida):
                os.remove(saida)
        aberto = (texto.split('\n', 1)[0].split('\t') + [''] * 7)[6]
        log('NOMAC-LAYOUT ' + json.dumps(texto if aberto and aberto == open_bundle[0] else ''))

    def read_input():
        for line in sys.stdin:
            try:
                msg = json.loads(line)
                if 'toque' in msg:
                    tocar(msg['toque'])
                elif 'app' in msg:
                    open_app(msg['app'], msg.get('espera'))
                elif 'ajuste' in msg:
                    ajusta(msg['ajuste'])
                elif 'posicao' in msg:
                    movimento.vai(*msg['posicao'])
                elif 'layout' in msg:
                    threading.Thread(target=le_tela, daemon=True).start()
                elif 'push' in msg:
                    if not open_bundle[0]:
                        log('Execute um app antes de mandar uma notificação.')
                        continue
                    name = f'{tmp}/aviso-{time.time_ns()}.apns'
                    with open(name, 'w', encoding='utf-8') as f:
                        json.dump(msg['push'], f, ensure_ascii=False)
                    command(f'push {open_bundle[0]} {name}')
                else:
                    if msg['cmd'] == 'shake':
                        movimento.sacudir()
                    command(msg['cmd'])
            except Exception as e:
                log(f'Pedido ignorado: {e}')
        phone.terminate()                   # o NoMac fechou

    threading.Thread(target=read_log, daemon=True).start()
    last, started = None, False

    def comeca():
        threading.Thread(target=lambda: (first_app and open_app(first_app, '--espera' in sys.argv), read_input()), daemon=True).start()

    try:
        resto = b''
        while ao_vivo and phone.poll() is None and not sem_janela.is_set():      # cada quadro novo chega sozinho
            if not select.select([quadros], [], [], 0.5)[0]:
                continue
            resto += os.read(quadros, 1 << 20)
            while len(resto) >= 4 and len(resto) >= 4 + int.from_bytes(resto[:4], 'big'):
                fim = 4 + int.from_bytes(resto[:4], 'big')
                send(b'F', resto[4:fim])
                resto = resto[fim:]
                if not started:
                    started = True
                    comeca()
        while phone.poll() is None:
            os.write(control, f'shot {shot}\n'.encode())
            begin, frame = time.time(), None
            while time.time() - begin < 3 and phone.poll() is None:
                try:
                    with open(shot, 'rb') as f:
                        data = f.read()
                    if data[-8:-4] == b'IEND':
                        frame = data
                        os.remove(shot)
                        break
                except FileNotFoundError:
                    pass
                time.sleep(0.002)
            if frame and frame != last:
                last = frame
                busy_until[0] = max(busy_until[0], time.time() + 0.5)
                larga, alta = struct.unpack('>II', frame[16:24])
                send(b'F', struct.pack('>HHHHI', larga, alta, 1, 0, len(frame)) + frame)
            if frame and not started:
                started = True
                comeca()
            time.sleep(FAST if time.time() < busy_until[0] else IDLE)
    except BrokenPipeError:
        pass
    finally:
        if phone.poll() is None:
            phone.terminate()
            try:
                phone.wait(3)
            except subprocess.TimeoutExpired:
                phone.kill()
        shutil.rmtree(tmp, ignore_errors=True)
        if extra:
            shutil.rmtree(env['ISIM_DATA'], ignore_errors=True)
    os._exit(0 if phone.returncode in (0, -15) else 1)


main()
