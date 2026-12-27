#!/usr/bin/env bash
# ide.sh swift|flutter|expo|react-native PASTA [opções do isim build] : inteligência do editor (completar, erros, definição, usos, renomear).
# Fala o protocolo LSP pela entrada e saída. Na saída de erro avisa "RAIZ:pasta" quando está pronto.
# ide.sh indice PASTA swift|... [opções] : acompanha o que mudou no disco, sem abrir outro serviço.
set -uo pipefail
AQUI=$(cd "$(dirname "$(readlink -f "$0")")" && pwd); export PATH=$HOME/.local/bin:/usr/local/bin:/usr/bin:/bin LANG=C.UTF-8
TIPO=$1; O=$(cd "$(wslpath -u "$2")" && pwd) || exit 1; shift 2; INDICE=
[ "$TIPO" != indice ] || { INDICE=1; TIPO=$1; shift; }
C=$HOME/.cache/nomac/ide/$(printf %s "$O" | sha256sum | cut -c1-12); mkdir -p "$C"

plano() {      # como o projeto é compilado agora; muda quando entra ou sai um arquivo
  (cd "$O" && python3 -I "$AQUI/plan.py" "$C" "$TC" "$@") > "$C/plano.log" 2>&1 || { tail -3 "$C/plano.log" >&2; return 1; }
  sed -n 's/^ARQUIVO:/&/p' "$C/plano.log" >&2
}
# Expo, React Native e Flutter: as bibliotecas ficam na cópia que o rn.sh e o flutter.sh mantêm; só o código-fonte é atualizado aqui.
copia() {
  W=$1/projetos/$(basename "$O" | tr -c 'A-Za-z0-9\n' - )-$(printf %s "$O" | sha256sum | cut -c1-8); shift
  [ -e "$W/$1" ] || { echo "ESPERA" >&2; exit 0; }; shift
  # o que foi apagado ou mudou de lugar sai também da cópia, mas só nas pastas de código: o resultado da compilação fica
  rsync -a --delete --exclude=/node_modules --exclude=/.git --exclude=/build --exclude=/ios --exclude=/android --exclude=/.dart_tool --exclude=/.expo --exclude=/saida --exclude=/.nomac --exclude=/expo-env.d.ts --exclude=/.flutter-plugins-dependencies --include='*/' "$@" --exclude='*' "$O/" "$W/"
  [ -z "$INDICE" ] || exit 0
  echo "RAIZ:$W" >&2; echo "PASTA:$C" >&2; cd "$W" || exit 1
}
indice() {     # um por vez, com prioridade baixa; erros no código não impedem o resto
  exec 7>"$C/trava"; flock 7
  python3 -I - "$C" <<'P' | nice -n 10 xargs -0 -r sh -c 'cd "$1" && shift && exec "$@"' x > "$C/indice.log" 2>&1
import json, os, sys
c = sys.argv[1]; e = json.load(open(c + '/compile_commands.json'))
if e:
    os.makedirs(c + '/obj', exist_ok=True)
    json.dump({x['file']: {'object': f'{c}/obj/{i}.o'} for i, x in enumerate(e)}, open(c + '/saidas.json', 'w'))
    sys.stdout.write('\0'.join([e[0]['directory'], *e[0]['arguments'], '-index-ignore-system-modules', '-output-file-map', c + '/saidas.json', '-enable-batch-mode', '-j', '4', '-c']))
P
  return 0
}

case $TIPO in
  swift)
    TC=$(isim toolchain which) || exit 1; R=$(dirname "$(dirname "$(readlink -f ~/.local/bin/isim)")")
    plano "$@" || exit 1
    [ -z "$INDICE" ] || { indice; exit; }
    # o serviço pede uma libxml2 que o Ubuntu novo não traz; o motor tem uma
    mkdir -p "$C/lib"; for l in libxml2.so.2 libicuuc.so.70 libicudata.so.70; do ln -sfn "$R/lib/$l" "$C/lib/$l"; done
    echo "RAIZ:$O" >&2; echo "PASTA:$C" >&2; cd "$C" || exit 1
    LD_LIBRARY_PATH=$C/lib exec "$TC/bin/sourcekit-lsp" --default-workspace-type compilationDatabase 2>"$C/servico.log" ;;
  flutter)
    copia "$HOME/.local/share/nomac/flutter" .dart_tool/package_config.json --include='*.dart'
    exec "$HOME/.local/share/nomac/flutter/flutter/bin/cache/dart-sdk/bin/dart" language-server --protocol=lsp --suppress-analytics 2>"$C/servico.log" ;;
  expo|react-native)
    N=$HOME/.local/share/nomac/rn; copia "$N" node_modules --include='*.ts' --include='*.tsx' --include='*.js' --include='*.jsx' --include=/tsconfig.json
    export PATH=$N/node/bin:$PATH
    if [ ! -x "$N/ts/node_modules/.bin/tsc" ]; then      # o TypeScript do serviço; o do projeto fica como está
      (exec 7>"$N/ts.trava"; flock 7; [ -x "$N/ts/node_modules/.bin/tsc" ] || { mkdir -p "$N/ts.novo" && cd "$N/ts.novo" && npm install --no-audit --no-fund --silent typescript@7.1.2 && rm -rf "$N/ts" && mv "$N/ts.novo" "$N/ts"; }) >"$C/plano.log" 2>&1 </dev/null || exit 1
    fi
    exec "$N/ts/node_modules/.bin/tsc" --lsp --stdio 2>"$C/servico.log" ;;
esac
