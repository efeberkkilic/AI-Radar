import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateFeed } from '../../shared/news-schema.mjs';
import { getMonthWindow, pruneNewsFeed, pruneNewsReview } from '../../shared/news-retention.mjs';
import { writeIfChanged } from './storage.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));

// The CLI invokes this under the same lock as collection/editing, so a cleanup
// cannot overwrite an announcement another worker is publishing.
export async function pruneStoredNews({ rootDir = root, now = new Date(), write = true } = {}) {
  const path = resolve(rootDir, 'public/data/announcements.json');
  const original = validateFeed(JSON.parse(await readFile(path, 'utf8')), { now });
  const reviewPath = resolve(rootDir, 'data/news-review.json');
  let previousReview = { items: [] }, hasReview = true;
  try { previousReview = JSON.parse(await readFile(reviewPath, 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; hasReview = false; }
  if (!previousReview || !Array.isArray(previousReview.items)) throw new Error('Invalid review queue');
  const feed = pruneNewsFeed(original, now, { stamp: true });
  const review = pruneNewsReview(previousReview, now);
  if (write) {
    await writeIfChanged(path, feed);
    if (hasReview) await writeIfChanged(reviewPath, review);
  }
  return { feed, review, removed: original.items.length - feed.items.length,
    removedReview: previousReview.items.length - review.items.length, window: getMonthWindow(now) };
}
