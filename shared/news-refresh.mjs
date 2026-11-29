// One request at a time. Hidden/offline tabs do no periodic work.
export function startNewsRefresh({ run, doc = document, win = window, online = () => navigator.onLine !== false,
  now = Date.now, schedule = setTimeout, cancel = clearTimeout, interval = 30_000, maxDelay = 5 * 60_000 }) {
  let stopped = false, timer, controller, failures = 0, lastStarted = -Infinity, queued = false;
  const active = () => !stopped && doc.visibilityState !== 'hidden' && online();
  const clear = () => { if (timer !== undefined) cancel(timer); timer = undefined; };
  const later = delay => { clear(); if (active()) timer = schedule(() => { void refresh(); }, delay); };
  async function refresh() {
    if (!active()) return;
    if (controller) { queued = true; return; }
    if (now() - lastStarted < 5000) { later(5000 - (now() - lastStarted)); return; }
    clear(); lastStarted = now(); controller = new AbortController();
    try { failures = await run(controller.signal) ? 0 : failures + 1; }
    catch { failures++; }
    finally {
      controller = undefined;
      const delay = queued ? 5000 : Math.min(maxDelay, interval * 2 ** Math.min(failures, 5));
      queued = false; later(delay);
    }
  }
  const resume = () => { if (active()) void refresh(); else clear(); };
  doc.addEventListener('visibilitychange', resume);
  for (const event of ['focus', 'online', 'offline']) win.addEventListener(event, resume);
  void refresh();
  return { refresh: resume, stop() {
    stopped = true; clear(); controller?.abort();
    doc.removeEventListener('visibilitychange', resume);
    for (const event of ['focus', 'online', 'offline']) win.removeEventListener(event, resume);
  } };
}
