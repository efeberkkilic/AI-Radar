import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { creatorCompany, isScore, validateBenchmarks, BENCHMARK_SOURCE, BENCHMARK_ENDPOINT } from '../../shared/benchmark-schema.mjs';
import { writeIfChanged } from '../news/collect.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function readJson(path, fallback) {
  try { return JSON.parse(await readFile(resolve(root, path), 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return fallback; throw error; }
}
export async function benchmarkKey(env = process.env, path = resolve(root, '.env.local')) {
  let local = {};
  try { local = parseEnv(await readFile(path, 'utf8')); } catch (error) { if (error.code !== 'ENOENT') throw new Error('Unable to read Artificial Analysis settings'); }
  return (env.ARTIFICIAL_ANALYSIS_API_KEY ?? local.ARTIFICIAL_ANALYSIS_API_KEY ?? '').trim();
}
export function normalizeModel(model) {
  const company = creatorCompany(model?.model_creator?.name);
  if (!company) return null;
  if (!model.evaluations || typeof model.evaluations !== 'object') throw new Error('AA evaluation fields missing');
  const score = key => {
    const value = model.evaluations[key];
    if (value === null || value === undefined) return null;
    if (!isScore(value)) throw new Error('AA score is not numeric');
    return value;
  };
  return { id: model.id, name: model.name, slug: model.slug, creator: model.model_creator.name,
    company, releaseDate: model.release_date ?? null,
    intelligence: score('artificial_analysis_intelligence_index'), coding: score('artificial_analysis_coding_index') };
}
export async function collectBenchmarks({ apiKey, previous, fetchImpl = fetch, wait = sleep, now = new Date(), maxPages = 20, timeoutMs = 15000, onRateLimit = () => {} }) {
  if (!apiKey) throw new Error('Set ARTIFICIAL_ANALYSIS_API_KEY in .env.local');
  const models = new Map(); let indexVersion; let totalPages;
  for (let page = 1; page <= maxPages; page++) {
    if (page > 1) await wait(1100);
    let payload;
    for (let attempt = 0; attempt < 2; attempt++) {
      const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await fetchImpl(`${BENCHMARK_ENDPOINT}?page=${page}`, {
          headers: { 'x-api-key': apiKey, Accept: 'application/json' }, signal: controller.signal, redirect: 'error'
        });
        if (!response.ok) {
          await response.body?.cancel();
          if (response.status === 429) {
            const after = Number(response.headers.get('retry-after'));
            const reset = Number(response.headers.get('x-ratelimit-reset'));
            onRateLimit(Math.max(now.getTime() + (Number.isFinite(after) && after > 0 ? after * 1000 : 86400000), Number.isFinite(reset) ? reset * 1000 : 0));
          }
          if ([500, 502, 503, 504].includes(response.status) && attempt === 0) { await wait(1500); continue; }
          throw new Error('AA HTTP ' + response.status);
        }
        const reader = response.body.getReader(); const decoder = new TextDecoder(); let body = ''; let size = 0;
        while (true) {
          const { done, value } = await reader.read(); if (done) break;
          size += value.byteLength;
          if (size > 5_000_000) { await reader.cancel(); throw new Error('AA response too large'); }
          body += decoder.decode(value, { stream: true });
        }
        body += decoder.decode();
        try { payload = JSON.parse(body); } catch { throw new Error('AA invalid JSON'); }
        break;
      } catch (error) {
        if ((error.name === 'AbortError' || error instanceof TypeError) && attempt === 0) { await wait(1500); continue; }
        if (/^AA (?:HTTP \d{3}|response too large|invalid JSON)$/.test(error.message)) throw error;
        throw new Error(error.name === 'AbortError' ? 'AA request timed out' : 'AA request failed');
      } finally { clearTimeout(timer); }
    }
    if (!payload || !Array.isArray(payload.data) || !isScore(payload.intelligence_index_version) || payload.intelligence_index_version <= 0) throw new Error('AA response schema changed');
    const pagination = payload.pagination;
    if (!pagination || pagination.page !== page || !Number.isInteger(pagination.total_pages) || pagination.total_pages < page || pagination.total_pages > maxPages ||
        typeof pagination.has_more !== 'boolean' || pagination.has_more !== (page < pagination.total_pages)) throw new Error('AA pagination invalid or exceeds budget');
    if (page > 1 && (payload.intelligence_index_version !== indexVersion || pagination.total_pages !== totalPages)) throw new Error('AA dataset changed during pagination');
    indexVersion = payload.intelligence_index_version; totalPages = pagination.total_pages;
    for (const raw of payload.data) {
      const model = normalizeModel(raw); if (!model) continue;
      if (models.has(model.id) && JSON.stringify(models.get(model.id)) !== JSON.stringify(model)) throw new Error('AA conflicting model identities');
      models.set(model.id, model);
    }
    if (!pagination.has_more) break;
  }
  const rows = [...models.values()].sort((a, b) => String(a.id).localeCompare(String(b.id)));
  if (!rows.length || !rows.some(row => row.intelligence !== null || row.coding !== null)) throw new Error('AA returned no measured models for tracked companies');
  const result = validateBenchmarks({ schemaVersion: 1, source: 'artificial-analysis', sourceUrl: BENCHMARK_SOURCE,
    updatedAt: now.toISOString(), indexVersion, models: rows });
  // Rechecking identical scores must not generate timestamp-only commits.
  if (previous && JSON.stringify({ ...previous, updatedAt: null }) === JSON.stringify({ ...result, updatedAt: null })) return previous;
  return result;
}
export async function main(args = process.argv.slice(2)) {
  if (args.some(arg => arg !== '--if-configured')) throw new Error('Unknown benchmark argument');
  const apiKey = await benchmarkKey();
  if (!apiKey && args.includes('--if-configured')) { console.log('Artificial Analysis: key not configured; existing snapshot retained.'); return; }
  const cache = await readJson('.cache/benchmarks/state.json', {});
  const now = new Date();
  if (cache.blockedUntil > now.getTime()) { console.log('Artificial Analysis: rate limit deferred; existing snapshot retained.'); return; }
  const previous = await readJson('public/data/benchmarks.json', null);
  if (previous) validateBenchmarks(previous);
  if (previous?.models.length && now.getTime() - Date.parse(cache.checkedAt || '') < 6 * 3600000) {
    console.log('Artificial Analysis: six-hour cache is current.'); return;
  }
  try {
    const feed = await collectBenchmarks({ apiKey, previous, now, onRateLimit: until => { cache.blockedUntil = until; } });
    const changed = await writeIfChanged(resolve(root, 'public/data/benchmarks.json'), feed);
    cache.checkedAt = now.toISOString();
    console.log(JSON.stringify({ source: 'artificial-analysis', models: feed.models.length, changed }));
  } finally { await writeIfChanged(resolve(root, '.cache/benchmarks/state.json'), cache); }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error('Artificial Analysis: ' + error.message + '; existing snapshot retained.');
    // Optional startup/automation must not prevent the news app from working.
    if (!process.argv.includes('--if-configured')) process.exitCode = 1;
  });
}
