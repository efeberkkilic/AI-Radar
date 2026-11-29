import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { writeIfChanged } from './news/storage.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const statePath = resolve(root, '.cache/dev-refresh.json');
const SIX_HOURS = 6 * 60 * 60 * 1000;
const RETRY_DELAY = 15 * 60 * 1000;

// One run per job, with persistent success and retry windows across Vite restarts.
export function createRefreshScheduler({ jobs, intervals = {}, retryDelays = {}, state = {}, now = Date.now, save = async () => {}, log = console.warn }) {
  const running = new Set();
  let stopped = false;
  let saving = Promise.resolve();
  const persist = () => {
    const pending = saving.then(() => save(structuredClone(state)));
    saving = pending.catch(() => {});
    return pending;
  };
  return {
    async tick() {
      if (stopped) return;
      const pending = [];
      for (const [name, run] of Object.entries(jobs)) {
        if (running.has(name)) continue;
        const entry = state[name] || {};
        const failed = entry.attemptedAt != null && (entry.succeededAt == null || entry.attemptedAt > entry.succeededAt);
        if (now() - (entry.succeededAt ?? -Infinity) < (intervals[name] ?? SIX_HOURS)
          || (failed && now() - entry.attemptedAt < (retryDelays[name] ?? RETRY_DELAY))) continue;
        state[name] = { ...entry, attemptedAt: now() };
        running.add(name);
        pending.push((async () => {
          try {
            await persist();
            if (stopped) return;
            try {
              await run();
              state[name].succeededAt = now();
            } catch { log(`[AI-Radar] ${name} refresh failed; existing data retained. Retry is scheduled.`); }
            await persist();
          } finally { running.delete(name); }
        })());
      }
      await Promise.all(pending);
    },
    stop() { stopped = true; }
  };
}

export function devRefreshPlugin() {
  return {
    name: 'ai-radar-local-data-refresh',
    apply: 'serve',
    handleHotUpdate({ file, server }) {
      const normalized = file.replaceAll('\\', '/');
      if (normalized === resolve(root, 'public/data/announcements.json').replaceAll('\\', '/')) {
        // Feed changes update cards without remounting the app or resetting user filters.
        server.ws.send({ type: 'custom', event: 'ai-radar:news-updated', data: {} });
        return [];
      }
      if (normalized === resolve(root, 'public/data/benchmarks.json').replaceAll('\\', '/')) {
        server.ws.send({ type: 'custom', event: 'ai-radar:benchmarks-updated', data: {} });
        return [];
      }
      if (normalized === resolve(root, 'public/data/coding-agents.json').replaceAll('\\', '/')) {
        server.ws.send({ type: 'custom', event: 'ai-radar:coding-agents-updated', data: {} });
        return [];
      }
    },
    configureServer(server) {
      let collectingNews = false;
      let activeNewsJobs = 0;
      const status = () => ({ type: 'custom', event: 'ai-radar:news-collection-status', data: { running: collectingNews } });
      // New tabs request the current status so they also see an already-running scan.
      const sendStatus = (_, client) => client.send(status());
      server.ws.on('ai-radar:news-collection-status-request', sendStatus);
      server.httpServer?.once('close', () => server.ws.off('ai-radar:news-collection-status-request', sendStatus));
      if (process.env.AI_RADAR_DISABLE_DEV_REFRESH === '1') return;
      let closed = false;
      const children = new Set();
      const run = (script, args = []) => new Promise((resolveRun, rejectRun) => {
        if (closed) { rejectRun(new Error('Server closed')); return; }
        const child = spawn(process.execPath, [resolve(root, script), ...args], { cwd: root, stdio: 'inherit', windowsHide: true });
        children.add(child);
        child.once('error', error => { children.delete(child); rejectRun(error); });
        child.once('exit', code => { children.delete(child); code === 0 ? resolveRun() : rejectRun(new Error('Collector failed')); });
      });
      const runNews = args => trackNewsCollection(() => run('scripts/news/collect.mjs', args), running => {
        activeNewsJobs += running ? 1 : -1;
        collectingNews = activeNewsJobs > 0;
        if (!closed) server.ws.send(status());
      });
      let scheduler;
      const ready = (async () => {
        let state = {};
        try { state = JSON.parse(await readFile(statePath, 'utf8')); } catch { /* First run or invalid cache. */ }
        if (!state || typeof state !== 'object' || Array.isArray(state)) state = {};
        scheduler = createRefreshScheduler({ state, intervals: { news: 60_000, translations: 15_000 }, retryDelays: { news: 60_000, translations: 60_000 }, save: value => writeIfChanged(statePath, value), jobs: {
          news: () => runNews(['--poll', '--scan-only']),
          translations: () => runNews(['--edit-only']),
          benchmarks: () => run('scripts/benchmarks/collect.mjs')
        } });
        if (closed) scheduler.stop();
        return scheduler;
      })();
      const refresh = () => { void ready.then(value => value.tick()).catch(() => console.warn('[AI-Radar] Background refresh unavailable; existing data retained.')); };
      // The listener is ready before any network scan starts.
      const http = server.httpServer;
      http?.once('listening', refresh);
      if (http?.listening) refresh();
      const timer = setInterval(refresh, 15_000);
      timer.unref();
      const close = () => {
        closed = true; clearInterval(timer); scheduler?.stop();
        http?.off('listening', refresh);
        for (const child of children) child.kill();
      };
      http?.once('close', close);
      server.watcher.once('close', close);
    }
  };
}

export async function trackNewsCollection(run, onStatus) {
  onStatus(true);
  try { return await run(); }
  finally { onStatus(false); }
}
