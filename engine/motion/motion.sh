#!/usr/bin/env bash
# Monta a CoreMotion do NoMac (só na primeira vez que um app pede os sensores). Escreve em $1.
set -e
AQUI=$(cd "$(dirname "$0")" && pwd); SAIDA=$1; [ -f "$SAIDA" ] && exit 0
export PATH="$HOME/.local/bin:$PATH"; mkdir -p "$(dirname "$SAIDA")"
exec 8>"$(dirname "$SAIDA")/.trava"; flock 8; [ -f "$SAIDA" ] && exit 0
echo "Preparando os sensores de movimento (só na primeira vez)…"
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT; cp "$AQUI"/{CoreMotion,Extras}.swift "$T/"; cd "$T"
SDK=$(dirname "$(dirname "$(readlink -f "$HOME/.local/bin/isim")")")/sdk; A=()
for c in CMLogItem CMAccelerometerData CMGyroData CMMagnetometerData CMAttitude CMDeviceMotion CMMotionManager CMPedometerData CMPedometerEvent CMPedometer CMMotionActivity CMMotionActivityManager CMAltitudeData CMAltimeter CMHeadphoneMotionManager; do
  for k in OBJC_CLASS OBJC_METACLASS; do A+=(-Wl,-alias,"_${k}_\$_$c,_${k}_\$__TtC10CoreMotion${#c}$c"); done
done
{ isim swiftc -parse-as-library -module-name CoreMotion -module-link-name swiftCoreMotion -swift-version 5 -O -wmo -Xfrontend -disable-objc-attr-requires-foundation-module -enable-library-evolution \
    -emit-module -emit-module-path "$T/CoreMotion.swiftmodule" -c CoreMotion.swift Extras.swift -o m.o \
  && isim cc -dynamiclib m.o -o pronta -install_name /usr/lib/swift/libswiftCoreMotion.dylib "$SDK"/usr/lib/swift/libswift{Core,ObjectiveC,Foundation,Dispatch,_Concurrency}.dylib -framework Foundation -lobjc "${A[@]}"; } > registro 2>&1 \
  || { grep -m3 -iE 'error|undefined' registro; echo "Não foi possível preparar os sensores de movimento. O app abre com o iPhone parado."; exit 1; }
mv pronta "$SAIDA"
