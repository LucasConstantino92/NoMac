#!/usr/bin/env bash
# flutter.sh rodar|vivo PASTA [janela] : compila um projeto Flutter, ou liga a edição ao vivo.
# Tudo acontece em uma cópia dentro do Linux; a pasta de quem usa só é lida.
set -uo pipefail
[ "${3:-}" != janela ] || [ "$(ps -o pgid= $$ | tr -d ' ')" = $$ ] || exec setsid -w bash "$0" "$@"
VERSAO=3.50.4; SOMA=42e2c5ae1fb14b1653570b17d5f7b30d11cc3fb412d03e695ef8150bb8abf468          # NoMacFlutter.m acompanha esta versão do motor
MOTOR_IOS=9cd60c2018612c4602571f959abc20236181c996; SOMA_IOS=c2fcc82982407f07b8f47b101c4db0b3140e4804bb8e11820801abcd6e14d285
AQUI=$(cd "$(dirname "$(readlink -f "$0")")" && pwd); RN=$AQUI/../rn; NF=${NOMAC_FLUTTER:-$HOME/.local/share/nomac/flutter}; FL=$NF/flutter/bin/flutter; PRONTO=$NF/pronto
RAIZ_ISIM=$(dirname "$(dirname "$(readlink -f ~/.local/bin/isim)")"); SDK=$RAIZ_ISIM/sdk
export NOMAC_SIMSDK=$NF/apoio/iPhoneSimulator.sdk PATH=$AQUI/bin:$HOME/.local/bin:/usr/local/bin:/usr/bin:/bin LANG=C.UTF-8 FLUTTER_SUPPRESS_ANALYTICS=true CI=true
falha() { echo "$1"; exit 1; }
[ "${1:-}" = preparar ] && set -- preparar "$AQUI/../../examples/AppFlutter"
case "${2:-}" in [A-Za-z]:*) O=$(wslpath -u "$2");; *) O=${2:-};; esac
[ -f "$O/pubspec.yaml" ] || falha "Não encontrei o pubspec.yaml do projeto."
O=$(cd "$O" && pwd); W=$NF/projetos/$(basename "$O" | tr -c 'A-Za-z0-9\n' - )-$(printf %s "$O" | sha256sum | cut -c1-8); M=$W/.nomac
FORA=(--exclude=/.git --exclude=/.nomac --exclude=/.dart_tool --exclude=/.flutter-plugins --exclude=/.flutter-plugins-dependencies --exclude=/build --exclude=/saida --exclude=/android --exclude=/web --exclude=/windows --exclude=/macos --exclude=/linux
  --exclude=/ios/Pods --exclude=/ios/.symlinks --exclude=/ios/build --exclude=/ios/Flutter/ephemeral --exclude='*.p8' --exclude='*.p12' --exclude='*.key' --exclude='*.jks' --exclude='*.keystore' --exclude=key.properties --exclude='*.pem' --exclude='*.mobileprovision')
copia() { rsync -a --delete "${FORA[@]}" "$@" "$O/" "$W/"; }
soma() { (cd "$O" && for f in pubspec.yaml pubspec.lock ios; do [ -e "$f" ] && find "$f" -type f -not -path 'ios/Pods/*' -not -path 'ios/build/*' -not -path 'ios/.symlinks/*' -not -path 'ios/Flutter/ephemeral/*' -print0 | sort -z | xargs -0 -r sha256sum; done; cat "$PRONTO/.marca" "$AQUI"/{flutter.sh,prepare.py,maps.py,maps/google_maps.dart,maps/GoogleMapsPlugin.m,sentry/SentryFlutterPlugin.swift} "$AQUI"/../compile_app.py; find "$AQUI/../extras" -type f -not -path "*__pycache__*" -print0 | sort -z | xargs -0 cat) | sha256sum | cut -c1-24; }
mapa() { sed -uE "s/\x1b\[[0-9;]*[A-Za-z]//g; s#^(\.\./)*((lib|test|bin)/[^ :]+\.dart):([0-9]+):([0-9]+): Error: #$O/\2:\4:\5: error: #; s#$W/#$O/#g; s#^($O/[^:]+:[0-9]+:[0-9]+): Error: #\1: error: #"; }

prepara_ambiente() {
  mkdir -p "$NF/baixados" "$NF/projetos" "$NF/apoio/compat"; cd "$NF" || return 1; exec 8>"$NF/trava"; flock 8; ln -sfn "$SDK" "$NOMAC_SIMSDK"
  if [ "$(cat flutter/version 2>/dev/null || cat flutter/.nomac 2>/dev/null)" != $VERSAO ]; then
    echo "Baixando o Flutter (só na primeira vez)..."
    curl -fsSL --retry 3 https://storage.googleapis.com/flutter_infra_release/releases/stable/linux/flutter_linux_$VERSAO-stable.tar.xz -o baixados/f.tar.xz && echo "$SOMA  baixados/f.tar.xz" | sha256sum -c --quiet || falha "Não foi possível baixar o Flutter."
    mkdir -p novo && tar xf baixados/f.tar.xz -C novo && { [ ! -d flutter ] || mv flutter "velho-$$"; } && mv novo/flutter flutter && echo $VERSAO > flutter/.nomac || falha "Não foi possível abrir o Flutter."
    rm -f baixados/f.tar.xz; rm -rf "$NF/velho-$$" "$NF/novo"
  fi
  if [ "$(cat ios/.nomac 2>/dev/null)" != $MOTOR_IOS ]; then
    echo "Baixando a parte iOS do Flutter (só na primeira vez)..."
    curl -fsSL --retry 3 https://storage.googleapis.com/flutter_infra_release/flutter/$MOTOR_IOS/ios/artifacts.zip -o baixados/ios.zip && echo "$SOMA_IOS  baixados/ios.zip" | sha256sum -c --quiet || falha "Não foi possível baixar a parte iOS do Flutter."
    mkdir -p ios && unzip -qo baixados/ios.zip 'Flutter.xcframework/*' -d ios && echo $MOTOR_IOS > ios/.nomac || falha "Não foi possível abrir a parte iOS do Flutter."
    rm -f baixados/ios.zip
  fi
  if ! ls "$HOME"/.local/share/swiftly/toolchains/*/usr/bin/swift-package >/dev/null 2>&1 || ldd "$(ls "$HOME"/.local/share/swiftly/toolchains/*/usr/bin/swift-package | tail -1)" | grep -q 'libxml2.so.2 => not found'; then      # Ubuntu novo só traz a versão seguinte
    if [ ! -f apoio/lib/libxml2.so.2 ]; then
      (mkdir -p apoio/deb apoio/lib && cd apoio/deb && apt-get download libxml2-16 >/dev/null 2>&1 && for d in libxml2*.deb; do dpkg -x "$d" x; done && cp -L x/usr/lib/*/libxml2.so.16 ../lib/libxml2.so.2) || falha "Não foi possível baixar uma biblioteca de apoio."
    fi
  fi
  local marca l n c=(); marca=2-$(cat "$AQUI"/{NoMacFlutter.m,draw.c,draw.h,Notification.swift,shaders.sh} "$RN"/{thin.py,plan.py,lock.sh} "$RN"/compat/{NoMacCompat.m,swiftui.s} | sha256sum | cut -c1-16)-$(basename "$RAIZ_ISIM")
  if [ "$(cat "$PRONTO/.marca" 2>/dev/null)" != "$marca" ]; then
    echo "Preparando o Flutter para o iPhone daqui (só na primeira vez)..."
    rm -rf "${PRONTO:?}"; mkdir -p "$PRONTO"/{Flutter,NoMacFlutter,App}.framework
    ( set -e; T=$PRONTO/obj; mkdir -p "$T"; I=$NF/ios/Flutter.xcframework/ios-arm64_x86_64-simulator/Flutter.framework
      sed -i 's|<UserNotifications/UN[A-Za-z]*\.h>|<UserNotifications/UserNotifications.h>|;/<sys\/cdefs.h>/d;s|^#import <CoreMedia/CoreMedia.h>|#import <CoreMedia/CoreMedia.h>\ntypedef struct __CVBuffer *CVPixelBufferRef;|' "$I"/Headers/*.h
      grep -q NoMac "$I/Headers/FlutterMacros.h" || cat >> "$I/Headers/FlutterMacros.h" <<'H'
// NoMac: nomes que o SDK da Apple tem e o do motor não
#ifdef __OBJC__
#import <CoreVideo/CoreVideo.h>
#import <Foundation/Foundation.h>
@class UIUserNotificationSettings, UILocalNotification;
#ifndef NS_EXTENSION_UNAVAILABLE_IOS
#define NS_EXTENSION_UNAVAILABLE_IOS(...)
#endif
#endif
H
      bash "$AQUI/shaders.sh" "$NF/flutter" "$NF" & S=$!
      (export NM=$NF/apoio NOMAC_ISIM; NOMAC_ISIM=$(basename "$RAIZ_ISIM"); bash "$RN/lock.sh") & G=$!
      isim swiftc -module-name NF -parse-as-library -O -c "$AQUI/Notification.swift" -o "$T/n.o" & N=$!
      isim cc -O3 -w $(grep -qw avx2 /proc/cpuinfo && grep -qw f16c /proc/cpuinfo && grep -qw fma /proc/cpuinfo && echo -mavx2 -mfma -mf16c) -c "$AQUI/draw.c" -o "$T/d.o"; isim cc -fobjc-arc -w -c "$AQUI/NoMacFlutter.m" -o "$T/f.o"; isim cc -fobjc-arc -w -c "$RN/compat/NoMacCompat.m" -o "$T/c.o"; isim cc -c "$RN/compat/swiftui.s" -o "$T/s.o"; wait $N
      R=(); for l in Foundation UIKit CoreGraphics CFNetwork Security MobileCoreServices QuartzCore CoreText Metal; do R+=("$SDK/System/Library/Frameworks/$l.framework/$l"); done
      for l in libc++.1 swift/libswiftCore swift/libswiftSwiftUI swift/libswiftCombine swift/libswift_Concurrency swift/libswift_StringProcessing; do [ -f "$SDK/usr/lib/$l.dylib" ] && R+=("$SDK/usr/lib/$l.dylib"); done
      isim cc -dynamiclib "$T"/{n,f,d,c,s}.o -o "$PRONTO/NoMacFlutter.framework/NoMacFlutter" -install_name @rpath/NoMacFlutter.framework/NoMacFlutter "${R[@]}" -lobjc
      B=$PRONTO/Flutter.framework/Flutter; python3 -I "$RN/thin.py" "$I/Flutter" "$B"; cp "$I"/{Info.plist,icudtl.dat} "$PRONTO/Flutter.framework/"
      sed -i 's/_syslog\x00/_nfslog\x00/g;s/_sysctlbyname\x00/_nfsctlbyname\x00/g;s/_SecTrustGetTrustResult\x00/_nfsTrustGetTrustResult\x00/g;s/_CFGetTypeID\x00/_nfGetTypeID\x00/g' "$B"
      for l in $(llvm-objdump --macho --dylibs-used "$B" | awk 'NR>1{print $1}' | grep -E '^/(System|usr/lib)' | grep -vE 'libobjc|libSystem'); do [ -e "$SDK$l" ] || c+=(-change "$l" @rpath/NoMacFlutter.framework/NoMacFlutter); done
      llvm-install-name-tool "${c[@]}" "$B"; python3 -I "$RN/plan.py" "$B"
      echo 'int nomac_app;' > "$T/a.c"; isim cc -dynamiclib "$T/a.c" -o "$PRONTO/App.framework/App" -install_name @rpath/App.framework/App
      printf '<?xml version="1.0"?><plist version="1.0"><dict><key>CFBundleIdentifier</key><string>io.flutter.flutter.app</string><key>CFBundleExecutable</key><string>App</string></dict></plist>' > "$PRONTO/App.framework/Info.plist"
      wait $S; wait $G; cp "$NF"/impeller.metallib{,.dylib} "$PRONTO/NoMacFlutter.framework/" ) > "$NF/pronto.log" 2>&1 || { grep -m5 -iE 'error|erro|not found' "$NF/pronto.log"; falha "Não foi possível preparar o Flutter."; }
    echo "$marca" > "$PRONTO/.marca"
  fi
  flock -u 8
}

pacote() {
  # "assemble" em vez de "build bundle": este não mexe na pasta ios, que está sendo preparada ao mesmo tempo
  "$FL" assemble --output=build/flutter_assets -dTargetPlatform=ios -dBuildMode=debug -dTargetFile=lib/main.dart -dTrackWidgetCreation=true -dSdkRoot="$NOMAC_SIMSDK" -dIosArchs=x86_64 copy_flutter_bundle > "$M/dart.log" 2>&1 && return
  mapa < "$M/dart.log" | grep -vE '^(#|Target |Failed|<asynch|$)' | head -40; falha "O código Dart não compilou."
}

rodar() {
  local t0=$SECONDS nativo s APP=$W/saida/Runner.app fora=() f v
  prepara_ambiente || exit 1
  mkdir -p "$M"; exec 9>"$M/trava"; flock -n 9 || falha "Este projeto já está sendo compilado em outra janela."
  nativo=$(soma); s=$(cat "$M/nativo" 2>/dev/null)
  if [ "$s" = "$nativo" ] && [ -d "$APP" ]; then copia --exclude=/ios; else [ -d "$O/ios" ] || FORA+=(--exclude=/ios); rm -f "$M/nativo" "$M"/plugin-*.log; copia; fi || falha "Não foi possível copiar o projeto."
  cd "$W" || exit 1
  if [ ! -f "$M/nativo" ]; then
    echo "Instalando as dependências do projeto..."
    [ -d ios/Runner.xcodeproj ] || "$FL" create --platforms ios --project-name "$(sed -nE 's/^name: *([a-z0-9_]+).*/\1/p' pubspec.yaml | head -1)" . > "$M/create.log" 2>&1 || { tail -8 "$M/create.log"; falha "O Flutter não conseguiu gerar a parte iOS."; }
    "$FL" pub get > "$M/deps.log" 2>&1 || { tail -15 "$M/deps.log"; falha "Não foi possível instalar as dependências."; }
    python3 -I "$AQUI/maps.py" "$W" > "$M/mapas.log" 2>&1 || { tail -3 "$M/mapas.log"; falha "Não foi possível preparar o mapa."; }
    echo "Compilando o app..."; (pacote) & local D=$!
    [ ! -f "$NF/apoio/lib/libxml2.so.2" ] || export LD_LIBRARY_PATH=$NF/apoio/lib
    for _ in $(seq 30); do
      python3 -I "$AQUI/prepare.py" "$W" "$NF" "${fora[@]}" > "$M/prepara.log" 2>&1 || { tail -5 "$M/prepara.log"; kill $D 2>/dev/null; falha "Não foi possível preparar a parte iOS."; }
      rm -rf "${W:?}/saida"; (cd ios && python3 "$AQUI/../compile_app.py" -project Runner.xcodeproj -scheme Runner -configuration Debug -o ../saida) > "$M/build.log" 2>&1 && break
      f=$(grep -E 'error:|isim build: ' "$M/build.log" | grep -oE 'Packages/\.packages/[A-Za-z0-9_]+' | sed 's#.*/##' | grep -v FlutterFramework | tail -1)      # um plugin que não compila não derruba o app
      [ -n "$f" ] || f=$(sed -nE 's/^nomac-culpa: //p' "$M/build.log" | tail -1)      # nem um pacote que só plugins usam
      v=${#fora[@]}; for f in $f; do [[ " ${fora[*]} " == *" $f "* ]] || { cp "$M/build.log" "$M/plugin-$f.log"; fora+=("$f"); }; done
      [ ${#fora[@]} -gt "$v" ] || break
    done
    unset LD_LIBRARY_PATH; wait $D || exit 1
    [ -f "$APP/Runner" ] || { sed "s#$W/#$O/#g" "$M/build.log" | grep -vE 'no version information' | grep -E 'error|isim build:' | tail -12; falha "A compilação falhou. Detalhes em $M/build.log"; }
    { sed -nE 's/^fora: //p' "$M/prepara.log"; for f in "${fora[@]}"; do echo "$f não compilou"; done; } | while read -r f v; do echo "Aviso: o plugin $f ficou de fora ($v). O app abre, mas essa função não responde."; done
    for f in Flutter NoMacFlutter App; do rm -rf "$APP/Frameworks/$f.framework"; mkdir -p "$APP/Frameworks"; cp -r "$PRONTO/$f.framework" "$APP/Frameworks/"; done
    python3 -I - "$APP/Info.plist" "$M/url" <<'P' || falha "Não foi possível montar o app."
import plistlib, sys
p = sys.argv[1]; d = plistlib.load(open(p, 'rb')); d.update(FLTEnableWideGamut=False, NoMacVivo=sys.argv[2]); plistlib.dump(d, open(p, 'wb'))
P
    python3 -I "$RN/plan.py" "$APP/Runner"
  else
    echo "Nada mudou na parte nativa: usando o app já montado."; echo "Compilando o app..."; pacote
  fi
  rsync -a --delete build/flutter_assets/ "$APP/Frameworks/App.framework/flutter_assets/" || falha "Não foi possível montar o app."
  if [ -d build/flutter_assets/native_assets ]; then for f in build/flutter_assets/native_assets/*.framework; do [ -d "$f" ] || continue; s=$(basename "$f"); rm -rf "${APP:?}/Frameworks/$s"; cp -r "$f" "$APP/Frameworks/"; python3 -I "$RN/thin.py" "$f/${s%.framework}" "$APP/Frameworks/$s/${s%.framework}"; python3 -I "$RN/plan.py" "$APP/Frameworks/$s/${s%.framework}"; done; fi
  echo "$nativo" > "$M/nativo"; echo "Tudo pronto em $((SECONDS-t0)) s"; echo "done: $APP"
}

# Mantém a cópia igual à pasta original e manda o Flutter trocar o código do app aberto. Termina quando a entrada fecha.
vivo() {
  [ -d "$W/.dart_tool" ] || falha "Compile o app antes."
  cd "$W" || exit 1; local L C X
  rm -f "$M"/url* "$M"/teclas*; mkfifo "$M/teclas"; exec 7<>"$M/teclas"
  trap 'kill $L $C $X 2>/dev/null; pkill -P $L 2>/dev/null; kill -TERM -- -$$ 2>/dev/null' EXIT; trap 'exit 0' TERM INT HUP
  (while :; do      # o app escreve o endereço dele em $M/url cada vez que abre
    if [ -s "$M/url" ]; then
      u=$(cat "$M/url"); rm -f "$M/url"; echo "NOMAC-VM $u"
      "$FL" attach -d linux --debug-url "$u" --no-dds <&7 2>&1 | mapa | grep --line-buffered -E '^/|^Reloaded|^Restarted|[Ee]rror|flutter: '
    fi; sleep 0.5
  done) & L=$!
  # Os outros tamanhos de iPhone abertos ao lado: cada um tem o seu endereço (url.NOME) e recebe a mesma troca de código.
  (while sleep 0.5; do for f in "$M"/url.*; do
    [ -s "$f" ] || continue; n=${f##*/url.}; u=$(cat "$f"); rm -f "$f" "$M/teclas.$n"; mkfifo "$M/teclas.$n"
    (exec 8<>"$M/teclas.$n"; "$FL" attach -d linux --debug-url "$u" --no-dds <&8 >/dev/null 2>&1; rm -f "$M/teclas.$n") &
  done; done) & X=$!
  (while sleep 0.7; do m=$(copia -i --exclude=/ios --exclude=/pubspec.lock 2>/dev/null | grep -E '^(>f|\*del)' | grep -vE ' (test|\.vscode|\.idea)/'); [ -z "$m" ] || { printf r >&7; for t in "$M"/teclas.*; do [ -p "$t" ] && printf r 1<>"$t"; done; }; done) & C=$!
  echo "NOMAC-VIVO"
  cat >/dev/null            # o NoMac fecha a entrada quando não precisa mais
}

# Aberto pelo NoMac: se a entrada fechar (botão Parar ou janela fechada), interrompe tudo o que começou.
vigia() {
  exec 3<&0 </dev/null
  (while read -r _ <&3; do :; done; kill -TERM -- -$$) 2>/dev/null & VIGIA=$!
  trap 'kill $VIGIA 2>/dev/null' EXIT; "$@" 3<&-
}
case "${1:-}" in rodar) if [ "${3:-}" = janela ]; then vigia rodar; else rodar; fi;; vivo) vivo;; preparar) prepara_ambiente;; *) falha "uso: flutter.sh rodar|vivo PASTA | preparar";; esac
