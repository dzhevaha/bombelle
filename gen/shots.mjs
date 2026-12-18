// Deterministic screenshots: node gen/shots.mjs <outDir> <WxH> <spec,spec...>   spec: h0.5 = hero runway fraction, s3.2 = scent 3 + .2 step, o = order, e = page end
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
const [, , out, size = '1440x810', list = 'h0'] = process.argv, [W, H] = size.split('x').map(Number), PORT = 9361; mkdirSync(out, { recursive: true });
const proc = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${mkdtempSync(path.join(tmpdir(), 'bb-'))}`, `--window-size=${W},${H}`, '--hide-scrollbars', '--enable-gpu', '--ignore-gpu-blocklist', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let t; for (let i = 0; i < 40 && !t; i++) { await sleep(300); try { t = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((x) => x.type === 'page'); } catch {} }
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let id = 0; const pend = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { pend.get(m.id)?.(m); pend.delete(m.id); } if (m.method === 'Runtime.exceptionThrown') console.log('EXC', m.params.exceptionDetails.exception?.description?.slice(0, 600)); if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) console.log(m.params.type, m.params.args.map((a) => a.value).join(' ').slice(0, 1800)); };
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (x) => (await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true })).result?.result?.value;
await send('Runtime.enable'); await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: W < 600 ? 2 : 1, mobile: W < 600 });
await send('Page.navigate', { url: `http://localhost:5200/?capture${process.env.QS || ''}` });
let ok; for (let i = 0; i < 100 && !ok; i++) { await sleep(300); ok = await ev('!!window.__cap'); } if (!ok) console.log('NOT READY');
for (const s of list.split(',')) {
  const f = parseFloat(s.slice(1)) || 0, y = { h: `${f}*__cap.m.s`, s: `__cap.at(${f})`, o: '__cap.m.o', e: 'document.body.scrollHeight' }[s[0]];
  if (process.env.JS) await ev(process.env.JS);
  const t0 = Date.now(); await ev(`(async()=>{const y=${y},y0=scrollY;const N=+"${process.env.N||40}",T=+"${process.env.T||50}";for(let k=1;k<=N;k++)__cap.step(y0+(y-y0)*k/N,1/60);__cap.step(y,1/60,T);})()`); const ms = (Date.now() - t0) / 90;
  await sleep(1100); await ev(`__cap.step(${y},1/60,2)`);
  if (process.env.GRAB) writeFileSync(process.env.GRAB, Buffer.from((await ev(`document.querySelector('#gl').toDataURL('image/png')`)).split(',')[1], 'base64')); // transparent 3D layer only
  const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 88 }); writeFileSync(path.join(out, `${s}.jpg`), Buffer.from(r.result.data, 'base64')); console.log(s, ms.toFixed(1) + 'ms/frame');
}
ws.close(); proc.kill();
