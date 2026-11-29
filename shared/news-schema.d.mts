import type { AnnouncementFeed, CategoryId } from '../src/types/release';
export const COMPANIES: string[];
export const UPDATE_KINDS: string[];
export const OFFICIAL_HOSTS: Record<string, string[]>;
export function validDate(value: unknown): boolean;
export function officialUrl(value: string, company: CategoryId): boolean;
export function canonicalUrl(value: string): string;
export function validateFeed(data: unknown, options?: { now?: Date }): AnnouncementFeed;
