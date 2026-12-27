import { randomBytes } from 'node:crypto';
import net from 'node:net';
import os from 'node:os';
import qrcode from 'qrcode-generator';

export const PORT = 8081;      // a mesma do servidor de edição: o Expo repete esta porta nos endereços que devolve

// Endereço deste computador na rede; o Wi-Fi vem antes, e redes virtuais (WSL, Hyper-V, VPN) ficam de fora.
export function address(all = os.networkInterfaces()) {
  const good = Object.entries(all).filter(([n]) => !/vEthernet|WSL|Hyper-V|VirtualBox|VMware|VPN|Tailscale|ZeroTier|Loopback/i.test(n))
    .flatMap(([n, list]) => list.filter((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')).map((a) => [n, a.address]));
  return (good.find(([n]) => /wi-?fi|wlan|wireless/i.test(n)) ?? good[0])?.[1] ?? null;
}

// Leva o app aberto no NoMac para o Expo Go de um iPhone na mesma rede. Só passa o aparelho que leu o QR code:
// o primeiro pedido traz a chave, e a partir daí o endereço dele fica liberado até fechar.
export async function share({ host = address(), port = PORT, target = { host: '127.0.0.1', port: PORT }, onPhone = () => {} } = {}) {
  if (!host) throw new Error('Este computador não está em nenhuma rede.');
  const key = randomBytes(12).toString('hex'), allowed = new Set(), open = new Set();
  const server = net.createServer((phone) => {
    const who = phone.remoteAddress;
    open.add(phone); phone.on('close', () => open.delete(phone)); phone.on('error', () => phone.destroy());
    const pass = (first) => {
      const metro = net.connect(target);
      if (first) metro.write(first);
      phone.on('close', () => metro.destroy()); metro.on('error', () => phone.destroy()); metro.on('close', () => phone.destroy());
      phone.pipe(metro).pipe(phone);
    };
    if (allowed.has(who)) return pass();
    let head = Buffer.alloc(0);
    phone.setTimeout(5000, () => { if (!allowed.has(who)) phone.destroy(); });
    const read = (chunk) => {
      head = Buffer.concat([head, chunk]);
      const end = head.indexOf('\r\n');
      if (end < 0 && head.length < 4096) return;
      phone.off('data', read); phone.pause();
      const url = /^GET (\S+) HTTP\/1\.1$/.exec(head.subarray(0, Math.max(end, 0)).toString('latin1'))?.[1];
      if (!url || new URLSearchParams(url.split('?')[1]).get('nomac') !== key) return phone.end('HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n');
      phone.setTimeout(0); allowed.add(who); onPhone(who);
      pass(head);
    };
    phone.on('data', read);
  });
  await new Promise((resolve, reject) => {
    server.once('error', (e) => reject(new Error(e.code === 'EADDRINUSE' ? 'A porta 8081 já está em uso por outro servidor. Feche-o e rode de novo.' : `Não foi possível abrir a rede: ${e.message}`)));
    server.listen(port, host, resolve);
  });
  const url = `exp://${host}:${server.address().port}/?nomac=${key}`, qr = qrcode(0, 'M');
  qr.addData(url); qr.make();
  return { url, qr: qr.createDataURL(6, 12), close() { server.close(); open.forEach((s) => s.destroy()); } };
}
