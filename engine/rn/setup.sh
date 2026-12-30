#!/usr/bin/env bash
# setup.sh : baixa antes o que projetos Expo e React Native usam (o rn.sh faria isso no primeiro projeto).
. "$(dirname "$(readlink -f "$0")")/env.sh"
prepara_ambiente
