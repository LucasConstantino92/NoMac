#!/bin/bash
# linux.sh : roda uma vez, como root, no Linux que o NoMac cria só para ele. Cria a pessoa "nomac", sem senha.
set -e
id nomac >/dev/null 2>&1 || useradd -m -s /bin/bash nomac
echo 'nomac ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/nomac; chmod 440 /etc/sudoers.d/nomac
printf '[boot]\nsystemd=false\n[user]\ndefault=nomac\n[interop]\nappendWindowsPath=false\n' > /etc/wsl.conf
