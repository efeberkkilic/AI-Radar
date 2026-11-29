import { validDate } from './news-schema.mjs';

// Same inclusive UTC calendar-month bounds for storage, collection and UI.
export function getMonthWindow(now = new Date()) {
  const to = now.toISOString().slice(0, 10);
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0));
  const from = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), Math.min(now.getUTCDate(), end.getUTCDate())))
    .toISOString().slice(0, 10);
  return { from, to };
}

export function isWithinNewsWindow(date, now = new Date()) {
  const { from, to } = getMonthWindow(now);
  return validDate(date) && date >= from && date <= to;
}

// Browser pruning must not advance updatedAt: doing so could hide newer source
// content behind a timestamp that only represents local expiry.
export function pruneNewsFeed(feed, now = new Date(), { stamp = false } = {}) {
  const { from } = getMonthWindow(now);
  const items = feed.items.filter(item => item.date >= from);
  if (items.length === feed.items.length) return feed;
  return { ...feed, items, ...(stamp ? { updatedAt: now.toISOString() } : {}) };
}

export function pruneNewsReview(review, now = new Date()) {
  const { from } = getMonthWindow(now);
  const items = review.items.filter(item => {
    // Unknown/invalid dates require review, rather than guessing their age.
    const published = item.publishedAt;
    if (typeof published !== 'string' || !Number.isFinite(Date.parse(published))) return true;
    const literal = published.match(/^(\d{4}-\d{2}-\d{2})(?:T|$)/)?.[1];
    if (literal && !validDate(literal)) return true;
    return new Date(published).toISOString().slice(0, 10) >= from;
  });
  return items.length === review.items.length ? review : { ...review, items };
}
