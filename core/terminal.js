import { spawn } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readFileSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { LINUX } from './exec.js';
import { DEVICES } from './isim.js';

// O "npx expo start" procura as ferramentas da Apple quando a pessoa aperta "i". A pasta terminal/ responde por elas
// no Windows e fala com o NoMac por aqui. O arquivo da ponte diz onde ele está; só a própria pessoa consegue ler.
export const udid = (i) => `4E4F4D41-4300-4000-8000-${String(i + 1).padStart(12, '0')}`;
export const phones = (state, current) => DEVICES.map(([id, name], i) => ({ id, name, udid: udid(i), on: state.device !== 'off' && id === current }))
  .sort((a, b) => (b.id === current) - (a.id === current));

export function writeBridge(file, data) { mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify(data), { mode: 0o600 }); }
export function dropBridge(file, pid = process.pid) { try { if (JSON.parse(readFileSync(file, 'utf8')).pid === pid) rmSync(file); } catch { /* já não existe */ } }

// Porta do servidor dentro do endereço que o Expo manda abrir; null quando é um link comum do app.
export function metroPort(url) {
  let u; try { u = new URL(url); } catch { return null; }
  const inner = u.searchParams.get('url');
  if (/expo-development-client/.test(u.host + u.pathname) && inner) return metroPort(inner);
  if (!/^(exps?|https?):$/.test(u.protocol)) return null;
  if (u.port) return +u.port;
  return /^exps?:$/.test(u.protocol) ? 8081 : null;      // com --tunnel o endereço não traz a porta
}

// Liga ou desliga os comandos no terminal: uma pasta a mais no fim do Path da pessoa (sem administrador).
const PS = `$k = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey($env:NOMAC_CHAVE)
$v = [string]$k.GetValue('Path', '', 'DoNotExpandEnvironmentNames')
$all = @($v -split ';'); $mine = @($all | Where-Object { $_ -eq $env:NOMAC_TERMINAL -or $_ -like '*\\nomac\\resources\\app\\terminal' })
$want = @(); if ($env:NOMAC_LIGAR -eq '1') { $want = @($env:NOMAC_TERMINAL) }
if (($mine -join ';') -eq ($want -join ';')) { exit 0 }
$n = (@($all | Where-Object { $mine -notcontains $_ }) -join ';').TrimEnd(';')
if ($want) { $n = (@($n, $env:NOMAC_TERMINAL) | Where-Object { $_ }) -join ';' }
$k.SetValue('Path', $n, 'ExpandString')
[Environment]::SetEnvironmentVariable('NOMAC_AVISO', $null, 'User')`;
// No Linux, atalhos em ~/.local/bin, que já está no PATH. O que a pessoa já tiver com o mesmo nome fica como está.
export const COMMANDS = ['nomac', 'xcrun', 'xcodebuild', 'osascript', 'lsappinfo', 'open'];
export function links(dir, on, bin = path.join(os.homedir(), '.local', 'bin')) {
  if (on) mkdirSync(bin, { recursive: true });
  for (const name of COMMANDS) {
    const at = path.join(bin, name); let mine = null;
    try { mine = lstatSync(at).isSymbolicLink() && /[\\/]terminal[\\/]linux$/.test(readlinkSync(at)); } catch { /* ainda não existe */ }
    if (mine === false) continue;
    if (mine) rmSync(at);
    if (on) symlinkSync(path.join(dir, 'linux'), at);
  }
}
export function setPath(dir, on, { run = spawn, key = 'Environment', linux = LINUX } = {}) {
  if (linux) return new Promise((ok) => { links(dir, on); ok(); });
  return new Promise((resolve, reject) => {
    run('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(PS, 'utf16le').toString('base64')], { windowsHide: true, stdio: 'ignore', env: { ...process.env, NOMAC_CHAVE: key, NOMAC_TERMINAL: dir, NOMAC_LIGAR: on ? '1' : '0' } })
      .on('error', reject).on('close', (code) => (code === 0 ? resolve() : reject(new Error('Não foi possível mudar os comandos do terminal.'))));
  });
}

// Abre um terminal à vista com a linha pedida. O título precisa das aspas: sem elas, o start roda o comando "nomac" em vez do PowerShell.
export const terminalArgs = (line) => ['/d', '/s', '/c', `"start "NoMac" powershell.exe -NoProfile -ExecutionPolicy Bypass -NoExit -EncodedCommand ${Buffer.from(line, 'utf16le').toString('base64')}"`];
// Cada Linux tem o seu programa de terminal, e cada um pede o comando de um jeito.
const TERMINALS = [['ptyxis', '--'], ['gnome-terminal', '--'], ['konsole', '-e'], ['xfce4-terminal', '-x'], ['kitty'], ['alacritty', '-e'], ['foot'], ['x-terminal-emulator', '-e'], ['xterm', '-e']];
export function linuxTerminal(line, dirs = (process.env.PATH ?? '').split(':')) {
  for (const [name, ...flag] of TERMINALS) { const file = dirs.map((d) => path.join(d, name)).find((f) => existsSync(f)); if (file) return [file, [...flag, 'bash', '-lc', `${line}\nexec bash`]]; }
  throw new Error('Não encontrei um programa de terminal neste Linux.');
}
export function showTerminal(line, cwd) {
  if (LINUX) { const [file, args] = linuxTerminal(line); spawn(file, args, { cwd, detached: true, stdio: 'ignore' }).on('error', () => {}).unref(); return; }
  spawn('cmd.exe', terminalArgs(line), { cwd, detached: true, stdio: 'ignore', windowsVerbatimArguments: true }).unref();
}
