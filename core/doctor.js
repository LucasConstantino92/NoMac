import os from 'node:os';
import { statfs } from 'node:fs/promises';
import { LINUX } from './exec.js';
import { hasItunes } from './itunes.js';

// tech: confere também o que essa tecnologia usa, para avisar antes de criar um app.
const KIT = { expo: ['react', 'Ferramentas de Expo e React Native'], 'react-native': ['react', 'Ferramentas de Expo e React Native'], flutter: ['flutter', 'Ferramentas do Flutter'] };
export async function diagnose(engine, { tech, disk = () => statfs(os.homedir()), mem = os.totalmem, apple = hasItunes, linux = LINUX } = {}) {
  const [e, d, cable] = await Promise.all([engine.check(), disk(), apple()]);
  const freeGb = Math.round((d.bavail * d.bsize) / 1e9);
  const ramGb = Math.round(mem() / 1e9);
  const items = [
    { id: 'ram', title: 'Memória', ok: ramGb >= 8, detail: `${ramGb} GB` },
    { id: 'disk', title: 'Espaço livre', ok: freeGb >= 20, detail: `${freeGb} GB` },
    ...(linux ? [] : [{ id: 'wsl', title: 'WSL2 com Linux', ok: e.wsl,
      detail: e.wsl ? 'Instalado' : 'Falta instalar.' }]),
    { id: 'isim', title: 'Motor de simulação', ok: e.isim,
      detail: e.isim ? e.version : 'Falta instalar.' },
    { id: 'tools', title: 'Compilador Swift', ok: e.tools,
      detail: e.tools ? 'Swift e clang prontos' : 'Falta instalar.' },
  ];
  items.push({ id: 'itunes', title: linux ? 'usbmuxd, para o cabo do iPhone' : 'iTunes, para o cabo do iPhone', ok: cable, optional: true, detail: cable ? 'Instalado' : 'Falta instalar.' });
  const [kit, title] = KIT[tech] ?? [];
  if (kit) { const ok = e.isim && (await engine.kits())[kit]; items.push({ id: kit, title, ok, detail: ok ? 'Instalado' : 'Falta instalar.' }); }
  return { ready: items.every((i) => i.ok || i.optional), items };
}
