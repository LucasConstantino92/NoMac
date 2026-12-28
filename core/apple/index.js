import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parse } from '../cable/plist.js';
import { Apple, readKey } from './api.js';
import { signApp } from './sign.js';
import { pack, unpack } from './zip.js';

// Assina, neste computador, um app montado sem assinatura, para o iPhone que está no cabo.
// vault guarda a chave e o certificado cifrados pelo Windows (main.js): só esta conta do Windows, neste computador, consegue abrir.
export class Signer {
  constructor({ vault, api = (a) => new Apple(a) }) { Object.assign(this, { vault, api }); }
  async state() { const v = await this.vault.read(); return { ready: !!v?.account, kid: v?.account?.kid ?? null }; }
  async connect(file, issuer) {
    const account = readKey(await readFile(file, 'utf8'), path.basename(file), String(issuer ?? '').trim()); await this.api(account).all('/devices?fields[devices]=name');      // confere na Apple antes de guardar
    await this.vault.write({ account }); return this.state();
  }
  async forget() { await this.vault.write(null); }
  async sign(ipa, { udid, tell = () => {} }) {
    const v = await this.vault.read(); if (!v?.account) throw new Error('Antes, ligue a tua conta da Apple.');
    const api = this.api(v.account), dir = await mkdtemp(path.join(os.tmpdir(), 'nomac-app-'));
    try {
      tell({ name: 'Abrindo o app' }); await unpack(ipa, dir); const name = (await readdir(path.join(dir, 'Payload')).catch(() => [])).find((n) => n.endsWith('.app')); if (!name) throw new Error('Este arquivo não é um app de iPhone (.ipa).');
      const app = path.join(dir, 'Payload', name), info = parse(await readFile(path.join(app, 'Info.plist'))), id = info.CFBundleIdentifier;
      tell({ name: 'Pedindo a permissão da Apple' }); const c = v.certificate && { ...v.certificate, cert: Buffer.from(v.certificate.cert, 'base64'), chain: v.certificate.chain.map((x) => Buffer.from(x, 'base64')) }, certificate = await api.certificate(c);
      if (certificate !== c) await this.vault.write({ ...v, certificate: { ...certificate, cert: certificate.cert.toString('base64'), chain: certificate.chain.map((x) => x.toString('base64')) } });
      const profile = await api.profile({ id, certificate, udid }), from = profile.indexOf('<?xml'), prof = parse(profile.subarray(from, profile.indexOf('</plist>') + 8)), team = prof.TeamIdentifier[0];
      const entitlements = { ...prof.Entitlements, 'application-identifier': `${team}.${id}`, 'keychain-access-groups': [`${team}.${id}`] };
      tell({ name: 'Assinando' }); await signApp(app, { identity: certificate, profile, team, entitlements });
      const out = path.join(os.tmpdir(), `nomac-${path.basename(dir)}.ipa`); await writeFile(out, await pack(dir)); return out;
    } finally { await rm(dir, { recursive: true, force: true }); }
  }
}
