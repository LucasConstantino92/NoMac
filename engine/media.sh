#!/usr/bin/env bash
# media.sh : prepara câmera, vídeo e som (ffmpeg) na primeira vez que um app os usa. Sem senha e sem instalar nada no Linux:
# os pacotes oficiais do Ubuntu ficam na pasta do NoMac.
set -o pipefail
M=$HOME/.local/share/nomac/midia; A=$(gcc -dumpmachine)
PATH=/usr/local/bin:/usr/bin:/bin
command -v ffmpeg >/dev/null && command -v ffprobe >/dev/null && exit 0
[ -f "$M/pronto" ] && exit 0
mkdir -p "$M/baixados" && cd "$M" || exit 1
exec 9>trava; flock -n 9 || exit 0
echo "Preparando câmera, vídeo e som (só na primeira vez)..."
p=$(apt-get install -s --no-install-recommends ffmpeg 2>/dev/null | awk '/^Inst/{print $2}')
[ -n "$p" ] && (cd baixados && echo $p | xargs -P 4 -n 8 apt-get download >/dev/null 2>&1) || { echo "Não foi possível baixar o suporte a câmera e vídeo."; exit 1; }
rm -rf raiz; mkdir -p raiz bin; for d in baixados/*.deb; do dpkg -x "$d" raiz || exit 1; done
for x in ffmpeg ffprobe; do
  printf '#!/bin/sh\n# Feito pelo NoMac (engine/media.sh)\nunset LD_PRELOAD\nR="%s"\nexport LD_LIBRARY_PATH="$R/usr/lib/%s:$R/usr/lib/%s/blas:$R/usr/lib/%s/lapack:$R/usr/lib/%s/pulseaudio"\nexec "$R/usr/bin/%s" "$@"\n' "$M/raiz" $A $A $A $A $x > bin/$x; chmod +x bin/$x
done
bin/ffmpeg -version >/dev/null 2>registro && bin/ffprobe -version >/dev/null 2>>registro || { head -2 registro; echo "Não foi possível preparar câmera e vídeo."; exit 1; }
rm -rf baixados; touch pronto; echo "Câmera, vídeo e som prontos."
