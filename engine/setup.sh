#!/usr/bin/env bash
# Prepara o Linux para o NoMac. Pode rodar de novo sem problema: só instala o que falta.
set -uo pipefail
VERSAO=0.36.0
PACOTES="clang lld llvm build-essential pkg-config fontconfig adwaita-icon-theme imagemagick rsync curl unzip zip gnupg libcurl4-openssl-dev libpython3-dev libxml2-dev libncurses-dev libncurses6 libz3-dev zlib1g-dev git python3 xz-utils file procps"
export PATH=$HOME/.local/bin:$PATH
L=${1:-pt}   # pt, en ou es
d() { case $L in en) echo "$2";; es) echo "$3";; *) echo "$1";; esac; }
fim() { echo; echo "$1"; [ -t 0 ] && read -rp "$(d "Aperte Enter para fechar." "Press Enter to close." "Pulsa Enter para cerrar.")"; exit "$2"; }

# Um programa pode vir dentro de outro pacote (pkg-config vem no pkgconf): vale o que os instalados dizem oferecer.
ha=$(dpkg-query -W -f='${db:Status-Status}|${Package}, ${Provides}\n' 2>/dev/null | sed -n 's/^installed|//p' | tr ',' '\n' | sed 's/(.*//; s/ //g')
tem() { grep -qxF -- "$1" <<< "$ha"; }
# Linux da própria pessoa: "falta" só confere (sai com 3 se faltar algo, 4 se não houver apt); "sistema" instala, já como administrador.
case "${2:-}" in falta|sistema)
  command -v apt-get >/dev/null && command -v dpkg >/dev/null || exit 4
  faltam=(); for p in $PACOTES ${3:-}; do tem "$p" || faltam+=("$p"); done
  [ ${#faltam[@]} -gt 0 ] || exit 0
  [ "$2" = sistema ] || { echo "${faltam[*]}"; exit 3; }
  export DEBIAN_FRONTEND=noninteractive; apt-get update -q && apt-get install -y --no-install-recommends "${faltam[@]}"; exit;;
esac
faltam=()
for p in $PACOTES; do tem "$p" || faltam+=("$p"); done
if [ ${#faltam[@]} -gt 0 ]; then
  d "1 de 3: ferramentas do Linux. Digite a senha do Linux se for pedida (ela não aparece na tela)." "1 of 3: Linux tools. Type your Linux password if asked (it does not show on screen)." "1 de 3: herramientas de Linux. Escribe la contraseña de Linux si se pide (no aparece en pantalla)."
  # aberto pelo NoMac não há onde digitar senha: avisa com o código 3
  [ "${2:-}" != janela ] || sudo -n true 2>/dev/null || exit 3
  export DEBIAN_FRONTEND=noninteractive; sudo apt-get update -q && sudo -E apt-get install -y --no-install-recommends "${faltam[@]}" || fim "$(d "Não foi possível instalar as ferramentas." "The tools could not be installed." "No se pudieron instalar las herramientas.")" 1
fi
if ! isim version 2>/dev/null | grep -q .; then
  d "2 de 3: motor de simulação." "2 of 3: simulation engine." "2 de 3: motor de simulación."
  tmp=$(mktemp) && curl -fsSL "https://raw.githubusercontent.com/kolabs-dev/isim/v$VERSAO/install.sh" -o "$tmp" \
    && bash "$tmp" "$VERSAO" --no-desktop || fim "$(d "Não foi possível instalar o motor de simulação." "The simulation engine could not be installed." "No se pudo instalar el motor de simulación.")" 1
  rm -f "$tmp"
fi
if ! isim toolchain status >/dev/null 2>&1; then
  d "3 de 3: compilador Swift, cerca de 1 GB." "3 of 3: Swift compiler, about 1 GB." "3 de 3: compilador Swift, cerca de 1 GB."
  isim toolchain install
  isim toolchain status || fim "$(d "Não foi possível instalar o Swift." "Swift could not be installed." "No se pudo instalar Swift.")" 1
fi
fim "$(d "PRONTO: o ambiente está preparado. Volte para o NoMac." "DONE: everything is set up. Go back to NoMac." "LISTO: el entorno está preparado. Vuelve a NoMac.")" 0
