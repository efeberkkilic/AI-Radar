import type { AnnouncementFeed } from '../src/types/release';
export function getMonthWindow(now?: Date): { from: string; to: string };
export function isWithinNewsWindow(date: string, now?: Date): boolean;
export function pruneNewsFeed(feed: AnnouncementFeed, now?: Date, options?: { stamp?: boolean }): AnnouncementFeed;
export function pruneNewsReview<T extends { items: Array<{ publishedAt?: string }> }>(review: T, now?: Date): T;
