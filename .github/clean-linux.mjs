// Runs inside NoMac on a clean Linux (see release.yml): the window opens, says what is missing and offers to install it.
import { writeFileSync } from 'node:fs';
export default async ({ app, win }) => {
  const js = (s) => win.webContents.executeJavaScript(s), wait = (ms) => new Promise((r) => setTimeout(r, ms));
  let out = { ok: false };
  try {
    for (let i = 0; i < 120 && !await js(`!document.getElementById('ambiente').hidden && document.querySelectorAll('#doctor li').length > 0`); i++) await wait(500);
    out = await js(`({ missing: document.getElementById('doctor').innerText, button: !document.getElementById('preparar').disabled, title: document.querySelector('h1').innerText })`);
    await js(`document.getElementById('relatar').click()`); await wait(4000);
    out.report = await js(`document.getElementById('relato-dados').value`);
    out.ok = !/WSL|Windows/.test(out.missing + out.title) && /Linux/.test(out.title) && out.button && /- NoMac: \d/.test(out.report);
  } catch (e) { out.error = String(e); }
  writeFileSync(process.env.NOMAC_RESULT, JSON.stringify(out, null, 2)); app.quit();
};
