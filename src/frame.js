/* Runs before the embedded game so shelving can suspend its clock and audio. */
(() => {
  const shell = (() => { try { return parent !== window ? parent.PaguonGarage : null; } catch { return null; } })();
  const url = new URL(location.href);
  url.pathname = url.pathname.replace(/\/play(?:\.html)?$/, '/');
  if (url.href !== location.href) history.replaceState(history.state, '', url);
  if (!shell) return;
  const replace = history.replaceState.bind(history);
  history.replaceState = (...args) => {
    replace(...args);
    shell.address(window, location.href);
  };

  const now = performance.now.bind(performance);
  const raf = requestAnimationFrame.bind(window), cancelRaf = cancelAnimationFrame.bind(window);
  const timeout = setTimeout.bind(window), clear = clearTimeout.bind(window);
  const frames = new Map(), timers = new Map(), audio = new Set();
  let nextId = 0, stopped = null, offset = 0, animations = [], media = [];
  const clock = () => (stopped ?? now()) - offset;
  Object.defineProperty(performance, 'now', { configurable: true, value: clock });

  function armFrame(id, job) {
    job.handle = raf(timestamp => {
      frames.delete(id);
      job.callback(timestamp - offset);
    });
  }
  window.requestAnimationFrame = callback => {
    const id = ++nextId, job = { callback };
    frames.set(id, job);
    if (stopped === null) armFrame(id, job);
    return id;
  };
  window.cancelAnimationFrame = id => {
    if (frames.has(id)) cancelRaf(frames.get(id).handle);
    frames.delete(id);
  };

  function armTimer(id, job) {
    job.handle = timeout(() => {
      if (job.interval === null) timers.delete(id);
      else {
        job.due = clock() + job.interval;
        armTimer(id, job);
      }
      job.callback(...job.args);
    }, Math.max(0, job.due - clock()));
  }
  function timer(callback, delay, interval, args) {
    const id = ++nextId;
    const job = { callback, interval, args, due: clock() + delay };
    timers.set(id, job);
    if (stopped === null) armTimer(id, job);
    return id;
  }
  window.setTimeout = (callback, ms, ...args) => timer(callback, Number(ms) || 0, null, args);
  window.setInterval = (callback, ms, ...args) => {
    const delay = Math.max(4, Number(ms) || 0);
    return timer(callback, delay, delay, args);
  };
  window.clearTimeout = window.clearInterval = id => {
    if (timers.has(id)) clear(timers.get(id).handle);
    timers.delete(id);
  };
  for (const name of ['AudioContext', 'webkitAudioContext']) {
    const Context = window[name];
    if (!Context) continue;
    window[name] = class extends Context {
      constructor(...args) {
        super(...args);
        audio.add(this);
      }
    };
  }

  function park() {
    if (stopped !== null) return;
    window.PaguonAnalytics?.garageVisibility(false);
    stopped = now();
    for (const job of frames.values()) cancelRaf(job.handle);
    for (const job of timers.values()) clear(job.handle);
    animations = (document.getAnimations?.() || []).filter(animation => animation.playState === 'running');
    for (const animation of animations) animation.pause();
    media = [...document.querySelectorAll('audio,video')].filter(element => !element.paused);
    for (const element of media) element.pause();
    for (const ctx of audio) {
      if (ctx.state !== 'running') continue;
      ctx.shelved = ctx.suspend().catch(() => {});
    }
  }
  function resume() {
    if (stopped === null) return;
    offset += now() - stopped;
    stopped = null;
    window.PaguonAnalytics?.garageVisibility(true);
    for (const [id, job] of frames) armFrame(id, job);
    for (const [id, job] of timers) armTimer(id, job);
    for (const animation of animations) animation.play();
    animations = [];
    for (const element of media) element.play().catch(() => {});
    media = [];
    for (const ctx of audio) {
      if (!ctx.shelved) continue;
      ctx.shelved.then(() => { if (stopped === null) return ctx.resume(); }).catch(() => {});
      ctx.shelved = null;
    }
  }
  window.PaguonGarageFrame = Object.freeze({
    park, resume,
    get parked() { return stopped !== null; },
    get keepsPlayOnBlur() { return stopped !== null || parent.document.hasFocus(); },
  });

  document.addEventListener('click', event => {
    if (event.target.closest?.('.pg-next') && !event.metaKey && !event.ctrlKey && !event.shiftKey &&
        shell.nextFrom(window)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);
  document.addEventListener('pointerdown', () => shell.interact(window), true);
  document.addEventListener('keydown', () => shell.interact(window), true);
})();
