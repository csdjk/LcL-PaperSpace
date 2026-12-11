// Some Android in-app browsers (X/Twitter, Facebook, Instagram, LINE — all Android WebViews) draw the page
// under their own bottom toolbar, so whatever sits at the bottom edge is invisible. Measure what the visual
// viewport hides and, inside those browsers, keep a fixed allowance as well. The result is --vb.
// While typing, the on-screen keyboard can also cover the page without resizing it; that height is --kb,
// so the naming form can rise above the keyboard.
const UA = navigator.userAgent;
const IN_APP = /Android/i.test(UA) && (/; wv\)/.test(UA) || /TwitterAndroid|Twitter|FBAN|FBAV|Instagram|Line\//i.test(UA));
// X（旧Twitter）のアプリ内ブラウザ（Android・iPhone とも）。ステージ切り替えのボタン列は、ここでは出さない（依頼者の決定）
export const IN_X = /TwitterAndroid|Twitter for iPhone|Twitter for iPad|\bTwitter\b/i.test(UA);
export { IN_APP };
export const IN_APP_ALLOWANCE = 64;

function hiddenBelow() {
  const vv = window.visualViewport;
  return vv ? Math.max(0, Math.round(innerHeight - (vv.height + vv.offsetTop))) : 0;
}
const typing = () => ['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName);

export function bottomInset() {
  // The keyboard is not a toolbar: while typing it is reported separately as --kb.
  return Math.max(typing() ? 0 : hiddenBelow(), IN_APP ? IN_APP_ALLOWANCE : 0);
}

export function watchBottomInset(onChange) {
  let last = -1, lastKb = -1;
  const update = () => {
    const px = bottomInset(), kb = typing() ? hiddenBelow() : 0;
    if (kb !== lastKb) { lastKb = kb; document.documentElement.style.setProperty('--kb', kb + 'px'); }
    if (px === last) return;
    last = px;
    document.documentElement.style.setProperty('--vb', px + 'px');
    onChange?.(px);
  };
  update();
  addEventListener('resize', update);
  window.visualViewport?.addEventListener('resize', update);
  window.visualViewport?.addEventListener('scroll', update);
  addEventListener('focusin', () => setTimeout(update, 300));
  addEventListener('focusout', () => setTimeout(update, 300));
  return update;
}
