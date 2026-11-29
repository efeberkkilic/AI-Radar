import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { providers } from './adapters/index.mjs';
import { HttpClient } from './http.mjs';
import { collect } from './pipeline.mjs';
import { GeminiEditor, editFeed, DEFAULT_MODEL } from './editor.mjs';
import { writeIfChanged } from './storage.mjs';
import { pruneStoredNews } from './retention.mjs';
import { withNewsLock, readNewsStore, publishSourceProgress, publishEditedProgress } from './store.mjs';
export { writeIfChanged };

const root = fileURLToPath(new URL('../../', import.meta.url));

async function settingsReader(env, path) {
  let local = {};
  try { local = parseEnv(await readFile(path, 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw new Error('Unable to read local editor settings'); }
  return name => env[name] ?? local[name];
}

export async function editorSettings(env = process.env, path = resolve(root, '.env.local')) {
  const setting = await settingsReader(env, path);
  const limit = Number(setting('GEMINI_MAX_ITEMS') || 5);
  if (!Number.isInteger(limit) || limit < 1 || limit > 30) throw new Error('GEMINI_MAX_ITEMS must be between 1 and 30');
  const dailyLimit = Number(setting('GEMINI_DAILY_LIMIT') || 100);
  if (!Number.isInteger(dailyLimit) || dailyLimit < 1 || dailyLimit > 1000) throw new Error('GEMINI_DAILY_LIMIT must be between 1 and 1000');
  return { apiKey: setting('GEMINI_API_KEY')?.trim(), model: setting('GEMINI_MODEL') || DEFAULT_MODEL, limit, dailyLimit,
    githubToken: setting('GITHUB_TOKEN')?.trim() };
}

async function readJson(path, fallback, rootDir = root) {
  try { return JSON.parse(await readFile(resolve(rootDir, path), 'utf8')); }
  catch (error) { if (error.code === 'ENOENT' && fallback !== undefined) return fallback; throw error; }
}

export async function scanNews({ rootDir = root, providerList = providers, http, poll = false, dry = false, now } = {}) {
  return withNewsLock('scan', async () => {
    const initial = await readNewsStore({ rootDir, now });
    if (!http) {
      const setting = await settingsReader(process.env, resolve(rootDir, '.env.local'));
      const cache = await readJson('.cache/news/http.json', {}, rootDir);
      http = new HttpClient({ cache, githubToken: setting('GITHUB_TOKEN')?.trim() });
    }
    const saveCache = () => writeIfChanged(resolve(rootDir, '.cache/news/http.json'), http.cache || {});
    try {
      const result = await collect({ feed: initial.feed, review: initial.review, providers: providerList, http, poll, now: now || new Date(),
        onSource: async progress => {
          if (dry) return progress;
          const published = await publishSourceProgress(progress, { rootDir, now });
          await saveCache();
          return { ...progress, feed: published.feed, review: published.review };
        }
      });
      if (!dry) {
        const published = await publishSourceProgress(result, { rootDir, now });
        Object.assign(result, { feed: published.feed, review: published.review });
        await writeIfChanged(resolve(rootDir, '.cache/news/latest-report.json'), { ...result, feed: undefined, review: undefined });
      }
      return { ...result, removed: initial.removed, removedReview: initial.removedReview };
    } finally { if (!dry) await saveCache(); }
  }, { rootDir, waitMs: 0 });
}

export async function translateNews({ rootDir = root, settings, editorFactory, drain = false, now = () => new Date() } = {}) {
  return withNewsLock('edit', async () => {
    settings ||= await editorSettings(process.env, resolve(rootDir, '.env.local'));
    const path = resolve(rootDir, '.cache/news/editor.json');
    let cache = await readJson('.cache/news/editor.json', null, rootDir);
    if (!cache) {
      const legacy = await readJson('.cache/news/http.json', {}, rootDir);
      cache = { editorControl: legacy.editorControl || {}, editorAttempts: legacy.editorAttempts || {} };
    }
    cache.editorControl ||= {};
    const onRequest = () => writeIfChanged(path, cache);
    const editor = editorFactory ? await editorFactory({ cache, onRequest }) : settings.apiKey
      ? new GeminiEditor({ ...settings, control: cache.editorControl, onRequest }) : null;
    const report = { status: editor ? 'ok' : 'disabled', edited: 0, attempted: 0, errors: [] };
    try {
      const maximum = drain ? 1000 : settings.limit;
      // Reload after every article so newly collected announcements take
      // precedence over the backlog even while Gemini is responding.
      do {
        const before = await readNewsStore({ rootDir, now });
        let published = 0;
        const result = await editFeed({ feed: before.feed, review: before.review, cache, editor, limit: 1, now: now(),
          onProgress: async progress => {
            const saved = await publishEditedProgress(before, progress, { rootDir, now });
            published += saved.published;
            await onRequest();
          }
        });
        report.status = result.report.status;
        report.edited += published;
        report.attempted += result.report.attempted;
        report.errors.push(...(result.report.errors || []));
        if (!result.report.attempted || result.report.status !== 'ok') break;
      } while (report.attempted < maximum);
      const state = await readNewsStore({ rootDir, now });
      await writeIfChanged(resolve(rootDir, '.cache/news/latest-edit-report.json'), report);
      return { feed: state.feed, review: state.review, reports: [], added: 0, editing: report };
    } finally { await onRequest(); }
  }, { rootDir, waitMs: 0 });
}

export async function main(args = process.argv.slice(2)) {
  if (args.length === 1 && args[0] === '--prune-only') {
    const result = await withNewsLock('collect', () => pruneStoredNews());
    console.log(JSON.stringify({ stage: 'retention', removed: result.removed, removedReview: result.removedReview, window: result.window }));
    return result;
  }
  const dry = args.includes('--dry-run');
  const editOnly = args.includes('--edit-only');
  const scanOnly = args.includes('--scan-only');
  const drain = args.includes('--drain');
  const poll = args.includes('--poll');
  const selected = args.find(arg => arg.startsWith('--source='))?.slice(9);
  if (args.some(arg => !['--dry-run', '--edit-only', '--scan-only', '--drain', '--poll'].includes(arg) && !arg.startsWith('--source='))) throw new Error('Unknown argument');
  if (drain && (!editOnly || dry)) throw new Error('--drain requires --edit-only and cannot preview');
  if (editOnly && (selected || scanOnly || dry || poll)) throw new Error('--edit-only cannot be combined with source collection');
  if (poll && dry) throw new Error('--poll cannot be combined with preview');
  const enabled = selected ? providers.map(provider => ({ ...provider, sources: provider.sources.filter(source => source.id === selected) })).filter(provider => provider.sources.length) : providers;
  if (!enabled.length) throw new Error('Unknown source');
  let result;
  if (editOnly) result = await translateNews({ drain });
  else if (scanOnly || dry) result = await scanNews({ providerList: enabled, poll, dry });
  else {
    // Standalone and Actions runs overlap source I/O with translation.
    const outcomes = await Promise.allSettled([
      scanNews({ providerList: enabled, poll }), translateNews({ drain: true })
    ]);
    for (const outcome of outcomes) if (outcome.status === 'rejected') throw outcome.reason;
    const scan = outcomes[0].value, firstEdits = outcomes[1].value;
    // Catch articles arriving after the first translation worker became idle.
    const lastEdits = await translateNews({ drain: true });
    result = { ...scan, feed: lastEdits.feed, review: lastEdits.review,
      editing: { ...lastEdits.editing, edited: firstEdits.editing.edited + lastEdits.editing.edited,
        attempted: firstEdits.editing.attempted + lastEdits.editing.attempted,
        errors: [...firstEdits.editing.errors, ...lastEdits.editing.errors] } };
    await writeIfChanged(resolve(root, '.cache/news/latest-report.json'), { ...result, feed: undefined, review: undefined });
  }
  for (const report of result.reports) console.log(JSON.stringify(report));
  console.log(JSON.stringify({ dryRun: dry, added: result.added, updated: result.updated || 0,
    removed: result.removed || 0, removedReview: result.removedReview || 0,
    held: result.review.items.length, editing: result.editing }));
  if (result.reports.length && result.reports.every(report => report.status === 'error')) process.exitCode = 1;
  return result;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(error => { console.error(error.message); process.exitCode = 1; });
