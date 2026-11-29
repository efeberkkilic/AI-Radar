import { CategoryId } from './release';

export type BenchmarkMetric = 'intelligence' | 'coding';
export type ContentView = 'news' | BenchmarkMetric;
export interface BenchmarkModel {
  id: string;
  name: string;
  slug: string;
  creator: string;
  company: Exclude<CategoryId, 'all'>;
  releaseDate: string | null;
  intelligence: number | null;
  // Coding Agent Index is supplied by its separately verified snapshot.
  coding: number | null;
  agent?: string;
  sourceUrl?: string;
}
export interface BenchmarkFeed {
  schemaVersion: 1;
  source: 'artificial-analysis';
  sourceUrl: string;
  updatedAt: string | null;
  indexVersion: number | null;
  models: BenchmarkModel[];
  metric?: 'coding-agent';
  collectionMethod?: 'manual';
}
