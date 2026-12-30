#!/usr/bin/env bash
# web.sh : prepara as páginas web (WKWebView) na primeira vez que um app as usa. Sem senha e sem instalar nada no Linux:
# os pacotes oficiais do Ubuntu ficam na pasta do NoMac, e só o auxiliar do motor (isim-webkit) os enxerga.
set -o pipefail
AQUI=$(cd "$(dirname "$0")" && pwd); W=$HOME/.local/share/nomac/web; BIN=$(dirname "$(readlink -f ~/.local/bin/isim)"); A=$(gcc -dumpmachine)
MARCA=$(cat "$AQUI/isim-webkit.c" "$0" | sha256sum | cut -c1-16)
# Só as pastas usadas: dentro de /usr/lib o WSL tem pontos dele, que não podem ser cobertos.
VE='for d in lib/$(gcc -dumpmachine) share bin libexec; do [ ! -d "$NOMAC_WEB/raiz/usr/$d" ] || [ ! -d "/usr/$d" ] || mount -t overlay nomac -o "lowerdir=$NOMAC_WEB/raiz/usr/$d:/usr/$d" "/usr/$d" || exit 1; done'
export NOMAC_WEB=$W
# As páginas usam as letras do iPhone (as mesmas do resto da tela).
letras() { # dentro de /usr: o WebKit isola cada página e ela só enxerga essa parte
  local n t= u=$W/raiz/usr/share; mkdir -p "$u/fonts/nomac" && cp "$AQUI"/fonts/*.ttf "$BIN"/../share/fonts/*.[to]tf "$u/fonts/nomac/" 2>/dev/null
  for n in -apple-system BlinkMacSystemFont system-ui ui-sans-serif sans-serif Helvetica "Helvetica Neue" Arial "SF Pro" "SF Pro Text" "SF Pro Display"; do
    t+="<match target=\"pattern\"><test name=\"family\"><string>$n</string></test><edit name=\"family\" mode=\"assign\" binding=\"strong\"><string>Adwaita Sans</string></edit></match>"; done
  printf '<?xml version="1.0"?>\n<fontconfig>%s<include ignore_missing="yes">/etc/fonts/fonts.conf</include></fontconfig>\n' "$t" > "$u/nomac-letras.conf"
}
liga() { # o motor procura o auxiliar ao lado dele
  printf '%s\n' '#!/bin/sh' '# Feito pelo NoMac (engine/web.sh)' "export NOMAC_WEB='$W' FONTCONFIG_FILE=/usr/share/nomac-letras.conf; unset LD_PRELOAD" "exec unshare -Urm sh -c '$VE; exec \"\$NOMAC_WEB/isim-webkit\" \"\$@\"' isim-webkit \"\$@\"" > "$BIN/isim-webkit.novo" \
    && chmod +x "$BIN/isim-webkit.novo" && mv "$BIN/isim-webkit.novo" "$BIN/isim-webkit"
}
[ -e "$BIN/isim-webkit" ] && ! grep -q NoMac "$BIN/isim-webkit" 2>/dev/null && exit 0      # o próprio motor já montou o dele
if [ "$(cat "$W/pronto" 2>/dev/null)" = "$MARCA" ]; then [ -x "$BIN/isim-webkit" ] || liga; exit; fi
mkdir -p "$W/baixados" && cd "$W" || exit 1
exec 9>trava; flock -n 9 || exit 0
unshare -Urm true 2>/dev/null || { echo "Este Linux não permite preparar as páginas web."; exit 1; }
if [ ! -f raiz/completa ]; then
  usa=$(apt-get install -s --no-install-recommends libwebkitgtk-6.0-4 libgtk-4-bin bubblewrap xdg-dbus-proxy 2>/dev/null | awk '/^Inst/{print $2}')
  [ -n "$usa" ] || dpkg -s libwebkitgtk-6.0-4 >/dev/null 2>&1 || { echo "Os pacotes das páginas web não foram encontrados."; exit 1; }
  echo "Preparando as páginas web (só na primeira vez)..."
  # só para montar o auxiliar: os cabeçalhos
  cab="libwebkitgtk-6.0-dev libjavascriptcoregtk-6.0-dev libgtk-4-dev libglib2.0-dev libpango1.0-dev libharfbuzz-dev libcairo2-dev libgdk-pixbuf-2.0-dev libgraphene-1.0-dev libsoup-3.0-dev"
  apt-cache show libgio-2.0-dev >/dev/null 2>&1 && cab+=" libgio-2.0-dev"      # nome novo dos cabeçalhos do glib
  (cd baixados && echo $usa $cab | xargs -P 4 -n 6 apt-get download >/dev/null) || { echo "Não foi possível baixar as páginas web."; exit 1; }
  rm -rf raiz cab; mkdir -p raiz cab
  for d in baixados/*.deb; do case $(basename "$d") in *-dev_*) dpkg -x "$d" cab;; *) dpkg -x "$d" raiz;; esac || exit 1; done
  mkdir -p esquemas; unshare -Urm sh -c "$VE; PATH=\$PATH:/usr/lib/$A/glib-2.0 glib-compile-schemas --targetdir=\$NOMAC_WEB/esquemas /usr/share/glib-2.0/schemas" >/dev/null 2>&1
  [ ! -f esquemas/gschemas.compiled ] || { mkdir -p raiz/usr/share/glib-2.0/schemas; mv esquemas/gschemas.compiled raiz/usr/share/glib-2.0/schemas/; }; rm -rf esquemas
  touch raiz/completa; rm -rf baixados
fi
I=(); for d in webkitgtk-6.0 gtk-4.0 glib-2.0 pango-1.0 harfbuzz cairo gdk-pixbuf-2.0 graphene-1.0 libsoup-3.0; do I+=("-I$W/cab/usr/include/$d"); done
I+=("-I$W/cab/usr/lib/$A/glib-2.0/include" "-I$W/cab/usr/lib/$A/graphene-1.0/include")
L=(); for l in webkitgtk-6.0 javascriptcoregtk-6.0 gtk-4 gdk_pixbuf-2.0 graphene-1.0 soup-3.0 cairo gio-2.0 gobject-2.0 glib-2.0; do
  f=$(ls "raiz/usr/lib/$A/lib$l".so.[0-9]* "/usr/lib/$A/lib$l".so.[0-9]* 2>/dev/null | head -1); [ -n "$f" ] && L+=("$f"); done
gcc -O2 -w "${I[@]}" "$AQUI/isim-webkit.c" -o isim-webkit "${L[@]}" -Wl,--allow-shlib-undefined -lm -ldl > web.log 2>&1 || { grep -m5 error web.log; echo "Não foi possível preparar as páginas web."; exit 1; }
letras; liga && echo "$MARCA" > pronto && echo "Páginas web prontas."
