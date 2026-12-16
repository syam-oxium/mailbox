// Render a local HTML file to PDF with headless Chrome over CDP, with paged footers.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const [srcArg, outArg, titleArg] = process.argv.slice(2);
const src = resolve(srcArg);
const out = resolve(outArg);
const docTitle = titleArg ?? '';
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9333;
const profile = mkdtempSync(join(tmpdir(), 'pdfchrome-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const chrome = spawn(
  CHROME,
  [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-gpu',
    '--hide-scrollbars',
    '--disable-extensions',
    'about:blank',
  ],
  { stdio: ['ignore', 'ignore', 'ignore'] },
);

async function endpoint() {
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      if (r.ok) return (await r.json()).webSocketDebuggerUrl;
    } catch {
      /* not up yet */
    }
    await sleep(125);
  }
  throw new Error('Chrome devtools endpoint never came up');
}

const wsUrl = await endpoint();
const ws = new WebSocket(wsUrl);
await new Promise((ok, no) => {
  ws.onopen = ok;
  ws.onerror = () => no(new Error('ws failed'));
});

let nextId = 0;
const pending = new Map();
const events = [];
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id !== undefined && pending.has(msg.id)) {
    const { ok, no } = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? no(new Error(JSON.stringify(msg.error))) : ok(msg.result);
  } else if (msg.method) {
    events.push(msg.method);
  }
};
const send = (method, params = {}, sessionId) =>
  new Promise((ok, no) => {
    const id = ++nextId;
    pending.set(id, { ok, no });
    ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  });

const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });

await send('Page.enable', {}, sessionId);
await send('Page.navigate', { url: `file://${src}` }, sessionId);
for (let i = 0; i < 160 && !events.includes('Page.loadEventFired'); i++) await sleep(75);
await sleep(700); // let fonts and layout settle

const footer = `
<div style="width:100%;font-family:Helvetica,Arial,sans-serif;font-size:7pt;color:#7a736d;
            padding:0 17mm;display:flex;justify-content:space-between;">
  <span>${docTitle}</span><span class="pageNumber"></span>
</div>`;

const { data } = await send(
  'Page.printToPDF',
  {
    printBackground: true,
    paperWidth: 8.27,
    paperHeight: 11.69,
    marginTop: 0.748,
    marginBottom: 0.787,
    marginLeft: 0.669,
    marginRight: 0.669,
    displayHeaderFooter: true,
    headerTemplate: '<div></div>',
    footerTemplate: footer,
    preferCSSPageSize: false,
  },
  sessionId,
);

writeFileSync(out, Buffer.from(data, 'base64'));
console.log(`wrote ${out}`);
ws.close();
chrome.kill();
process.exit(0);
