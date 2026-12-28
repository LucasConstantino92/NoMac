import { randomBytes } from 'node:crypto';
import { access, mkdir, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { find } from '../assist.js';
import { APP, repoOf } from '../cloud.js';
import { start } from '../exec.js';

// O app montado, sem assinatura, num Mac do GitHub, pedido e baixado pelo programa oficial do GitHub (gh). O login e o token ficam com ele; o NoMac não vê nenhum dos dois.
export const FILE = '.github/workflows/ios-device.yml';
const ENV = { GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1', NO_COLOR: '1', GH_PAGER: 'cat' };
const there = (f) => access(f).then(() => true, () => false), sleep = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
export const findGh = async (env = process.env) => { for (const d of [env.ProgramFiles, env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Programs')]) { const f = d && path.join(d, 'GitHub CLI', 'gh.exe'); if (f && await there(f)) return f; } return find('gh', env); };
const json = (out) => { const at = out.search(/^[[{]/m); try { return JSON.parse(out.slice(at)); } catch { throw new Error('O GitHub mandou uma resposta que o NoMac não entende.'); } };

export class Builds {
  constructor({ run = start, where = findGh, pause = 8000, line = () => {} } = {}) { Object.assign(this, { run, where, pause, line }); }
  // Sem limite curto de tempo: interromper o gh enquanto ele renova o login pode desfazer o login.
  async gh(args, input) {
    const exe = await this.where(); if (!exe) return { code: -1, out: '' };
    const lines = [], p = this.run(exe, args, { env: ENV, input, onLine: (l) => lines.push(l) }), { code } = await p.done;
    return { code, out: lines.join('\n').trim() };
  }
  async must(args, input) { const r = await this.gh(args, input); if (r.code) throw new Error(/HTTP 40[13]|authentication|gh auth login/i.test(r.out) ? 'Entre no GitHub de novo.' : `O GitHub não aceitou o pedido. ${r.out.split('\n').pop().slice(0, 300)}`.trim()); return r.out; }
  // O que falta para montar: cada passo diz o que é e se já está pronto. Nenhuma chave da Apple vai para o GitHub.
  async plan({ dir }, { remote, dirty } = {}) {
    const repo = repoOf(remote), made = await there(path.join(dir, FILE)), inGh = !!(await this.where()) && !(await this.gh(['auth', 'status', '--hostname', 'github.com'])).code, step = (id, done, title, why, more = {}) => ({ id, done, title: [title].flat(), why: [why].flat(), ...more });
    const pushed = !!repo && inGh && !(await this.gh(['api', `repos/${repo}/contents/${FILE}`, '--jq', '.path'])).code;
    const steps = [
      step('codigo', !!repo, 'Código no GitHub', repo ? ['Ligado a {0}.', repo] : 'O Mac do GitHub busca o código de lá. Pode ser um repositório privado.', { act: 'git' }),
      step('entrar', inGh, 'Entrar no GitHub', 'O NoMac mostra um código para você colar no site do GitHub. Ele não vê a sua senha.', { act: 'entrar' }),
      step('arquivo', made && pushed, ['Arquivo {0}', FILE], !made ? 'Diz ao GitHub como montar o app. O NoMac cria para você.' : pushed ? 'Já está no GitHub.' : !inGh ? 'Já está no projeto. O NoMac confere no GitHub depois que você entrar.' : 'Já está no projeto. Agora envie ao GitHub, no ramo principal.', { act: made ? 'git' : 'arquivo' })];
    return { repo, steps, ready: steps.every((s) => s.done), dirty: !!dirty };
  }
  async cancel() { const { now } = this; if (!now) return; now.stop = true; if (now.id) await this.gh(['run', 'cancel', String(now.id), '--repo', now.repo]); }
  // Pede o build, acompanha até o fim e devolve o app baixado em `to`.
  async make({ repo, branch, to, tell = () => {} }) {
    if (this.now) throw new Error('Já há um app sendo montado.');
    const now = this.now = { repo, id: null, stop: false }, R = ['--repo', repo], halt = () => { if (now.stop) throw new Error('Montagem cancelada.'); };
    try {
      tell({ name: 'Pedindo o Mac' });
      const tag = randomBytes(4).toString('hex'), said = await this.must(['workflow', 'run', path.basename(FILE), ...R, ...(branch ? ['--ref', branch] : []), '--raw-field', `tag=${tag}`]);
      now.id = /\/runs\/(\d+)/.exec(said)?.[1] ?? null;
      for (let i = 0; !now.id; i++) {
        if (i > 20) throw new Error('O GitHub não começou a montagem. Olhe a página Actions do repositório.');
        await sleep(this.pause / 2); halt();
        now.id = json(await this.must(['run', 'list', ...R, '--workflow', path.basename(FILE), '--limit', '10', '--json', 'databaseId,displayTitle'])).find((r) => r.displayTitle.includes(tag))?.databaseId ?? null;
      }
      if (now.stop) await this.cancel();
      for (let bad = 0; ;) {
        halt(); const r = await this.gh(['run', 'view', String(now.id), ...R, '--json', 'status,conclusion,jobs']);
        if (r.code) { if (++bad > 15) throw new Error('O NoMac perdeu o contato com o GitHub. A montagem continua lá.'); await sleep(this.pause); continue; } bad = 0;      // a internet pode cair por um instante
        const { status, conclusion, jobs = [] } = json(r.out), steps = jobs[0]?.steps ?? [], at = steps.findIndex((s) => s.status === 'in_progress');
        if (status === 'completed') {
          if (conclusion === 'success') break; if (conclusion === 'cancelled') throw new Error('Montagem cancelada.');
          const { out } = await this.gh(['run', 'view', String(now.id), ...R, '--log-failed']);
          out.split('\n').map((l) => l.split('\t').pop().replace(/^\S+Z /, '')).filter(Boolean).slice(-60).forEach(this.line);
          throw new Error(`A montagem falhou no passo ${steps.find((s) => s.conclusion === 'failure')?.name ?? 'Build'}. O motivo está na aba Registro.`);
        }
        tell({ name: at < 0 ? 'Esperando um Mac' : steps[at].name, part: steps.length ? Math.round((Math.max(at, 0) / steps.length) * 100) : 0 }); await sleep(this.pause);
      }
      tell({ name: 'Baixando o app', part: 100 });
      await rm(to, { recursive: true, force: true }); await mkdir(to, { recursive: true });
      await this.must(['run', 'download', String(now.id), ...R, '--name', APP, '--dir', to]);
      const file = (await readdir(to)).find((n) => n.endsWith('.ipa')); if (!file) throw new Error('A montagem terminou, mas não entregou o app.');
      return path.join(to, file);
    } finally { this.now = null; }
  }
}
