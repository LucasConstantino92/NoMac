import path from 'node:path';

// Lê erros e avisos do compilador e dos testes: "/mnt/c/app/A.swift:10:5: error: mensagem"
export function parseProblem(line, dir) {
  const m = line.match(/^(\/.+?):(\d+):(?:(\d+):)? (error|warning): (.+)$/);
  if (!m) return null;
  const win = m[1].replace(/^\/mnt\/([a-z])\//, (_, d) => `${d.toUpperCase()}:/`);
  const rel = path.relative(dir, win).replaceAll('\\', '/');
  return { file: rel.startsWith('..') || path.isAbsolute(rel) ? null : rel, name: path.posix.basename(m[1]),
    line: +m[2], column: +(m[3] ?? 1), kind: m[4], message: m[5].replace(/ \[#[\w-]+\]$/, '') };
}

// Metro (Expo e React Native): "SyntaxError: /mnt/c/app/App.js: Unexpected token (12:5)"; 'ok' quando o app voltou a compilar.
export function parseLive(line, dir) {
  if (/^iOS Bundled |^ *BUNDLE .*100(\.0)?%|^(Reloaded|Restarted) /.test(line)) return 'ok';
  const m = line.match(/(?:\w*Error:?|error:?) +(\/[^:]+): (.+?)\.? \((\d+):(\d+)\)/);
  return m ? parseProblem(`${m[1]}:${m[3]}:${+m[4] + 1}: error: ${m[2]}`, dir) : / error: /.test(line) ? parseProblem(line, dir) : null;      // Flutter: já vem no formato do compilador
}

export function parseTest(line) {
  let m = line.match(/^Test Case '-\[\S+?\.?(\w+) (\w+)\]' (passed|failed) \(([\d.]+) seconds\)/);
  if (m) return { name: `${m[1]}.${m[2]}`, ok: m[3] === 'passed', seconds: +m[4] };
  m = line.match(/^\S+\s+Test "?(.+?)"?(?:\(\))? (passed|failed) after ([\d.]+) seconds/);
  return m && !/^run with/.test(m[1]) ? { name: m[1], ok: m[2] === 'passed', seconds: +m[3] } : null;
}
