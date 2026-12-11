// 四语言回归：切语言 -> 抓关键文本 -> 检查 undefined / 缺 key
import { chromium } from './pw/node_modules/playwright/index.mjs';
const b = await chromium.launch({ executablePath:'C:/Users/Administrator/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe', args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport:{width:420,height:860}, deviceScaleFactor:2, locale:'zh-CN' });
const errs = [];
p.on('pageerror', e=>errs.push('PAGEERR '+e.message));
await p.goto('http://127.0.0.1:8891/?debug', { waitUntil:'domcontentloaded' });
await p.waitForTimeout(3500);

const out = {};
for (const lang of ['ja','en','ko','zh']) {
  await p.click('#settings-btn');
  await p.waitForTimeout(200);
  await p.click(`[data-lang="${lang}"]`);
  await p.waitForTimeout(250);
  await p.click('#settings-close');
  await p.waitForTimeout(200);
  const r = await p.evaluate(() => {
    const g = document.getElementById.bind(document);
    const txt = s => (s ? s.textContent : '');
    return {
      htmlLang: document.documentElement.lang,
      title: document.title,
      alt: txt(g('lbl-alt'))+'|'+txt(g('hud-alt-val'))+txt(g('hud-alt-unit')),
      folds: txt(g('hud-folds'))+txt(g('hud-fold-unit')),
      keep: txt(g('lbl-keep'))+'|'+txt(g('hud-limit')),
      hint: txt(g('hint')).slice(0,26),
      howTitle: txt(g('lbl-how-title')),
      dbgNext: txt(document.querySelector('#dbg [data-a="next"]')),
      retry: txt(g('retry-btn')),
    };
  });
  // 折一次看判定文案
  const banner = await p.evaluate(() => {
    const x = window.__paper; x.fold(0); x.step(0.5);
    return document.getElementById('event-title')?.textContent + ' / ' + document.getElementById('event-sub')?.textContent;
  });
  out[lang] = { ...r, banner };
}
console.log(JSON.stringify(out, null, 1));

const bad = [];
for (const [k,v] of Object.entries(out)) for (const [f,val] of Object.entries(v)) if (String(val).includes('undefined')) bad.push(k+'.'+f);
console.log('UNDEFINED_KEYS', JSON.stringify(bad));
console.log('ERRORS', JSON.stringify(errs.slice(0,5)));
await b.close();
