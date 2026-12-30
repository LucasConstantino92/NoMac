import http from 'node:http';
import net from 'node:net';
import { LINUX, open as openProcess } from './exec.js';
import { MOTOR_DIR, wslArgs } from './isim.js';

const HOSTS = ['::1', '127.0.0.1'];
// O servidor de desenvolvimento (Metro) que está aberto neste computador: responde em qual endereço?
export async function findMetro(port, hosts = HOSTS) {
  for (const host of hosts) {
    const text = await new Promise((resolve) => {
      const q = http.get({ host, port, path: '/status', timeout: 4000 }, (r) => { let t = ''; r.on('data', (d) => { t += d; }); r.on('end', () => resolve(t)); });
      q.on('error', () => resolve('')); q.on('timeout', () => q.destroy());
    });
    if (text.includes('packager-status:running')) return host;
  }
  return null;
}
export const block = (n, type, data = Buffer.alloc(0)) => { const h = Buffer.alloc(9); h.writeUInt32BE(n); h.write(type, 4, 'latin1'); h.writeUInt32BE(data.length, 5); return Buffer.concat([h, data]); };
export function blocks(onBlock) {
  let buf = Buffer.alloc(0);
  return (d) => {
    buf = Buffer.concat([buf, d]);
    while (buf.length >= 9) {
      const size = buf.readUInt32BE(5);
      if (buf.length < 9 + size) return;
      onBlock(buf.readUInt32BE(0), String.fromCharCode(buf[4]), Buffer.from(buf.subarray(9, 9 + size)));
      buf = buf.subarray(9 + size);
    }
  };
}
// Leva o Metro do Windows até o app, que roda no Linux. Mesma forma de um processo de exec.js: { done, kill }.
export function bridge({ port, host }, o = {}) { return LINUX && !o.open ? watch({ port, host }) : carry({ port, host }, o); }
// No Linux o app já alcança a porta do Expo sozinho; só falta perceber quando ele fecha.
function watch(to) {
  let end; const done = new Promise((r) => { end = r; }), kill = () => { clearInterval(timer); end({ code: 0 }); };
  const timer = setInterval(() => { const s = net.connect(to); s.once('connect', () => s.destroy()); s.once('error', kill); }, 1000); timer.unref?.();
  return { done, kill };
}
function carry({ port, host }, { onLine = () => {}, open = () => openProcess('wsl.exe', wslArgs(['python3', '-I', 'metro.py', String(port)], MOTOR_DIR)) } = {}) {
  const child = open(), sockets = new Map();
  const send = (n, type, data, from) => { if (child.stdin.writable && !child.stdin.write(block(n, type, data)) && from) { from.pause(); child.stdin.once('drain', () => from.resume()); } };
  child.stdin.setMaxListeners(0); child.stdin.on('error', () => {});
  child.stdout.on('data', blocks((n, type, data) => {
    if (type === 'A') {
      const s = net.connect({ port, host }); sockets.set(n, s);
      s.on('data', (d) => send(n, 'D', d, s)); s.on('error', () => {});
      s.on('close', () => { look(); if (sockets.delete(n)) send(n, 'F'); });
    } else if (type === 'D') sockets.get(n)?.write(data);
    else { const s = sockets.get(n); sockets.delete(n); s?.end(); }
  }));
  // O Expo fechou: a ponte sai na hora. Se ficasse, o Windows veria a porta ocupada quando o Expo abrisse de novo.
  let ended = false, looking = false;
  const kill = () => { if (ended) return; ended = true; clearInterval(timer); child.stdin.end(); setTimeout(() => child.kill(), 1000).unref(); };
  const look = () => {
    if (looking || ended) return; looking = true;
    const s = net.connect({ port, host }), over = (gone) => { looking = false; s.destroy(); if (gone) kill(); };
    s.once('connect', () => over(sockets.size > 400)); s.once('error', () => over(true));
  };
  const timer = setInterval(look, 1000); timer.unref?.();
  let rest = '';
  child.stderr.on('data', (d) => { const lines = (rest + d).split(/\r?\n/); rest = lines.pop(); lines.forEach((l) => onLine(l)); });
  const done = new Promise((r) => { child.on('error', (e) => r({ code: -1, error: e.message })); child.on('close', (code) => { ended = true; clearInterval(timer); sockets.forEach((s) => s.destroy()); r({ code: code ?? -1 }); }); });
  return { done, kill };
}
