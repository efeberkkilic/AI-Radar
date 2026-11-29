import { readFile } from 'node:fs/promises';

// Stable test copy, independent of the live feed's retention and source updates.
export async function editorialFeed(now = new Date()) {
  const feed = JSON.parse(await readFile(new URL('./editorial-feed.json', import.meta.url), 'utf8'));
  return { ...feed, verifiedAt: now.toISOString().slice(0, 10), updatedAt: now.toISOString(),
    items: feed.items.map((item, index) => ({ ...item,
      date: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - index)).toISOString().slice(0, 10) })) };
}
