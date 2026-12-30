#!/usr/bin/env bash
# build.sh PASTA : compila a tela inicial e os apps do iPhone do NoMac e deixa os pacotes prontos em PASTA.
set -euo pipefail
AQUI=$(cd "$(dirname "$(readlink -f "$0")")" && pwd); SAIDA=$1
export PATH=$HOME/.local/bin:/usr/local/bin:/usr/bin:/bin; unset CPATH LD_LIBRARY_PATH
MOTOR=$(dirname "$(dirname "$(readlink -f "$(command -v isim)")")"); TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
CLANG=$(command -v clang-21 || command -v clang)
mkdir -p "$SAIDA"
( cd "$AQUI/SpringBoard" && "$CLANG" -target x86_64-apple-ios17.0-simulator -isysroot "$MOTOR/sdk" -fuse-ld=lld -fobjc-arc -O1 *.m -framework UIKit -framework Foundation -framework CoreGraphics -framework UserNotifications -lisim_host -o "$TMP/SpringBoard" ) &
tela=$!
isim swiftc -module-name AppsNoMac -parse-as-library -wmo -swift-version 5 -c "$AQUI/Apps/Apps.swift" -o "$TMP/Apps.o"
isim cc "$TMP/Apps.o" -o "$TMP/AppsNoMac"; wait $tela
cp "$TMP/SpringBoard" "$SAIDA/SpringBoard"; cp "$AQUI/icons/wallpaper.png" "$SAIDA/wallpaper.png"
while IFS='|' read -r id nome cat icone; do
  d=$SAIDA/$id.app; rm -rf "$d"; mkdir -p "$d"; cp "$TMP/AppsNoMac" "$d/$id"; cp "$AQUI/icons/$icone.png" "$d/icon.png"
  cat > "$d/Info.plist" <<P
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>br.nomac.$id</string><key>CFBundleExecutable</key><string>$id</string>
<key>CFBundleName</key><string>$nome</string><key>CFBundleDisplayName</key><string>$nome</string>
<key>CFBundlePackageType</key><string>APPL</string><key>CFBundleShortVersionString</key><string>1.0</string><key>CFBundleVersion</key><string>1</string>
<key>CFBundleDevelopmentRegion</key><string>pt-BR</string><key>MinimumOSVersion</key><string>17.0</string>
<key>LSApplicationCategoryType</key><string>public.app-category.$cat</string><key>UILaunchScreen</key><dict/>
<key>UIApplicationSceneManifest</key><dict><key>UIApplicationSupportsMultipleScenes</key><false/></dict>
</dict></plist>
P
done <<'L'
telefone|Telefone|utilities|phone
contatos|Contatos|productivity|contacts
calendario|Calendário|productivity|calendar
relogio|Relógio|utilities|clock
notas|Notas|productivity|notes
lembretes|Lembretes|productivity|reminders
calculadora|Calculadora|utilities|calculator
fotos|Fotos|photography|photos
mapas|Mapas|navigation|maps
camera|Câmera|photography|camera
L
echo pronto
