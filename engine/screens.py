#!/usr/bin/env python3
"""Instala no motor a tela inicial e os apps do NoMac (engine/screens). Compila uma vez e só repete se algo mudar."""
import glob, hashlib, json, os, shutil, subprocess, sys

AQUI = os.path.join(os.path.dirname(os.path.realpath(__file__)), 'screens')
PRONTO = os.path.expanduser('~/.local/share/nomac/telas')
TROCADOS = {'Safari': 'safari', 'Settings': 'settings', 'MobileSMS': 'messages', 'Shortcuts': 'shortcuts'}


def troca(origem, destino):
    """copia por cima, guardando o arquivo original ao lado na primeira vez"""
    if os.path.exists(destino) and not os.path.exists(destino + '.original'):
        shutil.copy2(destino, destino + '.original')
    shutil.copy2(origem, destino + '.novo')
    os.replace(destino + '.novo', destino)      # troca inteira: um aparelho já ligado segue com o antigo


def completa(destino, pares):
    """junta os nossos textos aos que o motor já traz; os nossos vêm depois e valem"""
    if not pares:
        return
    base = ''
    if os.path.exists(destino) and not os.path.exists(destino + '.original'):
        shutil.copy2(destino, destino + '.original')
    if os.path.exists(destino + '.original'):
        with open(destino + '.original', encoding='utf-8') as f:
            base = f.read().rstrip() + '\n'
    os.makedirs(os.path.dirname(destino), exist_ok=True)
    with open(destino, 'w', encoding='utf-8') as f:
        f.write(base + ''.join(f'"{k}" = "{v}";\n' for k, v in pares.items()))


def main(avisa=print):
    motor = os.path.dirname(os.path.dirname(os.path.realpath(os.path.expanduser('~/.local/bin/isim'))))
    apps = os.path.join(motor, 'sdk', 'Applications')
    h = hashlib.sha256(motor.encode())
    for f in sorted(glob.glob(AQUI + '/**/*', recursive=True)):
        if os.path.isfile(f):
            with open(f, 'rb') as x:
                h.update(os.path.relpath(f, AQUI).encode() + b'\0' + x.read())
    marca, atual = os.path.join(apps, '.nomac'), h.hexdigest()
    if os.path.exists(marca) and open(marca).read() == atual:
        return
    avisa('Preparando a tela do iPhone (só quando ela muda)...')
    shutil.rmtree(PRONTO, ignore_errors=True)
    r = subprocess.run(['bash', AQUI + '/build.sh', PRONTO], stdin=subprocess.DEVNULL, capture_output=True, text=True)
    if r.returncode:
        raise RuntimeError((r.stdout + r.stderr).strip()[-600:])
    for n in ('SpringBoard', 'wallpaper.png'):
        troca(os.path.join(PRONTO, n), os.path.join(apps, 'SpringBoard.app', n))
    for app, icone in TROCADOS.items():
        if os.path.isdir(f'{apps}/{app}.app'):
            troca(f'{AQUI}/icons/{icone}.png', f'{apps}/{app}.app/icon.png')
    for app in glob.glob(PRONTO + '/*.app'):
        shutil.copytree(app, os.path.join(apps, os.path.basename(app)), dirs_exist_ok=True)
    for idioma in ('pt-BR', 'en', 'es'):
        with open(f'{AQUI}/{idioma}.json', encoding='utf-8') as f:
            textos = json.load(f)
        for app in ('SpringBoard', 'Settings'):
            completa(f'{apps}/{app}.app/{idioma}.lproj/Localizable.strings', textos[app])
        for app, nome in textos['nomes'].items():
            if os.path.isdir(f'{apps}/{app}.app'):
                completa(f'{apps}/{app}.app/{idioma}.lproj/InfoPlist.strings', {'CFBundleDisplayName': nome})
    with open(marca, 'w') as f:
        f.write(atual)


if __name__ == '__main__':
    try:
        main()
    except Exception as e:
        sys.exit(f'Não foi possível preparar a tela do iPhone: {e}')
