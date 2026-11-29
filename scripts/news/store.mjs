import { mkdir, open, readFile, stat, unlink } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sourceHash, sourceSnapshot } from './editor.mjs';
import { pruneStoredNews } from './retention.mjs';
import { writeIfChanged } from './storage.mjs';
import { pruneNewsFeed, pruneNewsReview } from '../../shared/news-retention.mjs';
import { validateFeed } from '../../shared/news-schema.mjs';

const defaultRoot = fileURLToPath(new URL('../../', import.meta.url));

export async function withNewsLock(name, run, { rootDir = defaultRoot, waitMs = 15000 } = {}) {
  const path = resolve(rootDir, '.cache/news/' + name + '.lock');
  await mkdir(dirname(path), { recursive: true });
  const deadline = Date.now() + waitMs;
  let handle;
  while (!handle) {
    try { handle = await open(path, 'wx'); }
    catch (error) {
      if (error.code !== 'EEXIST') throw error;
      let stale = false;
      try {
        const lock = JSON.parse(await readFile(path, 'utf8'));
        if (!Number.isInteger(lock.pid) || lock.pid < 1) throw new SyntaxError('Invalid lock');
        process.kill(lock.pid, 0);
      } catch (error) {
        if (error.code === 'ENOENT') continue;
        if (error.code === 'ESRCH') stale = true;
        else if (error instanceof SyntaxError) {
          try { stale = Date.now() - (await stat(path)).mtimeMs > 60000; }
          catch (error) { if (error.code === 'ENOENT') continue; throw error; }
        }
      }
      if (stale) {
        try { await unlink(path); } catch (error) { if (error.code !== 'ENOENT') throw error; }
        continue;
      }
      if (Date.now() >= deadline) throw new Error('News ' + name + ' worker already running');
      await new Promise(resolve => setTimeout(resolve, 50));
    }
  }
  try {
    await handle.writeFile(JSON.stringify({ pid: process.pid }));
    return await run();
  } finally {
    await handle.close();
    await unlink(path);
  }
}

export function readNewsStore(options = {}) {
  return withNewsLock('collect', () => pruneStoredNews({ ...options,
    now: typeof options.now === 'function' ? options.now() : options.now || new Date(), write: false }), options);
}

function copyEditedText(current, edited) {
  return { ...current, title: edited.title, summary: edited.summary,
    highlights: edited.highlights, releaseTiming: edited.releaseTiming,
    provenance: { ...current.provenance, translation: 'ai-edited', editing: edited.provenance.editing } };
}

async function updateNewsStore(update, { rootDir = defaultRoot, now = () => new Date() } = {}) {
  return withNewsLock('collect', async () => {
    now = typeof now === 'function' ? now() : now;
    const current = await pruneStoredNews({ rootDir, now, write: false });
    const next = update(current);
    const changed = JSON.stringify(next.feed.items) !== JSON.stringify(current.feed.items);
    const updatedAt = new Date(Math.max(now.getTime(), Date.parse(current.feed.updatedAt || current.feed.verifiedAt))).toISOString();
    next.feed = pruneNewsFeed({ ...next.feed,
      updatedAt: changed ? updatedAt : next.feed.updatedAt }, now, { stamp: true });
    // Avoid adding an undefined metadata field to feeds predating updatedAt.
    if (next.feed.updatedAt === undefined) delete next.feed.updatedAt;
    next.review = pruneNewsReview(next.review, now);
    validateFeed(next.feed, { now });
    await writeIfChanged(resolve(rootDir, 'public/data/announcements.json'), next.feed);
    if (next.review.items.length || current.review.items.length || current.removedReview) {
      await writeIfChanged(resolve(rootDir, 'data/news-review.json'), next.review);
    }
    return next;
  }, { rootDir });
}

export function publishSourceProgress(progress, options) {
  return updateNewsStore(current => {
    const items = new Map(current.feed.items.map(item => [item.id, item]));
    for (const candidate of progress.feed.items) {
      const existing = items.get(candidate.id);
      if (existing && (existing.provenance?.mode !== 'automatic' || existing.provenance.translation === 'editorial')) continue;
      const keepEdit = existing?.provenance?.translation === 'ai-edited' &&
        candidate.provenance?.mode === 'automatic' &&
        existing.provenance.adapterId === candidate.provenance.adapterId &&
        existing.provenance.sourceId === candidate.provenance.sourceId &&
        sourceHash(sourceSnapshot(existing)) === sourceHash(sourceSnapshot(candidate));
      items.set(candidate.id, keepEdit ? copyEditedText(candidate, existing) : candidate);
    }
    const review = new Map(current.review.items.map(item => [item.id, item]));
    // Editorial review is owned by the translation worker. A stale scanner
    // snapshot must not resurrect an error the translator has already resolved.
    for (const item of progress.review.items) if (!item.id.startsWith('edit-')) review.set(item.id, item);
    return { feed: { ...current.feed, items: [...items.values()].sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id)) },
      review: { items: [...review.values()] } };
  }, options);
}

export function publishEditedProgress(before, progress, options) {
  return updateNewsStore(current => {
    const previous = new Map(before.feed.items.map(item => [item.id, item]));
    const updates = new Map(progress.feed.items.filter(item => item !== previous.get(item.id)).map(item => [item.id, item]));
    let published = 0;
    const items = current.feed.items.map(item => {
      const edited = updates.get(item.id);
      if (!edited || item.provenance?.mode !== 'automatic' || item.provenance.translation === 'editorial' ||
          edited.provenance?.translation !== 'ai-edited' ||
          item.provenance.adapterId !== edited.provenance.adapterId || item.provenance.sourceId !== edited.provenance.sourceId ||
          sourceHash(sourceSnapshot(item)) !== edited.provenance.editing.sourceHash) return item;
      published++;
      return copyEditedText(item, edited);
    });
    const liveItems = new Map(items.map(item => [item.id, item]));
    const review = new Map(current.review.items.map(item => [item.id, item]));
    const oldReview = new Map(before.review.items.map(item => [item.id, item]));
    const editedReview = new Map(progress.review.items.map(item => [item.id, item]));
    for (const id of new Set([...oldReview.keys(), ...editedReview.keys()])) {
      if (!id.startsWith('edit-')) continue;
      const old = oldReview.get(id), next = editedReview.get(id);
      if (JSON.stringify(old) === JSON.stringify(next)) continue;
      if (!next) {
        if (JSON.stringify(review.get(id)) === JSON.stringify(old)) review.delete(id);
      } else {
        const item = liveItems.get(id.slice(5));
        if (item && sourceHash(sourceSnapshot(item)) === next.sourceHash) review.set(id, next);
      }
    }
    return { feed: { ...current.feed, items }, review: { items: [...review.values()] }, published };
  }, options);
}
