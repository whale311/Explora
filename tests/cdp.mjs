// Minimal Chrome DevTools Protocol driver for testing the site.
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';

const CHROME = process.env.CHROME_PATH || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome');
export const OUT = path.join(os.tmpdir(), 'explora-e2e', 'shots');
mkdirSync(OUT, { recursive: true });

export async function launch(port = 9333) {
  const proc = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, '--disable-gpu', '--no-first-run',
    `--user-data-dir=${path.join(os.tmpdir(), 'explora-e2e', 'profile-' + Date.now())}`, 'about:blank'], { stdio: 'ignore' });
  let targets;
  for (let i = 0; i < 50; i++) {
    try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); if (targets.length) break; } catch { }
    await new Promise(r => setTimeout(r, 200));
  }
  const page = targets.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise(r => ws.addEventListener('open', r));
  let id = 0; const pending = new Map(); const errors = [];
  ws.addEventListener('message', ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push('console.error: ' + m.params.args.map(a => a.value ?? a.description).join(' '));
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push('log: ' + m.params.entry.text + ' ' + (m.params.entry.url || ''));
  });
  const send = (method, params = {}) => new Promise(res => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Runtime.enable'); await send('Page.enable'); await send('Log.enable');
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const api = {
    errors, send, sleep,
    async viewport(w, h, mobile = false) {
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
      await send('Emulation.setTouchEmulationEnabled', { enabled: mobile });
    },
    async goto(url) { await send('Page.navigate', { url }); await sleep(900); },
    async eval(expr) {
      const r = await send('Runtime.evaluate', { expression: `(async()=>{ ${expr} })()`, awaitPromise: true, returnByValue: true });
      if (r.result?.exceptionDetails) throw new Error('eval failed: ' + JSON.stringify(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text));
      return r.result?.result?.value;
    },
    async click(sel) { const ok = await api.eval(`const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return false; e.click(); return true;`); if (!ok) throw new Error('no element ' + sel); await sleep(250); },
    async shot(name, full = false) {
      let params = { format: 'png' };
      if (full) {
        const { result } = await send('Page.getLayoutMetrics');
        const h = Math.min(result.cssContentSize.height, 6000), w = result.cssLayoutViewport.clientWidth;
        params = { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: w, height: h, scale: 1 } };
      }
      const r = await send('Page.captureScreenshot', params);
      writeFileSync(`${OUT}/${name}.png`, Buffer.from(r.result.data, 'base64'));
    },
    close() { ws.close(); proc.kill(); },
  };
  return api;
}
