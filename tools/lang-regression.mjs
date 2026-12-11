// 中文支持验证：语言按钮 -> HUD -> 判定文案 -> 名所 -> 结果卡
import { chromium } from './pw/node_modules/playwright/index.mjs';

const browser = await chromium.launch({
  executablePath: 'C:/Users/Administrator/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe',
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 420, height: 860 }, deviceScaleFactor: 2, locale: 'zh-CN' });
const errs = [];
page.on('pageerror', e => errs.push('[pageerror] ' + e.message));
page.on('console', m => { if (m.type() === 'error') errs.push('[console] ' + m.text().slice(0, 160)); });

await page.goto('http://127.0.0.1:8891/?debug', { waitUntil: 'domcontentloaded', timeout: 30000 });
await page.waitForTimeout(4000);

// 1) 自动识别语言（locale zh-CN）
const auto = await page.evaluate(() => ({
  htmlLang: document.documentElement.lang,
  title: document.title,
  hudAlt: document.getElementById('lbl-alt')?.textContent,
  hudKeep: document.getElementById('lbl-keep')?.textContent,
  hint: document.getElementById('hint')?.textContent.trim().slice(0, 20),
  limit: document.getElementById('hud-limit')?.textContent,
}));
console.log('AUTO', JSON.stringify(auto));

// 2) 设置面板里的语言按钮
await page.click('#settings-btn');
await page.waitForTimeout(400);
const langs = await page.$$eval('[data-lang]', els => els.map(e => ({ lang: e.dataset.lang, text: e.textContent, active: e.classList.contains('active') })));
console.log('LANGS', JSON.stringify(langs));
await page.screenshot({ path: 'zh_settings.png' });
await page.click('#settings-close');
await page.waitForTimeout(300);

// 3) 折 3 次看判定文案（0=完美，0.0075=不错，0.03=歪）
const banners = [];
for (const err of [0, 0, 0.0075, 0.03]) {
  const r = await page.evaluate(e => {
    const p = window.__paper;
    p.fold(e); p.step(0.45);
    return { title: document.getElementById('event-title')?.textContent, sub: document.getElementById('event-sub')?.textContent, folds: p.game.folds };
  }, err);
  banners.push(r);
}
console.log('BANNERS', JSON.stringify(banners));
await page.screenshot({ path: 'zh_banner.png' });

// 4) 跳到 26 次（富士山）
const j26 = await page.evaluate(() => {
  const p = window.__paper; p.jumpTo(26); p.step(1.6);
  return {
    folds: p.game.folds,
    alt: document.getElementById('hud-alt-val')?.textContent + document.getElementById('hud-alt-unit')?.textContent,
    land: document.getElementById('hud-landmark')?.textContent,
    keep: document.getElementById('hud-keep')?.textContent,
    unit: document.getElementById('hud-fold-unit')?.textContent,
  };
});
console.log('J26', JSON.stringify(j26));
await page.waitForTimeout(900);
await page.screenshot({ path: 'zh_fold26.png' });

// 5) 一路折歪到结束 -> 结果页（含中文结果卡）
const over = await page.evaluate(() => {
  const p = window.__paper;
  p.jumpTo(0);
  for (let i = 0; i < 30 && !p.game.over; i++) { p.fold(0.18); p.step(0.9); }
  p.step(3.2);
  return {
    over: p.game.over, folds: p.game.folds, keepPct: p.game.keepPct,
    endTitle: document.getElementById('event-title')?.textContent,
    endSub: document.getElementById('event-sub')?.textContent,
    resultOpen: !document.getElementById('result-layer').classList.contains('hidden'),
    meta: document.getElementById('result-meta')?.textContent,
    land: document.getElementById('result-land')?.textContent,
    name: document.getElementById('result-name')?.textContent,
    retry: document.getElementById('retry-btn')?.textContent,
    share: document.getElementById('share-btn')?.textContent,
    imgLen: document.getElementById('result-img')?.src?.length || 0,
  };
});
console.log('OVER', JSON.stringify(over));
await page.waitForTimeout(1200);
await page.screenshot({ path: 'zh_result.png', fullPage: false });

// 6) 结果卡单独导出（1080x1080）
if (over.imgLen > 100) {
  const dataUrl = await page.evaluate(() => document.getElementById('result-img').src);
  const fs = await import('node:fs');
  fs.writeFileSync('zh_result_card.png', Buffer.from(dataUrl.split(',')[1], 'base64'));
  console.log('CARD saved');
}

console.log('ERRORS', JSON.stringify(errs.slice(0, 10)));
await browser.close();
