#!/usr/bin/env python3
"""O que a câmera do iPhone mostra: uma paisagem, ou a foto ou o vídeo que a pessoa escolher.

camera.py ARQUIVO usa esse arquivo; camera.py --padrao volta para a paisagem. O motor lê sempre o mesmo caminho, então a troca vale
na próxima vez que o app abrir a câmera, sem religar o iPhone.
"""
import os, subprocess, sys

AQUI = os.path.dirname(os.path.abspath(__file__))
PASTA = os.path.expanduser('~/.local/share/nomac')
ATUAL = PASTA + '/camera-atual.mp4'      # sempre com nome de vídeo: o ffmpeg reconhece uma foto pelo conteúdo e repete do mesmo jeito
SEGUNDOS = 60                            # um vídeo mais longo é cortado aqui e recomeça


def padrao():
    antigas = [f'{PASTA}/camera.{x}' for x in ('jpg', 'png', 'mp4')]      # quem já tinha posto a sua à mão
    alvo = next(filter(os.path.isfile, antigas), os.path.join(AQUI, 'camera.jpg'))
    os.makedirs(PASTA, exist_ok=True)
    novo = f'{ATUAL}.{os.getpid()}'
    os.symlink(alvo, novo)
    os.replace(novo, ATUAL)


def atual():
    if os.path.islink(ATUAL) or not os.path.isfile(ATUAL):      # o atalho aponta para a pasta do NoMac, que muda com a versão
        padrao()
    return ATUAL


def escolhe(arquivo):
    if ':' in arquivo or '\\' in arquivo:
        arquivo = subprocess.run(['wslpath', '-u', arquivo], capture_output=True, text=True).stdout.strip()
    if not os.path.isfile(arquivo):
        sys.exit('O arquivo não foi encontrado.')
    subprocess.run(['bash', os.path.join(AQUI, 'media.sh')], stdin=subprocess.DEVNULL)
    env = dict(os.environ, PATH=os.environ.get('PATH', '/usr/bin:/bin') + f':{PASTA}/midia/bin')
    foto = os.path.splitext(arquivo)[1].lower() in ('.jpg', '.jpeg', '.png', '.webp', '.bmp', '.heic', '.gif')
    novo = f'{PASTA}/camera-{os.getpid()}.mp4'
    # O ffmpeg vira o que foi gravado com o celular de lado, o que o motor não faz sozinho.
    tamanho = "scale='trunc(iw*min(1,1920/max(iw,ih))/2)*2':'trunc(ih*min(1,1920/max(iw,ih))/2)*2'"
    quadros = [tamanho + (',loop=29:1:0,setpts=N/30/TB' if foto else ''), '-r', '30']
    try:
        r = subprocess.run(['ffmpeg', '-nostdin', '-y', '-v', 'error', '-i', arquivo, '-t', '1' if foto else str(SEGUNDOS), '-an', '-sn', '-vf', *quadros,
                            '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '14' if foto else '18', '-pix_fmt', 'yuv420p', novo],
                           env=env, stdin=subprocess.DEVNULL, capture_output=True, text=True)
        if r.returncode or not os.path.getsize(novo):
            sys.exit('Não foi possível usar esse arquivo na câmera.')
        os.replace(novo, ATUAL)
    except OSError:
        sys.exit('Não foi possível usar esse arquivo na câmera.')
    finally:
        if os.path.exists(novo):
            os.remove(novo)


if __name__ == '__main__':
    padrao() if sys.argv[1:] == ['--padrao'] else escolhe(sys.argv[1])
