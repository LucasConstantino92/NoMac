# env.sh : usado por rn.sh. Monta em $NM o que apps Expo/React Native precisam. Sem senha e sem tocar no resto do Linux.
export NM=$HOME/.local/share/nomac/rn NOMAC_ISIM; NOMAC_ISIM=$(basename "$(dirname "$(dirname "$(readlink -f ~/.local/bin/isim)")")")
export NOMAC_SDK=$HOME/.local/lib/isim/$NOMAC_ISIM/sdk; AQUI=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
export LANG=C.UTF-8 EXPO_NO_TELEMETRY=1 COCOAPODS_DISABLE_STATS=true NODE_OPTIONS=--network-family-autoselection-attempt-timeout=8000 NODE_BINARY=$NM/node/bin/node
LIMPO=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin        # sem os programas do Windows no caminho
usa_build() { unset LD_LIBRARY_PATH LIBRARY_PATH RUBYLIB RUBYOPT GEM_HOME GEM_PATH; export PATH=$NM/node/bin:$NM/bin:$HOME/.local/bin:$LIMPO CPATH=$NM/compat CLANG=$NM/bin/clang-nomac; }
usa_pods() {
  local r=$NM/root a=x86_64-linux-gnu v; export PATH=$NM/node/bin:$NM/bin:$NM/gems/bin:$r/usr/bin:$HOME/.local/bin:$LIMPO GEM_HOME=$NM/gems GEM_PATH=$NM/gems LC_ALL=C.UTF-8 RUBYOPT=-r$NM/nomac_shim.rb
  unset CLANG CPATH
  if [ -d "$r/usr/lib/ruby" ]; then
    v=$(basename "$(ls -d "$r"/usr/lib/ruby/[0-9]*.0 | head -1)")
    export LD_LIBRARY_PATH=$r/usr/lib/$a LIBRARY_PATH=$r/usr/lib/$a CPATH=$r/usr/include:$r/usr/include/$a
    export RUBYLIB=$r/usr/lib/ruby/vendor_ruby:$r/usr/share/rubygems-integration/all:$r/usr/lib/$a/ruby/vendor_ruby/$v:$r/usr/lib/ruby/$v:$r/usr/lib/$a/ruby/$v
  fi
}
prepara_ambiente() {
  mkdir -p "$NM/baixados" "$NM/projetos"; cd "$NM" || return 1
  if [ ! -x node/bin/node ]; then
    echo "Preparando o Node (só na primeira vez)..."; local u=https://nodejs.org/dist/latest-v24.x f
    curl -fsSL $u/SHASUMS256.txt -o baixados/sums && f=$(grep -o 'node-v[0-9.]*-linux-x64.tar.xz' baixados/sums | head -1) && (cd baixados && curl -fsSLO "$u/$f" && grep " $f\$" sums | sha256sum -c --quiet) \
      && mkdir -p node.novo && tar xf "baixados/$f" -C node.novo --strip-components=1 && rm -rf node && mv node.novo node && rm -f "baixados/$f" || { echo "Não foi possível baixar o Node."; return 1; }
  fi
  cp "$AQUI/nomac_shim.rb" "$NM/"
  if [ ! -x gems/bin/pod ]; then
    echo "Preparando o CocoaPods (só na primeira vez)..."
    local p; p=$(apt-get install -s --no-install-recommends ruby ruby-dev libyaml-dev libffi-dev make 2>/dev/null | awk '/^Inst/{print $2}')
    [ -z "$p" ] || (mkdir -p baixados/debs && cd baixados/debs && echo $p | xargs -P 4 -n 5 apt-get download >/dev/null && for d in *.deb; do dpkg -x "$d" "$NM/root"; done) || { echo "Não foi possível baixar o Ruby."; return 1; }
    (usa_pods; r=$(command -v ruby); g=$NM/root/usr/bin/gem; [ -f "$g" ] || g=$(command -v gem); RUBYOPT= "$r" "$g" install --no-document cocoapods >"$NM/gems.log" 2>&1) || { tail -5 gems.log; echo "Não foi possível instalar o CocoaPods."; return 1; }
  fi
  if [ ! -x ccache/ccache ]; then      # guarda o que já foi compilado para os próximos projetos; se falhar, segue sem
    (rm -rf baixados/ccache; mkdir -p baixados/ccache ccache && cd baixados/ccache && apt-get download ccache $(apt-cache depends ccache | sed -nE 's/^ *Depends: (lib(fmt|hiredis|xxhash)[^ ]*)$/\1/p') && for d in *.deb; do dpkg -x "$d" x; done \
      && cp -L x/usr/lib/*/lib*.so.* "$NM/ccache/" && LD_LIBRARY_PATH=$NM/ccache x/usr/bin/ccache --version && cp x/usr/bin/ccache "$NM/ccache/ccache") >/dev/null 2>&1 || echo "Aviso: o cache de compilação não pôde ser baixado."
  fi
  if ! fc-list | grep -qi 'color.*emoji'; then      # sem ela, emoji vira um quadradinho; se falhar, segue sem
    (rm -rf baixados/emoji; mkdir -p baixados/emoji ~/.local/share/fonts && cd baixados/emoji && apt-get download fonts-noto-color-emoji && dpkg -x ./*.deb x && cp x/usr/share/fonts/truetype/noto/NotoColorEmoji.ttf ~/.local/share/fonts/ && fc-cache -f) >/dev/null 2>&1 || echo "Aviso: a fonte de emoji não pôde ser baixada."
  fi
  local marca; marca=$(cat "$AQUI"/{lock.sh,crash.c,env.sh} "$AQUI"/bin/* "$AQUI"/compat/*.* "$AQUI"/compat/*/* | sha256sum | cut -c1-16)-$NOMAC_ISIM
  [ "$(cat compat/.marca 2>/dev/null)" = "$marca" ] && return 0
  echo "Preparando a compatibilidade com o motor..."; mkdir -p bin compat/swift compat/sys/_types; cp "$AQUI"/bin/* bin/; chmod +x bin/*; cp -r "$AQUI"/compat/. compat/
  sed 's/WIDE_CHARACTERS 0/WIDE_CHARACTERS 1/' "$NOMAC_SDK/usr/include/c++/v1/__config_site" > compat/__config_site
  printf '#pragma once\n#include "%s/usr/include/wchar.h"\n' "$NOMAC_SDK" > compat/sys/_types/_mbstate_t.h
  ( usa_build; ln -sf "$(isim toolchain which)/include/swift/bridging" compat/swift/bridging
    isim cc -fobjc-arc -c compat/NoMacCompat.m -o compat/NoMacCompat.o && isim cc -c compat/swiftui.s -o compat/swiftui.o || exit 1
    R=(); for l in Foundation UIKit CoreGraphics CFNetwork MobileCoreServices QuartzCore CoreText; do R+=("$NOMAC_SDK/System/Library/Frameworks/$l.framework/$l"); done
    for l in libc++.1 swift/libswiftCore swift/libswiftSwiftUI swift/libswiftCombine swift/libswift_Concurrency swift/libswift_StringProcessing; do [ -f "$NOMAC_SDK/usr/lib/$l.dylib" ] && R+=("$NOMAC_SDK/usr/lib/$l.dylib"); done
    mkdir -p compat/NoMacCompat.framework; isim cc -dynamiclib compat/NoMacCompat.o compat/swiftui.o -o compat/NoMacCompat.framework/NoMacCompat -install_name @rpath/NoMacCompat.framework/NoMacCompat "${R[@]}" -lobjc || exit 1
    unset CPATH; bash "$AQUI/lock.sh" && gcc -shared -fPIC -O1 -fno-omit-frame-pointer -o compat/nomac_queda.so "$AQUI/crash.c" -ldl -lpthread ) > compat.log 2>&1 \
    || { grep -m5 -E 'error|erro' compat.log; echo "Não foi possível preparar a compatibilidade."; return 1; }
  # os scripts da Expo limpam o ambiente; o xcodebuild daqui o recupera deste arquivo
  (usa_build; for v in PATH CPATH CLANG LANG NODE_BINARY NODE_OPTIONS NM NOMAC_ISIM NOMAC_SDK EXPO_NO_TELEMETRY; do printf 'export %s=%q\n' $v "${!v}"; done) > envb.sh
  echo "$marca" > compat/.marca
}
