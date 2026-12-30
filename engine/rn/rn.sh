#!/usr/bin/env bash
# rn.sh rodar|vivo PASTA : compila um projeto Expo/React Native, ou liga a edição ao vivo.
# Tudo acontece em uma cópia dentro do Linux; a pasta de quem usa só é lida.
set -uo pipefail
[ "${3:-}" != janela ] || [ "$(ps -o pgid= $$ | tr -d ' ')" = $$ ] || exec setsid -w bash "$0" "$@"
. "$(dirname "$(readlink -f "$0")")/env.sh"
case "${2:-}" in [A-Za-z]:*) O=$(wslpath -u "$2");; *) O=${2:-};; esac
[ -f "$O/package.json" ] || { echo "Não encontrei o package.json do projeto."; exit 1; }
O=$(cd "$O" && pwd); W=$NM/projetos/$(basename "$O" | tr -c 'A-Za-z0-9\n' - )-$(printf %s "$O" | sha256sum | cut -c1-8); [ -z "${NOMAC_COPIA:-}" ] || W=$NM/projetos/$NOMAC_COPIA; M=$W/.nomac
FORA=(--exclude=/node_modules --exclude=/.git --exclude=/.expo --exclude=/.nomac --exclude=/saida --exclude=/dist --exclude=/build --exclude=/android --exclude=/ios/Pods --exclude=/ios/build --exclude=credentials.json --exclude='*.p8' --exclude='*.p12' --exclude='*.key' --exclude='*.jks' --exclude='*.pem' --exclude='*.mobileprovision')
copia() { rsync -a --delete "${FORA[@]}" "$@" "$O/" "$W/"; }
falha() { echo "$1"; exit 1; }
soma() { (cd "$O" && for f in "$@"; do [ -e "$f" ] && find "$f" -type f -not -path 'ios/Pods/*' -not -path 'ios/build/*' -print0 | sort -z | xargs -0 -r sha256sum; done) | cat - <(echo "${MOTOR:-}") | sha256sum | cut -c1-24; }

rodar() {
  local gerado= t0=$SECONDS
  prepara_ambiente || exit 1
  mkdir -p "$M"; exec 9>"$M/trava"; flock -n 9 || falha "Este projeto já está sendo compilado em outra janela."
  [ -d "$O/ios" ] || { gerado=1; FORA+=(--exclude=/ios); }
  LOCK=(package.json package-lock.json yarn.lock pnpm-lock.yaml bun.lock bun.lockb .npmrc patches)
  local deps nativo; MOTOR=$(cat "$AQUI"/patch*.py "$AQUI"/maps/* | sha256sum); deps=$(soma "${LOCK[@]}")   # ajustes novos partem de bibliotecas limpas
  MOTOR=$(cat "$AQUI"/{patch*.py,thin.py,plan.py,rn.sh,build.py,maps/*} "$AQUI"/../extras/*.{py,m,h,swift,modulemap} "$NM/compat/.marca" | sha256sum)
  nativo=$(soma "${LOCK[@]}" app.json app.config.js app.config.ts app.config.mjs ios plugins modules react-native.config.js)
  if [ "$(cat "$M/nativo" 2>/dev/null)" = "$nativo" ] && APP=$(cat "$M/app" 2>/dev/null) && [ -d "$APP" ]; then
    copia --exclude=/app.json --exclude=/ios; echo "Nada mudou na parte nativa: usando o app já compilado."; echo "done: $APP"; return
  fi
  rm -f "$M/nativo"; copia || falha "Não foi possível copiar o projeto."
  cd "$W" || exit 1; usa_build; export CI=1 CCACHE_BASEDIR=$W
  if [ "$(cat "$M/deps" 2>/dev/null)" != "$deps" ] || [ ! -d node_modules ]; then
    echo "Instalando as dependências do projeto..."; rm -rf "$M/deps" node_modules saida
    if [ -f pnpm-lock.yaml ]; then npx --yes pnpm@9 install --frozen-lockfile --config.node-linker=hoisted
    elif [ -f yarn.lock ]; then npx --yes yarn@1 install --frozen-lockfile --non-interactive
    elif [ -f package-lock.json ]; then npm ci --no-audit --no-fund || npm install --no-audit --no-fund
    else npm install --no-audit --no-fund; fi > "$M/deps.log" 2>&1 || { tail -15 "$M/deps.log"; falha "Não foi possível instalar as dependências."; }
    echo "$deps" > "$M/deps"; echo "Dependências prontas ($((SECONDS-t0)) s)"
  fi
  python3 -I "$AQUI/patch_maps.py" "$W" || falha "Não foi possível preparar o mapa."
  if [ -n "$gerado" ]; then
    [ -d node_modules/expo ] || falha "Este projeto não tem a pasta ios."
    echo "Gerando a parte iOS do projeto..."; rm -rf ios
    # o identificador só é obrigatório para publicar; sem ele, a cópia usa um provisório
    node -e 'const fs=require("fs");if(fs.existsSync("app.json")){const j=JSON.parse(fs.readFileSync("app.json"));const e=j.expo??j;if(!e.ios?.bundleIdentifier){e.ios={...e.ios,bundleIdentifier:"br.nomac."+((e.slug??e.name??"app").toLowerCase().replace(/[^a-z0-9]/g,"")||"app")};fs.writeFileSync("app.json",JSON.stringify(j,null,2))}}'
    # módulos grandes que o código não chama ficam fora desta compilação (só na cópia)
    local fora=(); for x in @expo/ui expo-updates; do [ -d "node_modules/$x" ] && ! grep -rqE "['\"]$x(/[^'\"]*)?['\"]" --include='*.js' --include='*.jsx' --include='*.ts' --include='*.tsx' --include='*.mjs' --exclude-dir=node_modules --exclude-dir=ios --exclude-dir=.nomac . && fora+=("$x"); done
    [ ${#fora[@]} -eq 0 ] || { echo "Fora desta compilação, porque o código não usa: ${fora[*]}"; node -e 'const fs=require("fs"),p=JSON.parse(fs.readFileSync("package.json"));p.expo??={};const a=p.expo.autolinking??={};a.exclude=[...new Set([...(a.exclude??[]),...process.argv.slice(1)])];fs.writeFileSync("package.json",JSON.stringify(p,null,2))' "${fora[@]}"; }
    node node_modules/expo/bin/cli prebuild -p ios --no-install > "$M/prebuild.log" 2>&1 || { tail -15 "$M/prebuild.log"; falha "A Expo não conseguiu gerar a parte iOS."; }
  fi
  echo "Instalando as bibliotecas iOS (CocoaPods)..."
  (usa_pods; cd ios && EXPO_USE_PRECOMPILED_MODULES=0 RCT_USE_RN_DEP=1 RCT_USE_PREBUILT_RNCORE=1 "$(command -v ruby)" "$NM/gems/bin/pod" install) > "$M/pods.log" 2>&1 || { grep -vE '^ *[0-9]+ ' "$M/pods.log" | tail -15; falha "O CocoaPods falhou."; }
  echo "Bibliotecas iOS prontas ($((SECONDS-t0)) s)"
  python3 -I "$AQUI/patch.py" "$W" "$NM" || falha "Não foi possível adaptar o projeto ao motor."
  if [ -d node_modules/expo-modules-jsi/apple/scripts ]; then
    echo "Compilando o núcleo da Expo..."
    (cd node_modules/expo-modules-jsi/apple && PODS_ROOT=$W/ios/Pods PLATFORM_NAME=iphonesimulator REACT_NATIVE_PATH=$W/node_modules/react-native bash scripts/build-xcframework.sh) > "$M/jsi.log" 2>&1 || { grep -m8 error "$M/jsi.log"; falha "O núcleo da Expo não compilou."; }
  fi
  local ws esquema x; ws=$(ls -d ios/*.xcworkspace | head -1); esquema=$(basename "$ws" .xcworkspace)
  x=saida/Build/Products/Debug-iphonesimulator/XCFrameworkIntermediates; mkdir -p $x/hermes-engine; ln -sfn React $x/React-Core-prebuilt; ln -sfn ../hermesvm $x/hermes-engine/Pre-built
  echo "Compilando o app..."
  (cd ios && python3 -u "$AQUI/build.py" -workspace "$esquema.xcworkspace" -scheme "$esquema" -configuration Debug -o ../saida) 2>&1 | sed -u "s#$W/#$O/#g" | tee "$M/build.log" | grep --line-buffered -E '^/[^ ]+:[0-9]+:[0-9]+: error:|: error: |^ld64[^ ]* error|script phase .* failed' || true
  APP=$(sed -nE 's/^(isim build: )?done: (.+\.app) *$/\2/p' "$M/build.log" | tail -1 | sed "s#$O/#$W/#"); [ -n "$APP" ] || falha "A compilação falhou. Detalhes em $M/build.log"
  monta "$APP" > "$M/monta.log" 2>&1 || { tail -5 "$M/monta.log"; falha "Não foi possível montar o app."; }
  echo "$APP" > "$M/app"; echo "$nativo" > "$M/nativo"; echo "Tudo pronto em $((SECONDS-t0)) s"; echo "done: $APP"
}

# Aberto pelo NoMac: se a entrada fechar (botão Parar ou janela fechada), interrompe tudo o que começou.
vigia() {
  exec 3<&0 </dev/null
  (while read -r _ <&3; do :; done; kill -TERM -- -$$) 2>/dev/null & VIGIA=$!
  trap 'kill $VIGIA 2>/dev/null' EXIT; "$@" 3<&-
}

# Coloca no app os .framework prontos (só a parte que o motor lê) e liga o que falta à biblioteca de compatibilidade.
monta() {
  local A=$1 s=ios-arm64_x86_64-simulator f n b l c V=$W/ios/Pods; set -e
  for f in "$V/React-Core-prebuilt/React.xcframework" "$V/ReactNativeDependencies/framework/packages/react-native/ReactNativeDependencies.xcframework" "$V/hermes-engine/destroot/Library/Frameworks/universal/hermesvm.xcframework" "$W/node_modules/expo-modules-jsi/apple/Products/ExpoModulesJSI.xcframework"; do
    n=$(basename "$f" .xcframework); [ -d "$f/$s/$n.framework" ] || continue
    [ -f "$A/Frameworks/$n" ] && rm "$A/Frameworks/$n"; mkdir -p "$A/Frameworks/$n.framework"
    python3 -I "$AQUI/thin.py" "$f/$s/$n.framework/$n" "$A/Frameworks/$n.framework/$n"
    cp "$f/$s/$n.framework/Info.plist" "$A/Frameworks/$n.framework/" 2>/dev/null || true; cp -r "$f/$s/$n.framework"/*.bundle "$A/Frameworks/$n.framework/" 2>/dev/null || true
  done
  mkdir -p "$A/Frameworks/NoMacCompat.framework"; cp "$NM/compat/NoMacCompat.framework/NoMacCompat" "$A/Frameworks/NoMacCompat.framework/"
  for b in "$A"/Frameworks/*.framework; do
    n=$(basename "$b" .framework); [ "$n" = NoMacCompat ] && continue; [ -f "$b/$n" ] || continue; c=()
    for l in $(llvm-objdump --macho --dylibs-used "$b/$n" | awk 'NR>1{print $1}' | grep -E '^/(System|usr/lib)' | grep -vE 'libobjc|libSystem'); do [ -e "$NOMAC_SDK$l" ] || c+=(-change "$l" @rpath/NoMacCompat.framework/NoMacCompat); done
    [ ${#c[@]} -eq 0 ] || llvm-install-name-tool "${c[@]}" "$b/$n"
    python3 -I "$AQUI/plan.py" "$b/$n"
  done
  python3 -I "$AQUI/plan.py" "$A/$(basename "$A" .app)"; set +e
}

# Liga o servidor de desenvolvimento e mantém a cópia igual à pasta original. Termina quando a entrada fecha.
vivo() {
  [ -d "$W/node_modules" ] || falha "Compile o app antes."
  usa_build; unset CI; cd "$W" || exit 1; [ -d "$O/ios" ] || FORA+=(--exclude=/ios); FORA+=(--exclude=/app.json --exclude=/ios --exclude=/package.json --exclude=/package-lock.json)
  curl -s -m 2 localhost:8081/status >/dev/null && falha "A porta 8081 já está em uso por outro servidor. Feche-o e rode de novo."
  if [ -d node_modules/expo ]; then c=(node node_modules/expo/bin/cli start --offline --port 8081); else c=(node node_modules/react-native/cli.js start --port 8081); fi
  EXPO_OFFLINE=1 setsid "${c[@]}" < /dev/null > >(sed -u "s#$W/#$O/#g; s/\x1b\[[0-9;]*m//g") 2>&1 & local S=$!
  trap 'kill -- -$S 2>/dev/null; kill $C 2>/dev/null' EXIT; trap 'exit 0' TERM INT HUP
  # se a janela morrer de repente os traps podem não rodar; este vigia, em sessão própria, encerra o servidor
  setsid bash -c 'while kill -0 $1 2>/dev/null; do sleep 1; done; kill -- -$2 2>/dev/null' _ $$ $S </dev/null >/dev/null 2>&1 &
  (while sleep 1; do copia 2>/dev/null; done) & C=$!
  for _ in $(seq 60); do curl -s -m 2 localhost:8081/status | grep -q running && { echo "NOMAC-VIVO"; break; }; kill -0 $S 2>/dev/null || exit 1; sleep 0.5; done
  cat >/dev/null            # o NoMac fecha a entrada quando não precisa mais
}
case "${1:-}" in rodar) if [ "${3:-}" = janela ]; then vigia rodar; else rodar; fi;; vivo) vivo;; *) falha "uso: rn.sh rodar|vivo PASTA";; esac
