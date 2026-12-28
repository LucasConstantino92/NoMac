#!/usr/bin/env bash
# shaders.sh PASTA_DO_FLUTTER PASTA_DE_TRABALHO : converte os shaders abertos do Flutter para o Metal do simulador (que roda no processador).
# Deixa o resultado em PASTA_DE_TRABALHO/impeller.metallib (e .dylib).
set -uo pipefail
export E=$1/engine/src/flutter/impeller C=$1/bin/cache/artifacts/engine/linux-x64 T=$2/shaders
mkdir -p "$T"
converte() {
  local f=$1 n t h=(); n=$(basename "$f"); t=${n##*.}
  # mesmas opções do BUILD.gn do Flutter para o iPhone: números de meia precisão nas cores e texturas
  case $n in *_ssbo*) ;; framebuffer_*) h=(--require-framebuffer-fetch);; *) h=(--use-half-textures);; esac
  "$C/impellerc" --metal-ios --input="$f" --input-type="$t" --sl="$T/$n.metal" --spirv="$T/$n.spv" --include="$E/compiler/shader_lib" --include="$(dirname "$f")" --include="$E/entity/shaders" --entry-point-prefix=imp_ --define=IMPELLER_TARGET_METAL --define=IMPELLER_TARGET_METAL_IOS "${h[@]}" > "$T/$n.log" 2>&1 \
    || { echo "não converteu $n: $(tail -2 "$T/$n.log" | tr '\n' ' ')"; return 0; }
  # constantes e estruturas têm o mesmo nome em vários arquivos: cada um ganha o seu
  for v in $(grep -oE '^constant [a-z0-9]+ [a-z_]+ = is_function|^struct [A-Za-z_]+' "$T/$n.metal" | sed -E 's/ = is_function//' | awk '{print $NF}' | sort -u); do sed -i "s/\b$v\b/${v}_${n//./_}/g" "$T/$n.metal"; done
  # o valor que depende da escolha do app é calculado a cada desenho; como constante, ficava preso no valor padrão (toda mistura de cor saía igual)
  sed -i -E 's/^constant [a-z0-9]+ ([A-Za-z0-9_]+) = (is_function_constant_defined.*);$/#define \1 (\2)/' "$T/$n.metal"
}
export -f converte
find "$E/entity/shaders" \( -name '*.frag' -o -name '*.vert' \) -print0 | xargs -0 -P 8 -n 1 bash -c 'converte "$0"'
# com as instruções de vetor e de meia precisão do processador, quando ele tem
export V=; grep -qw avx2 /proc/cpuinfo && grep -qw f16c /proc/cpuinfo && grep -qw fma /proc/cpuinfo && V="-mavx2 -mfma -mf16c"
python3 -I - "$(dirname "$(readlink -f ~/.local/bin/isim)")" "$2/impeller.metallib.dylib" "$T"/*.metal <<'P' || isim metal-compile -o "$2/impeller.metallib.dylib" "$T"/*.metal || exit 1
import os, sys
sys.path.insert(0, sys.argv[1]); sys.dont_write_bytecode = True
import mslc
cc = mslc.isim_cc
mslc.isim_cc = lambda: cc() + os.environ['V'].split()
mslc.compile(sys.argv[3:], sys.argv[2])
P
{ echo "ISIMMETALLIB 1"; cat "$T"/*.metal; } > "$2/impeller.metallib"
