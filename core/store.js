import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createChats } from './chats.js';

// Projetos recentes, guardados na pasta de dados do aplicativo.
export function createStore(file) {
  let data = { recent: [], lang: null, setup: null, theme: 'auto', icons: 'material', themes: [], device: null, solto: false, topo: false, altura: null, terminal: null };
  try { data = { ...data, ...JSON.parse(readFileSync(file, 'utf8')) }; } catch { /* primeira vez */ }
  const save = () => { mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify(data)); };
  return {
    lang: () => data.lang,
    setLang(l) { data.lang = l; save(); },
    // o que foi pedido para preparar, enquanto não termina: continua sozinho depois de reiniciar o Windows
    setup: () => data.setup,
    setSetup(s) { data.setup = s; save(); },
    theme: () => data.theme,
    setTheme(id) { data.theme = id; save(); },
    icons: () => data.icons,
    setIcons(id) { data.icons = id; save(); },
    // o iPhone: último aparelho, solto ou fixo, sempre na frente, tamanho; e os comandos do terminal
    get: (k) => data[k],
    put(k, v) { data[k] = v; save(); },
    chats: () => createChats(path.join(path.dirname(file), 'conversas')),
    themes: () => data.themes,
    addTheme(t) { data.themes = [t, ...data.themes].slice(0, 24); data.theme = t.id; save(); },
    dropTheme(id) { data.themes = data.themes.filter((t) => t.id !== id); if (data.theme === id) data.theme = 'auto'; save(); },
    recent: () => data.recent,
    remember({ dir, name, label }) {
      data.recent = [{ dir, name, label }, ...data.recent.filter((r) => r.dir !== dir)].slice(0, 8);
      save();
    },
  };
}
