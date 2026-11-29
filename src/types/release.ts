export type CategoryId = 'all' | 'openai' | 'gemini' | 'anthropic' | 'deepseek' | 'grok' | 'kimi' | 'meta' | 'qwen' | 'mistral';

export type ImportanceLevel = 1 | 2 | 3;
export type ImportanceFilter = 'all' | '3' | '2' | '1';
export type UpdateKind = 'model' | 'feature' | 'improvement' | 'api_update' | 'pricing';
export type Audience = 'general' | 'developer' | 'both';
export interface Announcement {
  id: string;
  company: Exclude<CategoryId, 'all'>;
  product: string;
  kind: UpdateKind;
  date: string;
  url: string;
  preview?: boolean;
  audience?: Audience;
  provenance?: {
    mode: 'automatic'; verification: 'official-source'; adapterId: string; sourceId: string;
    sourceUrl: string; translation: 'source-original' | 'editorial' | 'ai-edited'; originalLanguage?: string; excerpt?: string;
    editing?: {
      provider: 'gemini'; model: string; promptVersion: string; sourceHash: string; editedAt: string;
      original: { title: string; summary: string; highlights: string[] }; evidence: unknown;
    };
  };
  title: { en: string; tr: string };
  summary: { en: string; tr: string };
  highlights: { en: string[]; tr: string[] };
  releaseTiming: { en: string; tr: string };
  impact: { en: string; tr: string };
  availability: { en: string; tr: string };
}
export interface AnnouncementFeed {
  verifiedAt: string;
  updatedAt?: string;
  items: Announcement[];
}

export type Language = 'en' | 'tr';
export type Theme = 'dark' | 'light';

export interface Category {
  id: CategoryId;
  nameEn: string;
  nameTr: string;
  iconName: string;
  logoUrl?: string;
  monochrome?: boolean;
}

export interface RepositoryConfig {
  owner: string;
  repo: string;
  category: CategoryId;
  name: string;
  tag: string;
  color?: string;
  logoUrl?: string;
}

export interface ReleaseItem {
  audience?: Audience;
  sourceOriginal?: boolean;
  originalLanguage?: string;
  aiEdited?: boolean;
  highlightsEn: string[];
  highlightsTr: string[];
  releaseTimingEn: string;
  releaseTimingTr: string;
  sourceKind?: 'announcement';
  updateKind?: UpdateKind;
  availabilityEn?: string;
  availabilityTr?: string;
  id: string;
  repoName: string;
  repoFullName: string;
  category: CategoryId;
  tag: string;
  color?: string;
  logoUrl?: string;
  tagName: string;
  title: string;
  body: string;
  summaryEn: string;
  summaryTr: string | null;
  whatChangedEn?: string;
  whatChangedTr?: string | null;
  developerImpactEn?: string;
  developerImpactTr?: string | null;
  translatedTitle: string | null;
  translatedBody: string | null;
  importanceLevel: 1 | 2 | 3; // 1: Patch/Routine, 2: Feature/Minor, 3: Critical/Major
  importanceReasonEn: string;
  importanceReasonTr: string | null;
  publishedAt: string;
  author: string;
  authorAvatar: string;
  htmlUrl: string;
  prerelease: boolean;
}
