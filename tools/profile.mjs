// CPU 剖析：用 CDP Profiler 抓 jumpTo 的热点函数，并统计 rAF 帧时间
import { chromium } from './pw/node_modules/playwright/index.mjs';
import fs from 'node:fs';

const FX = process.argv[2] || 'low';
const browser = await chromium.launch({
  executablePath: 'C:/Users/Administrator/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe',
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 420, height: 860 }, locale: 'zh-CN' });
page.on('pageerror', e => console.log('PAGEERR', e.message));
await page.goto(`http://127.0.0.1:8891/?debug&fx=${FX}`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(3500);

const tier = await page.evaluate(() => window.__paper?.view?.fx?.tier);
console.log('TIER', tier);

// --- 帧时间 ---
const fps = await page.evaluate(async () => {
  const ts = [];
  await new Promise(res => {
    let n = 0;
    const loop = t => { ts.push(t); if (++n < 90) requestAnimationFrame(loop); else res(); };
    requestAnimationFrame(loop);
  });
  const d = [];
  for (let i = 1; i < ts.length; i++) d.push(ts[i] - ts[i - 1]);
  d.sort((a, b) => a - b);
  const avg = d.reduce((a, b) => a + b, 0) / d.length;
  return { avgMs: +avg.toFixed(2), fps: +(1000 / avg).toFixed(1), p50: +d[(d.length * 0.5) | 0].toFixed(2), p95: +d[(d.length * 0.95) | 0].toFixed(2) };
});
console.log('FRAME', JSON.stringify(fps));

// --- CPU 剖析 jumpTo(30) ---
const cdp = await page.context().newCDPSession(page);
await cdp.send('Profiler.enable');
await cdp.send('Profiler.setSamplingInterval', { interval: 100 });
await cdp.send('Profiler.start');
const t0 = Date.now();
const res = await page.evaluate(() => {
  const p = window.__paper;
  const t = performance.now();
  const n = p.jumpTo(30);
  return { folds: n, ms: +(performance.now() - t).toFixed(1) };
});
const wall = Date.now() - t0;
const { profile } = await cdp.send('Profiler.stop');
console.log('JUMP30', JSON.stringify(res), 'wall', wall + 'ms');

// 聚合 selfTime
const byId = new Map(profile.nodes.map(n => [n.id, n]));
const self = new Map();
const total = profile.samples.length;
for (const s of profile.samples) {
  const n = byId.get(s);
  if (!n) continue;
  const f = n.callFrame;
  const key = `${f.functionName || '(anon)'} @ ${(f.url || '').split('/').pop()}:${f.lineNumber + 1}`;
  self.set(key, (self.get(key) || 0) + 1);
}
const top = [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 18)
  .map(([k, v]) => ({ fn: k, pct: +(v / total * 100).toFixed(1) }));
console.log('TOP_SELF');
for (const t of top) console.log(`  ${String(t.pct).padStart(5)}%  ${t.fn}`);

fs.writeFileSync(`cpu_${FX}.json`, JSON.stringify(profile));
await browser.close();
