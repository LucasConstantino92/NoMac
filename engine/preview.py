#!/usr/bin/env python3
"""preview.py APP ARQUIVO APARELHO claro|escuro : desenha cada #Preview de um arquivo Swift, como o canvas do Xcode.

Saída: uma linha "NOMAC-PREVIA {json}" com a lista de prévias do app e uma por imagem pronta (PNG em base64).
Cada tela só é entregue quando parou de mudar.
"""
import base64, importlib.util, json, os, re, shutil, subprocess, sys, tempfile, threading, time

import fonts

app, wanted, device, look = sys.argv[1:5]
isim = os.path.realpath(shutil.which('isim'))
spec = importlib.util.spec_from_file_location('previas', os.path.join(os.path.dirname(isim), 'isim-preview.py'))
motor = importlib.util.module_from_spec(spec)
spec.loader.exec_module(motor)
lock = threading.Lock()
fontes = fonts.arruma()


def say(**o):
    with lock:
        print('NOMAC-PREVIA ' + json.dumps(o, ensure_ascii=False), flush=True)


def draw(n, p, folder, slots):
    with slots:
        shots = [f'{folder}/{n}-{i}.png' for i in range(12)]
        script = 'wait 0.55\n' + '\n'.join(f'shot {s}\nwait 0.15' for s in shots) + '\nquit'
        env = dict(os.environ, ISIM_DATA=f'{folder}/dados{n}', ISIM_PREVIEW=p['symbol'], ISIM_HEADLESS='1', ISIM_STANDALONE='1', ISIM_SCRIPT=script, ISIM_DEVICE=device, ISIM_OS_VERSION='26', **fontes)
        if look == 'escuro':
            env['ISIM_APPEARANCE'] = 'dark'
        os.makedirs(env['ISIM_DATA'], exist_ok=True)
        said = open(f'{folder}/{n}.log', 'w+b')
        run = subprocess.Popen([isim, 'run', p['bundle']], env=env, stdout=said, stderr=subprocess.STDOUT, start_new_session=True)
        best, end = None, time.time() + 12
        while time.time() < end:
            ready = [s for s in shots if os.path.isfile(s)]
            whole = [b for b in (open(s, 'rb').read() for s in ready[-2:]) if b.endswith(b'IEND\xaeB`\x82')]
            if whole:
                best = whole[-1]
            if len(whole) == 2 and whole[0] == whole[1] or run.poll() is not None:
                break
            time.sleep(0.03)
        gone = run.poll()
        if gone is None:
            os.killpg(run.pid, 9)
        run.wait()
        said.seek(0)
        text = said.read().decode('utf-8', 'replace')
        why = re.findall(r'(?:Fatal error: |reason: )(.+)', text)
        if best is None or gone not in (None, 0):
            say(n=n, erro=why[-1].strip()[:300] if why else 'A prévia fechou antes de aparecer.')
        else:
            say(n=n, png=base64.b64encode(best).decode())


found = motor.all_previews(app)
base = os.path.basename(wanted)
mine = [p for p in found if os.path.basename(p['file']) == base][:8]
say(lista=[{'n': n, 'nome': p['name'], 'linha': p['line']} for n, p in enumerate(mine)], outros=sorted({os.path.basename(p['file']) for p in found} - {base}))
with tempfile.TemporaryDirectory(prefix='nomac-previa-', dir='/dev/shm' if os.path.isdir('/dev/shm') else None) as folder:
    slots = threading.Semaphore(3)
    jobs = [threading.Thread(target=draw, args=(n, p, folder, slots)) for n, p in enumerate(mine)]
    for j in jobs:
        j.start()
    for j in jobs:
        j.join()
