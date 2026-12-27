import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const MANY = 100;
// Conversas com o assistente, um arquivo por projeto na pasta de dados do NoMac (nunca dentro do projeto).
export function createChats(folder) {
  const at = (dir) => path.join(folder, `${createHash('sha256').update(path.resolve(dir).toLowerCase()).digest('hex').slice(0, 24)}.json`);
  return {
    load(dir) { try { const l = JSON.parse(readFileSync(at(dir), 'utf8')).chats; return Array.isArray(l) ? l.filter((c) => c?.id && Array.isArray(c.messages)) : []; } catch { return []; } },
    save(dir, chats) {
      const file = at(dir); mkdirSync(folder, { recursive: true });
      // Desfazer guarda arquivos inteiros: vale só enquanto o projeto está aberto.
      writeFileSync(`${file}.novo`, JSON.stringify({ dir, chats: chats.slice(0, MANY).map((c) => ({ ...c, messages: c.messages.map(({ undo, step, ...m }) => m) })) })); renameSync(`${file}.novo`, file);
    },
  };
}
// O que já foi dito, para um assistente que não tem esta conversa na memória dele.
export function transcript(messages, max = 12000) {
  const all = messages.filter((m) => m.text?.trim()).map((m) => `${m.from === 'voce' ? 'Pessoa' : m.name}: ${m.text.trim()}`).join('\n\n');
  return all.length > max ? `[…]${all.slice(-max)}` : all;
}
