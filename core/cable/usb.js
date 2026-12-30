import net from 'node:net';
import tls from 'node:tls';
import { open } from 'node:fs/promises';
import { build, parse } from './plist.js';

// Fala com o iPhone ligado no cabo. O serviço da Apple para Windows (Apple Mobile Device Support, porta 27015) leva a conversa até o aparelho,
// e a confiança é a que a pessoa já deu nele ao tocar em Confiar. O NoMac só usa essa confiança, não cria nem guarda outra.
// No Linux quem faz esse papel é o usbmuxd, que atende num arquivo em vez de numa porta. A conversa é a mesma.
export const PORT = Number(process.env.NOMAC_USB) || (process.platform === 'linux' ? '/var/run/usbmuxd' : 27015), LOCKDOWN = 62078, WAIT = 15000;
const fail = (code, text) => Object.assign(new Error(text), { code });
const LOCKED = () => fail('locked', 'Desbloqueie o iPhone e tente de novo.');
const TRUST = () => fail('trust', 'Desbloqueie o iPhone e toque em Confiar. Se a pergunta não aparecer, tire e ligue o cabo de novo.');

// Lê e escreve pedaços de tamanho certo num canal.
class Wire {
  constructor(socket) { this.s = socket; socket.on('error', (e) => { this.error = e; }); }
  read(n, wait = WAIT) {
    if (!n) return Promise.resolve(Buffer.alloc(0));
    const { s } = this;
    return new Promise((ok, no) => {
      const done = (fn, v) => { clearTimeout(clock); s.off('readable', look); s.off('close', gone); s.off('end', gone); fn(v); };
      const gone = () => done(no, fail('gone', 'O iPhone parou de responder. Confira o cabo e tente de novo.'));
      const look = () => { if (s.readableLength < n && !s.destroyed) s.read(0); const b = s.readableLength >= n ? s.read(n) : null; if (b) done(ok, b); else if (s.destroyed || s.readableEnded) gone(); };
      const clock = setTimeout(gone, wait);
      s.on('readable', look); s.on('close', gone); s.on('end', gone); look();
    });
  }
  write(b) { return new Promise((ok, no) => this.s.write(b, (e) => (e ? no(fail('gone', 'O iPhone parou de responder. Confira o cabo e tente de novo.')) : ok()))); }
  // Mensagens dos serviços do aparelho: tamanho e lista de propriedades.
  async ask(o, wait) { if (o) { const b = build(o), h = Buffer.alloc(4); h.writeUInt32BE(b.length); await this.write(Buffer.concat([h, b])); } const n = (await this.read(4, wait)).readUInt32BE(); if (n > 64e6) throw fail('gone', 'O iPhone mandou uma resposta que o NoMac não entende.'); return parse(await this.read(n, wait)); }
  close() { this.s.destroy(); }
}

const connect = (port) => new Promise((ok, no) => {
  const s = net.connect(typeof port === 'string' ? { path: port } : { port, host: '127.0.0.1' }, () => { s.off('error', bad); s.setNoDelay(true); ok(new Wire(s)); });
  const bad = () => no(fail('service', 'Falta o iTunes, que conversa com o iPhone pelo cabo.'));
  s.once('error', bad);
});
async function mux(port, o) {
  const w = await connect(port), b = build({ ClientVersionString: 'NoMac', ProgName: 'NoMac', kLibUSBMuxVersion: 3, ...o }), h = Buffer.alloc(16);
  [16 + b.length, 1, 8, 1].forEach((v, i) => h.writeUInt32LE(v, i * 4));
  try { await w.write(Buffer.concat([h, b])); const n = (await w.read(16)).readUInt32LE(); if (n < 16 || n > 16e6) throw fail('gone', 'O programa da Apple mandou uma resposta que o NoMac não entende.'); return [w, parse(await w.read(n - 16))]; }
  catch (e) { w.close(); throw e; }
}
const once = async (port, o) => { const [w, r] = await mux(port, o); w.close(); return r; };
async function dial(port, id, to) {
  const [w, r] = await mux(port, { MessageType: 'Connect', DeviceID: id, PortNumber: ((to & 255) << 8) | (to >> 8) });
  if (r.Number) { w.close(); throw fail('gone', 'O iPhone não respondeu. Tire e ligue o cabo de novo.'); }
  return w;
}
// O aparelho usa um certificado próprio, criado quando a pessoa tocou em Confiar. Não há autoridade para conferir, e a conversa não sai do cabo.
const secure = (w, pair) => new Promise((ok, no) => {
  const bad = () => no(TRUST()), s = tls.connect({ socket: w.s, key: pair.HostPrivateKey, cert: pair.HostCertificate, rejectUnauthorized: false, checkServerIdentity: () => undefined }, () => { s.off('error', bad); s.off('close', bad); ok(new Wire(s)); });
  s.once('error', bad); s.once('close', bad);
});

export async function list(port = PORT) {
  const { DeviceList = [] } = await once(port, { MessageType: 'ListDevices' });
  return DeviceList.map((d) => ({ id: d.DeviceID, udid: d.Properties.SerialNumber, type: d.Properties.ConnectionType })).filter((d) => d.type === 'USB');
}

export class Phone {
  constructor({ id, udid }, port = PORT) { Object.assign(this, { id, udid, port }); }
  async request(o) {
    const r = await this.wire.ask({ Label: 'NoMac', ...o });
    if (r.Error === 'PasswordProtected') throw LOCKED();
    if (/^(InvalidHostID|PairingDialogResponsePending|UserDeniedPairing|InvalidPairRecord|SessionInactive)$/.test(r.Error)) throw TRUST();
    if (r.Error) throw fail(r.Error, `O iPhone recusou o pedido (${r.Error}).`);
    return r;
  }
  value(Key, Domain) { return this.request({ Request: 'GetValue', Key, Domain }).then((r) => r.Value, (e) => { if (['locked', 'trust', 'gone'].includes(e.code)) throw e; }); }
  async open() {
    this.wire = await dial(this.port, this.id, LOCKDOWN);
    try {
      const { PairRecordData } = await once(this.port, { MessageType: 'ReadPairRecord', PairRecordID: this.udid });
      if (!PairRecordData) throw TRUST();
      this.pair = parse(PairRecordData);
      const s = await this.request({ Request: 'StartSession', HostID: this.pair.HostID, SystemBUID: this.pair.SystemBUID });
      if (s.EnableSessionSSL) this.wire = await secure(this.wire, this.pair);
      return this;
    } catch (e) { this.close(); throw e; }
  }
  async service(name) {
    const { Port, EnableServiceSSL } = await this.request({ Request: 'StartService', Service: name }), w = await dial(this.port, this.id, Port);
    try { return EnableServiceSSL ? await secure(w, this.pair) : w; } catch (e) { w.close(); throw e; }
  }
  async info() {
    const [name, market, type, ios] = [await this.value('DeviceName'), await this.value('MarketingName'), await this.value('ProductType'), await this.value('ProductVersion')];
    return { name, model: market || type, ios, dev: await this.value('DeveloperModeStatus', 'com.apple.security.mac.amfi') };
  }
  close() { this.wire?.close(); }
}

// Pasta de entrada do aparelho (AFC): é por ela que o app chega antes de instalar.
class Inbox {
  constructor(wire) { this.w = wire; this.n = 0; }
  async call(op, head, data = Buffer.alloc(0)) {
    const h = Buffer.alloc(40); h.write('CFA6LPAA', 'latin1');
    [40 + head.length + data.length, 40 + head.length, this.n++, op].forEach((v, i) => h.writeBigUInt64LE(BigInt(v), 8 + i * 8));
    await this.w.write(Buffer.concat([h, head, data]));
    const r = await this.w.read(40, 60000), size = Number(r.readBigUInt64LE(8)) - 40; if (size < 0 || size > 1e6) throw fail('gone', 'O iPhone mandou uma resposta que o NoMac não entende.');
    const body = await this.w.read(size), code = Number(r.readBigUInt64LE(32)) === 1 ? Number(body.readBigUInt64LE()) : 0;
    if (code) throw fail(code, code === 18 ? 'O iPhone está sem espaço livre.' : `O iPhone não aceitou o arquivo (erro ${code}).`);
    return body;
  }
  async put(file, to, tell) {
    const f = await open(file);
    try {
      const { size } = await f.stat(), mode = Buffer.alloc(8); mode[0] = 3;
      const handle = (await this.call(13, Buffer.concat([mode, Buffer.from(`${to}\0`)]))).subarray(0, 8), part = Buffer.alloc(262144);
      for (let at = 0; at < size;) { const { bytesRead } = await f.read(part, 0, part.length, at); if (!bytesRead) throw new Error('O arquivo do app mudou durante a cópia. Tente de novo.'); await this.call(16, handle, part.subarray(0, bytesRead)); at += bytesRead; tell(at / size); }
      await this.call(20, handle);
    } finally { await f.close(); }
  }
}
const WHY = {
  MismatchedApplicationIdentifierEntitlement: 'O iPhone já tem este app, assinado por outra equipe. Apague o app do iPhone e tente de novo.',
  ApplicationVerificationFailed: 'O iPhone recusou a assinatura do app. Confira se o certificado e o perfil são da mesma equipe e ainda valem.',
  DeviceOSVersionTooLow: 'O app pede uma versão do iOS mais nova que a deste iPhone.',
  DeviceNotSupportedByThinning: 'Este app foi montado para outro modelo de aparelho.',
};
export async function install(phone, file, tell = () => {}) {
  const inbox = new Inbox(await phone.service('com.apple.afc')), to = 'PublicStaging/NoMac.ipa';
  try {
    await inbox.call(9, Buffer.from('PublicStaging\0')).catch((e) => { if (e.code === 'gone') throw e; });      // já existe na maioria
    await inbox.put(file, to, (part) => tell({ step: 'copiar', part }));
    const w = await phone.service('com.apple.mobile.installation_proxy');
    try {
      tell({ step: 'instalar', part: 0 });
      for (let r = await w.ask({ Command: 'Install', ClientOptions: {}, PackagePath: to }, 300000); ; r = await w.ask(null, 300000)) {
        if (r.Error) throw fail(r.Error, WHY[r.Error] ?? `O iPhone não instalou o app (${r.Error}). ${r.ErrorDescription ?? ''}`.trim());
        if (r.Status === 'Complete') break;
        tell({ step: 'instalar', part: (r.PercentComplete ?? 0) / 100 });
      }
    } finally { w.close(); }
  } finally { await inbox.call(8, Buffer.from(`${to}\0`)).catch(() => {}); inbox.w.close(); }
}
// Faz a opção Modo de Desenvolvedor aparecer nos Ajustes do iPhone. Quem liga é a pessoa, no aparelho.
export async function revealDevMode(phone) { const w = await phone.service('com.apple.amfi.lockdown'); try { await w.ask({ action: 0 }); } finally { w.close(); } }
