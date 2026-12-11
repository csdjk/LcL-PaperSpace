// 加密版验收：正常运行 / 换域名拦截 / 载荷被改检测
import { chromium } from 'playwright';
const EXE = 'C:/Users/Administrator/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe';

const b = await chromium.launch({
  executablePath: EXE,
  args: ['--use-angle=d3d11', '--host-resolver-rules=MAP evil.test 127.0.0.1'],
});

// ---------- 1. 正常（127.0.0.1:8894）
{
  const p = await b.newPage({ viewport: { width: 420, height: 860 }, deviceScaleFactor: 2, locale: 'zh-CN' });
  const errs = [];
  const reqs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message));
  p.on('console', m => { if (m.type() === 'error') errs.push('[c] ' + m.text().slice(0, 140)); });
  p.on('response', r => reqs.push(r.status() + ' ' + r.url().split('/').pop().split('?')[0]));

  const t0 = Date.now();
  await p.goto('http://127.0.0.1:8894/index.html?debug', { waitUntil: 'domcontentloaded' });
  let ready = 0;
  for (let i = 0; i < 60; i++) {
    if (await p.evaluate(() => !!document.querySelector('#stage canvas'))) { ready = Date.now() - t0; break; }
    await p.waitForTimeout(100);
  }
  await p.waitForTimeout(2500);

  const r = await p.evaluate(async () => {
    const ts = [];
    await new Promise(res => { let n = 0; const l = x => { ts.push(x); ++n < 90 ? requestAnimationFrame(l) : res(); }; requestAnimationFrame(l); });
    const d = []; for (let i = 1; i < ts.length; i++) d.push(ts[i] - ts[i - 1]); d.sort((a, b) => a - b);
    return {
      fps: +(1000 / (d.reduce((a, b) => a + b, 0) / d.length)).toFixed(1),
      canvas: !!document.querySelector('#stage canvas'),
      hudAlt: (document.getElementById('hud-alt-val')?.textContent || '') + (document.getElementById('hud-alt-unit')?.textContent || ''),
      hudFolds: document.getElementById('hud-folds')?.textContent,
      overlay: document.body.textContent.includes('E100'),
      backdoor: typeof window.__paper,
      dbgPanel: !!document.getElementById('dbg'),
    };
  });
  console.log('OK_PATH', JSON.stringify({ ready, ...r }));
  console.log('OK_REQS', JSON.stringify(reqs.filter(x => /payload|loader|bundle/.test(x))));
  console.log('OK_ERRS', JSON.stringify(errs.slice(0, 3)));
  await p.screenshot({ path: 'protect/shot_enc.png', timeout: 60000 });
  await p.close();
}

// ---------- 2. 换域名（evil.test 指向同一台服务器）
{
  const p = await b.newPage({ viewport: { width: 420, height: 860 }, locale: 'zh-CN' });
  const reqs = [];
  p.on('request', r => reqs.push(r.url().split('/').pop().split('?')[0]));
  await p.goto('http://evil.test:8894/index.html?debug', { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(2500);
  const r = await p.evaluate(() => ({
    text: document.body.textContent.trim().slice(0, 40),
    canvas: !!document.querySelector('#stage canvas'),
  }));
  console.log('FOREIGN_PATH', JSON.stringify(r));
  console.log('FOREIGN_REQS', JSON.stringify(reqs.filter(x => /payload|loader/.test(x))));
  await p.screenshot({ path: 'protect/shot_foreign.png', timeout: 60000 });
  await p.close();
}

// ---------- 3. 载荷被改（dist_tamper:8895）
{
  const p = await b.newPage({ viewport: { width: 420, height: 860 }, locale: 'zh-CN' });
  await p.goto('http://127.0.0.1:8895/index.html?debug', { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(3000);
  const r = await p.evaluate(() => ({
    text: document.body.textContent.trim().slice(0, 40),
    canvas: !!document.querySelector('#stage canvas'),
  }));
  console.log('TAMPER_PATH', JSON.stringify(r));
  await p.close();
}

await b.close();
