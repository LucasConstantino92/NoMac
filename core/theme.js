import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { argsFor, ASSISTANTS, command, find, parse } from './assist.js';
import { check } from '../ui/themes.js';

const PROMPT = `Crie um tema de cores para a janela de um editor de código com um iPhone simulado ao lado. Não leia nem mude arquivos.
Responda só com um objeto JSON, sem texto antes ou depois e sem bloco de código, neste formato:
{"name":"nome curto, até 20 letras","fundo":"#rrggbb","lado":"#rrggbb","tinta":"#rrggbb","acao":"#rrggbb","estilo":"aurora","palco":["#rrggbb","#rrggbb","#rrggbb"],"codigo":["#rrggbb","#rrggbb","#rrggbb","#rrggbb","#rrggbb"]}
fundo: fundo do editor, calmo e pouco saturado. lado: barras laterais, bem perto do fundo. tinta: texto, com muito contraste. acao: botões e destaques, a cor mais marcante.
estilo e palco: o cenário atrás do iPhone, onde o tema mostra sua personalidade. aurora = duas manchas de luz (cores 1 e 3) sobre a cor 2; brilho = luz da cor 1 no centro sobre a 2; pontos = pontos da cor 1 sobre a 2; grade = linhas das cores 1 e 3 sobre a 2; liso = só a cor 1.
codigo: palavra reservada, texto entre aspas, comentário (discreto), número, tipo. Cinco cores que se distinguem entre si e combinam com o tema.
Se a pessoa citar algo real (um lugar, um time, um filme), parta das cores que todos ligam a ele. O nome vai no idioma do pedido.`;

// Uma pergunta só à IA. Roda numa pasta vazia, só de leitura, longe do projeto da pessoa.
export async function once({ who, prompt, run = command, locate = find, wait = 120000 }) {
  const name = ASSISTANTS.find(([id]) => id === who)?.[1];
  if (!name) throw new Error('Assistente desconhecido.');
  const exe = await locate(who);
  if (!exe) throw new Error(`O ${name} não está instalado neste computador.`);
  const cwd = await mkdtemp(path.join(os.tmpdir(), 'nomac-ia-'));
  let out = '', error = null, late = false;
  try {
    const p = run(exe, argsFor(who, { edit: false }), { cwd, input: prompt, onLine: (l) => { const e = parse(who, l); if (e.delta) out += e.delta; if (e.error) error = e.error; } });
    const timer = setTimeout(() => { late = true; p.kill(); }, wait), r = await p.done;
    clearTimeout(timer);
    if (late) throw new Error('A IA demorou demais. Tente de novo.');
    if (r.code !== 0 || error) throw new Error(/log ?in|auth|401|credential/i.test(error ?? '') ? `Entre na sua conta do ${name} para usar aqui.` : error ?? `O ${name} fechou antes de responder.`);
  } finally { await rm(cwd, { recursive: true, force: true }).catch(() => {}); }
  return out.trim();
}
export async function invent({ who, text, ...more }) {
  text = String(text ?? '').trim().slice(0, 500);
  if (!text) throw new Error('Descreva o tema que você quer.');
  const out = await once({ who, prompt: `${PROMPT}\n\nPedido da pessoa: ${text}`, ...more });
  let data; try { data = JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1)); } catch { /* check explica */ }
  return check(data);
}
