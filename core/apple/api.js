import { createPrivateKey, generateKeyPairSync, sign, X509Certificate } from 'node:crypto';
import { int, nul, oid, bits, seq, set, tag, utf8 } from './der.js';

// O caminho oficial da Apple (App Store Connect API), com a chave que a pessoa cria no site. Nunca pede a senha do Apple ID.
// Só cria o que falta para instalar no iPhone dela, e não apaga nada que não tenha o nome do NoMac.
const HOST = 'https://api.appstoreconnect.apple.com/v1', CA = 'https://www.apple.com', NAME = 'NoMac';
const b64 = (v) => Buffer.from(v).toString('base64url');
const WHY = { 401: 'A Apple não aceitou a chave. Confira o arquivo e o Issuer ID.', 403: 'A chave não tem permissão. Crie uma com a função Admin ou App Manager, e veja se há um contrato novo para aceitar no site da Apple.', 429: 'A Apple pediu para esperar. Tente de novo em alguns minutos.' };

// O arquivo da Apple (AuthKey_XXXX.p8) já traz o código da chave no nome.
export function readKey(text, name, issuer) {
  const kid = /AuthKey_([A-Z0-9]{8,14})/.exec(name)?.[1]; if (!kid) throw new Error('Escolha o arquivo AuthKey baixado do site da Apple, sem mudar o nome.');
  if (!/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(issuer ?? '')) throw new Error('O Issuer ID não está certo. Copie do site da Apple, acima da lista de chaves.');
  let k; try { k = createPrivateKey(text); } catch { /* cai na mensagem */ } if (k?.asymmetricKeyType !== 'ec') throw new Error('Este arquivo não é uma chave da Apple.');
  return { kid, issuer: issuer.toLowerCase(), key: k.export({ type: 'pkcs8', format: 'pem' }) };
}
export function csr(privateKey, publicKey) {
  const alg = seq(oid('1.2.840.113549.1.1.11'), nul), body = seq(int(0), seq(set(seq(oid('2.5.4.3'), utf8(NAME)))), publicKey.export({ type: 'spki', format: 'der' }), tag(0xa0));
  return seq(body, alg, bits(sign('sha256', body, privateKey))).toString('base64');
}
export class Apple {
  constructor(account, { fetch: get = fetch, host = HOST, ca = CA } = {}) { Object.assign(this, { account, get, host, ca }); }
  token(now = Math.floor(Date.now() / 1000)) {
    const { kid, issuer, key } = this.account, body = `${b64(JSON.stringify({ alg: 'ES256', kid, typ: 'JWT' }))}.${b64(JSON.stringify({ iss: issuer, iat: now - 10, exp: now + 600, aud: 'appstoreconnect-v1' }))}`;
    return `${body}.${sign('sha256', Buffer.from(body), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
  }
  async call(method, path, body) {
    let r; try { r = await this.get(this.host + path, { method, headers: { authorization: `Bearer ${this.token()}`, ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(30000) }); } catch { throw new Error('Não foi possível falar com a Apple. Confira a internet.'); }
    if (r.status === 204) return null; const d = await r.json().catch(() => null); if (r.ok) return d;
    throw Object.assign(new Error(WHY[r.status] ?? `A Apple recusou o pedido. ${d?.errors?.[0]?.detail ?? r.status}`), { status: r.status });
  }
  async all(path) { return (await this.call('GET', `${path}${path.includes('?') ? '&' : '?'}limit=200`)).data; }
  post(type, attributes, rel) { return this.call('POST', `/${type}`, { data: { type, attributes, ...(rel && { relationships: Object.fromEntries(Object.entries(rel).map(([k, v]) => [k, { data: v }])) }) } }).then((r) => r.data); }
  // O certificado de desenvolvimento deste computador. Reaproveita o guardado enquanto a Apple o reconhecer.
  async certificate(kept) {
    if (kept?.id && new Date(new X509Certificate(kept.cert).validTo) > new Date(Date.now() + 864e5) && (await this.all('/certificates?fields[certificates]=certificateType')).some((c) => c.id === kept.id)) return kept;
    const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 }); let c;
    try { c = await this.post('certificates', { certificateType: 'DEVELOPMENT', csrContent: csr(privateKey, publicKey) }); } catch (e) { if (e.status === 409) throw new Error('A tua conta já está no limite de certificados de desenvolvimento. Remova um que não usa no site da Apple e tente de novo.'); throw e; }
    const cert = Buffer.from(c.attributes.certificateContent, 'base64'); return { id: c.id, cert, key: privateKey.export({ type: 'pkcs8', format: 'pem' }), chain: await this.chain(cert) };
  }
  // Certificados públicos que ligam o da pessoa à raiz da Apple. Só vale o que assinou de verdade o de baixo.
  async chain(cert) {
    const x = new X509Certificate(cert), at = /(?:^|\n)OU=(G\d+)/.exec(x.issuer)?.[1] ?? 'G3', take = async (p) => { const r = await this.get(this.ca + p, { signal: AbortSignal.timeout(30000) }).catch(() => null); if (!r?.ok) throw new Error('Não foi possível falar com a Apple. Confira a internet.'); return Buffer.from(await r.arrayBuffer()); };
    const [mid, root] = await Promise.all([take(`/certificateauthority/AppleWWDRCA${at}.cer`), take('/appleca/AppleIncRootCertificate.cer')]), m = new X509Certificate(mid), top = new X509Certificate(root);
    if (!x.verify(m.publicKey) || !m.verify(top.publicKey)) throw new Error('O certificado que a Apple mandou não confere.'); return [mid, root];
  }
  async device(udid) { const id = /^[\da-f]{24}$/i.test(udid) ? `${udid.slice(0, 8)}-${udid.slice(8)}` : udid, [d] = await this.all(`/devices?filter[udid]=${id}`); if (d?.attributes.status === 'DISABLED') throw new Error('Este iPhone está desligado na tua conta da Apple. Ligue de novo no site.'); return d ?? this.post('devices', { name: 'iPhone (NoMac)', platform: 'IOS', udid: id }); }
  async bundle(id) {
    const d = (await this.all(`/bundleIds?filter[identifier]=${encodeURIComponent(id)}`)).find((b) => b.attributes.identifier === id); if (d) return d;
    try { return await this.post('bundleIds', { identifier: id, name: `NoMac ${id.replace(/[^A-Za-z0-9 ]/g, ' ')}`, platform: 'IOS' }); } catch (e) { if (e.status === 409) throw new Error(`O identificador ${id} já é de outra conta da Apple. Troque o do teu app.`); throw e; }
  }
  // Uma permissão de instalar por app e por iPhone. A anterior do NoMac sai, porque pode não ter este aparelho ou certificado.
  async profile({ id, certificate, udid }) {
    const [b, d] = [await this.bundle(id), await this.device(udid)], name = `NoMac ${id}`.slice(0, 50);
    for (const p of await this.all(`/profiles?filter[name]=${encodeURIComponent(name)}`)) if (p.attributes.name === name) await this.call('DELETE', `/profiles/${p.id}`);
    const p = await this.post('profiles', { name, profileType: 'IOS_APP_DEVELOPMENT' }, { bundleId: { type: 'bundleIds', id: b.id }, certificates: [{ type: 'certificates', id: certificate.id }], devices: [{ type: 'devices', id: d.id }] });
    return Buffer.from(p.attributes.profileContent, 'base64');
  }
}
