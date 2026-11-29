import { main, writeIfChanged } from './collect.mjs';
import { createRefreshScheduler } from '../dev-refresh.mjs';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const path = fileURLToPath(new URL('../../.cache/news/watch-state.json', import.meta.url));
let state = {};
try { state = JSON.parse(await readFile(path, 'utf8')); } catch { /* First run. */ }
if (!state || typeof state !== 'object' || Array.isArray(state)) state = {};
const scheduler = createRefreshScheduler({ state, intervals: { news: 60_000, translations: 15_000 }, retryDelays: { news: 60_000, translations: 60_000 },
  save: value => writeIfChanged(path, value), jobs: { news: async () => {
    const result = await main(['--poll', '--scan-only']);
    if (result.reports.length && result.reports.every(report => report.status === 'error')) {
      process.exitCode = 0;
      throw new Error('All sources failed');
    }
  }, translations: () => main(['--edit-only']) } });
const tick = () => { void scheduler.tick().catch(() => console.warn('[AI-Radar] News worker failed; existing data retained.')); };
const timer = setInterval(tick, 15_000);
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { scheduler.stop(); clearInterval(timer); });
console.log('[AI-Radar] News worker started. Keep this process running for near-real-time collection.');
tick();
