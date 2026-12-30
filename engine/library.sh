#!/usr/bin/env bash
# library.sh npm|pub PASTA por|tirar NOME   : põe ou tira uma biblioteca do projeto, na versão que combina com ele.
# library.sh swift ENDERECO                 : diz a versão mais nova de um pacote Swift e o que ele oferece.
# Tudo é resolvido em uma pasta provisória; o projeto só muda no fim, se deu certo.
set -uo pipefail
EU=$(cd "$(dirname "$(readlink -f "$0")")" && pwd)
falha() { echo "NOMAC-FALHA $1"; exit 1; }
T=$(mktemp -d) || exit 1; trap 'rm -rf "$T"' EXIT
case "${2:-}" in [A-Za-z]:*) O=$(wslpath -u "$2");; *) O=${2:-};; esac

case "${1:-}" in
npm)
  . "$EU/rn/env.sh"; [ -x "$NM/node/bin/node" ] || falha "Execute o app uma vez antes, para o NoMac preparar o Node."
  export PATH=$NM/node/bin:$LIMPO CI=1
  timeout 200 node "$EU/library.mjs" "$O" "$3" "$4" "$T" || exit 1;;
pub)
  FL=${NOMAC_FLUTTER:-$HOME/.local/share/nomac/flutter}/flutter/bin/flutter; [ -x "$FL" ] || falha "Execute o app uma vez antes, para o NoMac preparar o Flutter."
  export PATH=/usr/local/bin:/usr/bin:/bin FLUTTER_SUPPRESS_ANALYTICS=true CI=true
  cp "$O/pubspec.yaml" "$T/" && cp "$O/pubspec.lock" "$T/" 2>/dev/null; mkdir -p "$T/lib"
  (cd "$T" && timeout 200 "$FL" pub "$([ "$3" = por ] && echo add || echo remove)" "$4") > "$T/saida.log" 2>&1 || { r=$(grep -vE '^(Resolving|Downloading|\s*$)' "$T/saida.log" | head -4 | tr '\n' ' '); falha "${r:-O pub não conseguiu fazer isso.}"; }
  cat "$T/pubspec.yaml" > "$O/pubspec.yaml"; [ ! -f "$O/pubspec.lock" ] || cat "$T/pubspec.lock" > "$O/pubspec.lock"
  echo "NOMAC-OK {}";;
swift)
  export GIT_TERMINAL_PROMPT=0
  tags=$(timeout 40 git ls-remote --tags --refs -- "$2" 2>/dev/null | sed -nE 's#.*refs/tags/(v?[0-9]+\.[0-9]+\.[0-9]+)$#\1#p' | sed -E 's/^v?(.*)$/\1 &/' | sort -V | tail -40 | cut -d' ' -f2 | tac)
  [ -n "$tags" ] || falha "Não encontrei versões nesse endereço. Confira se é o de um pacote Swift."
  timeout 90 git clone -q --filter=tree:0 --no-checkout -- "$2" "$T/p" 2>/dev/null || falha "Não foi possível baixar o pacote."
  # A versão mais nova que o Swift daqui entende: um pacote pode já pedir um Swift que ainda não temos.
  TC=$(ls -d "$HOME"/.local/share/swiftly/toolchains/*/usr | tail -1); tem=$(basename "$(dirname "$TC")"); v=
  for t in $tags; do
    pede=$(timeout 20 git -C "$T/p" show "$t:Package.swift" 2>/dev/null | sed -nE '1,3s#^//[[:space:]]*swift-tools-version[[:space:]]*:?[[:space:]]*([0-9.]+).*#\1#p' | head -1)
    [ "$(printf '%s\n' "${pede:-0}" "$tem" | sort -V | tail -1)" = "$tem" ] && { v=$t; break; }
  done
  [ -n "$v" ] || falha "Esse pacote pede um Swift mais novo do que o do NoMac."
  timeout 60 git -C "$T/p" checkout -q "$v" 2>/dev/null || falha "Não foi possível baixar o pacote."
  [ -f "$T/p/Package.swift" ] || falha "Esse repositório não é um pacote Swift."
  bash "$EU/debug/debug.sh" preparar >/dev/null 2>&1
  LD_LIBRARY_PATH=$HOME/.local/share/nomac/depurador/xml PATH=$TC/bin:$PATH timeout 60 "$TC/bin/swift" package --package-path "$T/p" --scratch-path "$T/s" dump-package > "$T/d.json" 2>"$T/erro" || falha "Não foi possível ler o pacote."
  python3 -I - "$T/d.json" "${v#v}" <<'P'
import json, sys
data = json.load(open(sys.argv[1], encoding='utf-8'))
print('NOMAC-OK ' + json.dumps({'versao': sys.argv[2], 'produtos': [p['name'] for p in data['products'] if 'library' in p['type']]}))
P
  ;;
*) exit 2;;
esac
