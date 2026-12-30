#!/usr/bin/env bash
# create.sh react-native|flutter NOME IDENTIFICADOR PASTA : projeto novo feito pela ferramenta oficial de cada tecnologia.
# Monta em uma pasta do Linux e só copia para PASTA quando está completo.
set -euo pipefail
AQUI=$(cd "$(dirname "$(readlink -f "$0")")" && pwd); NOME=$2; ID=$3; O=$(wslpath -u "$4")
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT; cd "$T"
if [ "$1" = flutter ]; then
  export PATH=/usr/local/bin:/usr/bin:/bin LANG=C.UTF-8 FLUTTER_SUPPRESS_ANALYTICS=true CI=true
  DART=$(sed -E 's/([a-z0-9])([A-Z])/\1_\2/g' <<< "$NOME" | tr 'A-Z' 'a-z')
  "$HOME/.local/share/nomac/flutter/flutter/bin/flutter" create --platforms ios,android --org "$ID" --project-name "$DART" --no-pub "$NOME" </dev/null
  rm -f "$NOME/test/widget_test.dart"      # testa o app de exemplo que o modelo troca
  sed -i 's/^  cupertino_icons:.*/&\n  shared_preferences: ^2.3.0/' "$NOME/pubspec.yaml"
else
  AQUI_NOVO=$AQUI; . "$AQUI_NOVO/rn/env.sh"; usa_build
  V=$(sed -nE 's/^ *"react-native": *"([0-9.]+)".*/\1/p' "$AQUI_NOVO/../examples/AppExpo/package.json")      # a mesma versão que o NoMac testa
  npx --yes @react-native-community/cli@20 init "$NOME" --version "$V" --package-name "$ID.$(tr 'A-Z' 'a-z' <<< "$NOME")" --skip-install --skip-git-init --pm npm --install-pods false </dev/null
  sed -i "0,/\"name\": .*/s//\"name\": \"$(tr 'A-Z' 'a-z' <<< "$NOME")\",/" "$NOME/package.json"
fi
mkdir -p "$O"; cp -r "$NOME/." "$O/"
