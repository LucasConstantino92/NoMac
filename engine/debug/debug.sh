#!/usr/bin/env bash
# debug.sh preparar            : deixa prontas as peças do depurador de Swift e diz onde elas estão
# debug.sh swift APP PASTA     : liga o depurador ao app que vai abrir (conversa por entrada e saída; ver debugger.py)
set -uo pipefail
AQUI=$(cd "$(dirname "$(readlink -f "$0")")" && pwd); P=$HOME/.local/share/nomac/depurador
export PATH=$HOME/.local/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin ISIM_DATA=${NOMAC_DADOS:-$HOME/.local/share/nomac}
falha() { echo "$1"; exit 1; }
TC=$(ls -d "$HOME"/.local/share/swiftly/toolchains/*/usr 2>/dev/null | tail -1)

pecas() {
  local marca; mkdir -p "$P"; exec 9>"$P/trava"; flock 9
  marca=$(cat "$AQUI"/{Inspect.swift,wait.c,allow.c,missing.c} | sha256sum | cut -c1-16)-$(basename "$(dirname "$(dirname "$(readlink -f "$HOME/.local/bin/isim")")")")
  if [ "$(cat "$P/marca" 2>/dev/null)" != "$marca" ]; then
    clang -shared -fPIC -O1 "$AQUI/allow.c" -o "$P/permite.so" || falha "Não foi possível preparar o depurador."
    { isim swiftc -module-name NoMacVer -parse-as-library -O -c "$AQUI/Inspect.swift" -o "$P/Ver.o" && isim cc -w -c "$AQUI/wait.c" -o "$P/espera.o" && isim cc -w -c "$AQUI/missing.c" -o "$P/faltam.o"; } > "$P/pecas.log" 2>&1 || falha "Não foi possível preparar o depurador."
    echo "$marca" > "$P/marca"
  fi
  flock -u 9
}
xml() { (cd "$1" && apt-get download libxml2-16 >/dev/null 2>&1 && for f in libxml2*.deb; do dpkg -x "$f" x; done && cp -L x/usr/lib/*/libxml2.so.16 "$2/libxml2.so.2"); }
# O baixador de pacotes do Swift também pede a libxml2 daquele Ubuntu. Sem internet segue sem ela: só os pacotes de terceiros ficam de fora.
pacotes() {
  mkdir -p "$P/xml"; [ -n "$TC" ] && [ -x "$TC/bin/swift-package" ] || return 0
  LD_LIBRARY_PATH=$P/xml ldd "$TC/bin/swift-package" 2>/dev/null | grep -q 'libxml2\.so\.2 => not found' || return 0
  if [ -f "$P/lib/libxml2.so.2" ]; then cp "$P/lib/libxml2.so.2" "$P/xml/"; else local t; t=$(mktemp -d); xml "$t" "$P/xml"; rm -rf "$t"; fi
  return 0
}
# O lldb do Swift foi feito para o Ubuntu 24.04. Em outra versão faltam o Python e a libxml2 daquele Ubuntu: baixa só para ele.
bibliotecas() {
  LD_LIBRARY_PATH=$P/lib ldd "$TC/bin/lldb" 2>/dev/null | grep -q 'not found' || return 0
  local n s f; mkdir -p "$P/deb" "$P/py"
  while read -r s n; do
    f=$P/deb/${n##*/}
    [ -f "$f" ] && echo "$s  $f" | sha256sum -c --quiet 2>/dev/null || { curl -fsSL --retry 3 "http://archive.ubuntu.com/ubuntu/pool/main/$n" -o "$f" && echo "$s  $f" | sha256sum -c --quiet; } || falha "Não foi possível baixar o depurador de Swift."
    dpkg -x "$f" "$P/py"
  done <<'L'
28ddd9458eee6592895865de205ee8bd173fc4107e3efd9be214ecb4dbb2b151 p/python3.12/libpython3.12-minimal_3.12.3-1_amd64.deb
d5428fb7fc16f2b930d6df489bdb69a94f72adb7ed21541c9e76f2d5c2a444e1 p/python3.12/libpython3.12-stdlib_3.12.3-1_amd64.deb
31df8af8521fb3fdf198d7507765d4ebf435c7165a50013b39d2761fd6c0d98c p/python3.12/libpython3.12t64_3.12.3-1_amd64.deb
L
  mkdir -p "$P/lib"; cp -L "$P"/py/usr/lib/x86_64-linux-gnu/libpython3.12.so.1.0 "$P/lib/"
  if ! ldd "$TC/bin/lldb" 2>/dev/null | grep -q 'libxml2\.so\.2 => /'; then
    xml "$P/deb" "$P/lib" || falha "Não foi possível baixar o depurador de Swift."
  fi
  rm -rf "$P/deb"
}
case "${1:-}" in
  preparar) pecas; pacotes; echo "$P";;
  swift)
    [ -n "$TC" ] || falha "Não encontrei o Swift."
    pecas; bibliotecas
    APP=$2; case "$3" in [A-Za-z]:*) R=$(wslpath -u "$3");; *) R=$3;; esac
    EXE=$(python3 -I -c 'import plistlib,sys;print(plistlib.load(open(sys.argv[1]+"/Info.plist","rb"))["CFBundleExecutable"])' "$APP") || falha "Não encontrei o app."
    NOMAC_TMP=$(mktemp -d /dev/shm/nomac-dep-XXXX); export NOMAC_TMP; trap 'rm -rf "$NOMAC_TMP"' EXIT
    [ -d "$P/py/usr/lib/python3.12" ] && export PYTHONHOME=$P/py/usr
    q() { python3 -I -c 'import sys;print(repr(sys.argv[1]))' "$1"; }
    LD_LIBRARY_PATH=$P/lib "$TC/bin/lldb" --no-lldbinit -b -o "command script import \"$AQUI/debugger.py\"" -o "script debugger.start(lldb.debugger, $(q "$APP"), $(q "$EXE"), $(q "$R"))" 2>/dev/null;;
  *) falha "uso: debug.sh preparar | swift APP PASTA";;
esac
