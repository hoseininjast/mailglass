#!/usr/bin/env node
// Regenerates the README images in docs/screenshots/ (and docs/banner.png).
//
//   node scripts/screenshots.mjs [path-to-chrome]
//
// Launches a throwaway headless Chrome profile, loads ./extension through
// the DevTools protocol, seeds SAMPLE data (example.com addresses only, no
// network access to any real mailbox) and captures each view. Nothing in
// your normal Chrome profile is touched. Requires Node 20+ and Chrome 126+.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'docs', 'screenshots');
const CHROME = process.argv[2] || {
  darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  linux: 'google-chrome',
  win32: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
}[process.platform];

mkdirSync(OUT, { recursive: true });
const profile = mkdtempSync(join(tmpdir(), 'mailglass-shots-'));
const proc = spawn(CHROME, [
  '--headless=new', `--user-data-dir=${profile}`, '--remote-debugging-pipe', '--enable-unsafe-extension-debugging',
  '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', 'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });

// ---- minimal CDP client over the pipe ----
const [toChrome, fromChrome] = [proc.stdio[3], proc.stdio[4]];
let buf = '';
let nextId = 1;
const pending = new Map();
fromChrome.on('data', (d) => {
  buf += d.toString();
  let i;
  while ((i = buf.indexOf('\0')) !== -1) {
    const msg = JSON.parse(buf.slice(0, i));
    buf = buf.slice(i + 1);
    const p = msg.id && pending.get(msg.id);
    if (p) {
      pending.delete(msg.id);
      msg.error ? p.reject(new Error(JSON.stringify(msg.error))) : p.resolve(msg.result);
    }
  }
});
const send = (method, params = {}, sessionId) => new Promise((res, rej) => {
  const id = nextId++;
  pending.set(id, { resolve: res, reject: rej });
  toChrome.write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0');
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function open(url, width, height, scheme = 'light') {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  await send('Page.enable', {}, sessionId);
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: false }, sessionId);
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] }, sessionId);
  await send('Page.navigate', { url }, sessionId);
  await sleep(1800);
  const page = {
    eval: async (expression) => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    },
    scheme: (value) => send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value }] }, sessionId),
    shot: async (name, clip) => {
      await sleep(500);
      const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: !!clip, ...(clip ? { clip: { ...clip, scale: 1 } } : {}) }, sessionId);
      writeFileSync(join(OUT, name), Buffer.from(data, 'base64'));
      console.log('  wrote', name);
    },
    close: () => send('Target.closeTarget', { targetId }),
  };
  return page;
}

// ---- sample data (fictional; example.com addresses only) ----
function sample(now) {
  const mk = (n, from, title, summary, minsAgo, acct) => ({
    id: `tag:gmail.google.com,2004:17850000000000${String(n).padStart(5, '0')}`,
    title, summary, authorName: from, authorEmail: `${from.toLowerCase().split(' ')[0]}@example.com`,
    link: `https://mail.google.com/mail?account_id=${acct}&message_id=18c00000000${String(n).padStart(5, '0')}&view=conv&extsrc=atom`,
    modified: new Date(now - minsAgo * 60000).toISOString(), issued: '',
  });
  const ok = (email, index, unread, entries) => ({ email, index, status: 'ok', unread, entries, lastChecked: now, lastOk: now, error: '' });
  return {
    accounts: [
      ok('work@example.com', 0, 27, [
        mk(1, 'Dana Fischer', 'Q3 roadmap review moved to Thursday', 'Hi all, the review is now on Thursday at 10:00. Please update your slides before then.', 12, 'work@example.com'),
        mk(2, 'Build bot', 'Pipeline #4821 failed on main', 'Step "unit tests" failed after 3m 12s. See logs for details.', 95, 'work@example.com'),
        mk(3, 'مریم احمدی', 'گزارش ماهانه آماده است', 'سلام، گزارش ماه آذر را پیوست کردم. لطفاً تا پایان هفته بررسی کنید.', 60 * 26, 'work@example.com'),
      ]),
      ok('me@example.org', 1, 2, [
        mk(4, 'Bookshop', 'Your order has shipped 📦', 'Tracking number and delivery window inside.', 40, 'me@example.org'),
        mk(5, 'Sam', 'Dinner on Friday?', 'Thinking about the new place on 5th street — are you in?', 60 * 24 * 9, 'me@example.org'),
      ]),
      ok('side.project@example.com', 2, 5, []),
      ok('newsletters@example.org', 3, 112, []),
    ],
    meta: { lastPoll: now - 60000, lastError: '' },
    seen: {},
  };
}

const prefs = {
  'work@example.com': { enabled: true, label: 'Work', color: '#3b7ded', actions: false },
  'me@example.org': { enabled: true, label: '', color: '#e04a3f', actions: false },
  'side.project@example.com': { enabled: true, label: '', color: '#a259f0', actions: false },
  'newsletters@example.org': { enabled: true, label: '', color: '#c26401', actions: false },
};

/** Find the first element matching `selector`, searching through every shadow root. */
const DEEP = `function deep(sel, root = document) {
  const hit = root.querySelector(sel);
  if (hit) return hit;
  for (const el of root.querySelectorAll('*')) {
    if (el.shadowRoot) { const f = deep(sel, el.shadowRoot); if (f) return f; }
  }
  return null;
}`;
/** Outline an element inside chrome://extensions and return its box. */
const highlight = (sel) => `(() => { ${DEEP}
  const el = deep(${JSON.stringify(sel)});
  el.style.outline = '4px solid #e11d48';
  el.style.outlineOffset = '4px';
  el.style.borderRadius = '12px';
  el.scrollIntoView({ block: 'center' });
  const r = el.getBoundingClientRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height };
})()`;
const unhighlight = (sel) => `(() => { ${DEEP} deep(${JSON.stringify(sel)}).style.outline = ''; })()`;

try {
  const { id } = await send('Extensions.loadUnpacked', { path: join(ROOT, 'extension') });
  console.log('extension', id);
  await sleep(2500);
  const base = `chrome-extension://${id}/src`;

  // Seed data and stop the timer so a real (signed-out) check cannot overwrite it.
  const seedPage = await open(`${base}/popup/popup.html`, 460, 600);
  const seed = async (extra = {}) => {
    const data = sample(Date.now());
    await seedPage.eval(`(async () => {
      await chrome.alarms.clearAll();
      const { settings } = await chrome.storage.local.get('settings');
      await chrome.storage.local.set({ ...${JSON.stringify(data)}, settings: { ...settings, accounts: ${JSON.stringify(prefs)}, ...${JSON.stringify(extra)} } });
    })()`);
    await sleep(400);
  };
  await sleep(3500); // let the first (signed-out) check finish
  await seed(); // seedPage stays open: every later seed() runs through it

  console.log('popup');
  const popup = await open(`${base}/popup/popup.html`, 460, 600);
  // The popup refreshes on open; re-seed after that real (signed-out) check.
  await sleep(3500);
  await seed();
  await popup.shot('popup-light.png');
  await popup.scheme('dark');
  await popup.shot('popup-dark.png');
  await popup.scheme('light');
  for (const theme of ['paper', 'amoled', 'forest', 'contrast']) {
    await seed({ theme });
    await popup.shot(`theme-${theme}.png`);
  }
  // No real Gmail session here, so do not show a failed auto mark-as-read.
  await seed({ theme: 'system', markReadOnOpen: false });
  await popup.eval(`document.querySelector('.list .msg').focus()`);
  await popup.shot('popup-actions.png');
  await popup.eval(`[...document.querySelectorAll('.list .msg')].find((b) => b.getAttribute('aria-label').includes('Bookshop')).click()`);
  await sleep(600);
  await popup.shot('popup-reader.png');
  await popup.eval(`document.getElementById('reader-back').click()`);
  await sleep(300);

  // Compose (the Work account pretends to be connected so the Send button shows).
  await seed({ theme: 'system', oauthClientId: '123456789012-abcdefghijklmnopqrstuvwxyz012345.apps.googleusercontent.com', accounts: { ...prefs, 'work@example.com': { ...prefs['work@example.com'], actions: true } } });
  await popup.eval(`chrome.storage.session.remove('draft')`);
  await popup.eval(`document.getElementById('compose').click()`);
  await sleep(500);
  await popup.eval(`(() => {
    const set = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
    set('compose-to', 'dana@example.com, not-an-address');
    set('compose-subject', 'Slides for Thursday');
    set('compose-text', 'Hi Dana,\\n\\nHere are my slides for the roadmap review. Let me know if anything is missing.\\n\\nThanks!');
    document.getElementById('compose-form').requestSubmit();
  })()`);
  await sleep(300);
  console.log('  validation message:', await popup.eval(`document.getElementById('compose-status').textContent`));
  await popup.eval(`(() => { const el = document.getElementById('compose-to'); el.value = 'dana@example.com'; el.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('compose-status').textContent = ''; })()`);
  await sleep(500);
  await popup.shot('compose.png');
  // Draft survives closing and reopening.
  await popup.eval(`document.querySelector('#compose-form .reader-top .icon-btn').click()`);
  await sleep(600);
  await popup.eval(`document.getElementById('compose').click()`);
  await sleep(600);
  console.log('  draft after reopen:', await popup.eval(`document.getElementById('compose-subject').value`));
  await seed();
  await popup.close();

  console.log('side panel');
  const panel = await open(`${base}/popup/panel.html`, 400, 820);
  await sleep(3500);
  await seed();
  await panel.shot('side-panel.png');
  await panel.close();

  console.log('settings');
  const opts = await open(`${base}/options/options.html`, 900, 1200);
  await seed();
  await sleep(600);
  await opts.shot('settings.png');
  const rect = await opts.eval(`(() => { const r = document.querySelector('section[aria-labelledby="h-actions"]').getBoundingClientRect(); window.scrollTo(0, 0); return { x: r.x, y: r.y + window.scrollY, width: r.width, height: r.height }; })()`);
  await opts.shot('setup-client-id.png', { x: rect.x - 12, y: rect.y - 12, width: rect.width + 24, height: rect.height + 24 });
  await opts.close();

  console.log('install steps');
  const ext = await open('chrome://extensions', 1100, 700);
  await ext.eval(`(() => { ${DEEP} deep('#devMode').click(); })()`);
  await sleep(800);
  await ext.eval(highlight('#devMode'));
  await ext.shot('install-1-developer-mode.png', { x: 0, y: 0, width: 1100, height: 260 });
  await ext.eval(unhighlight('#devMode'));
  await ext.eval(highlight('#loadUnpacked'));
  await ext.shot('install-2-load-unpacked.png', { x: 0, y: 0, width: 1100, height: 260 });
  await ext.eval(unhighlight('#loadUnpacked'));
  const card = await ext.eval(highlight('extensions-item'));
  await ext.shot('install-3-loaded.png', { x: 0, y: Math.max(0, card.y - 60), width: 1100, height: card.height + 120 });
  await ext.close();

  console.log('banner');
  const banner = await open(pathToFileURL(join(ROOT, 'docs', 'banner.html')).href, 1280, 640);
  await banner.shot('../banner.png');
  await banner.close();
} catch (err) {
  console.error('screenshot run failed:', err);
  process.exitCode = 1;
} finally {
  proc.kill();
  await sleep(500);
  rmSync(profile, { recursive: true, force: true });
}
