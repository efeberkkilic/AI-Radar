import { Category } from '../types/release';

export const API_CONFIG = {
  DEFAULT_THEME: 'dark' as const,
  DEFAULT_LANGUAGE: 'tr' as const,
  NEWS_FEED_URL: 'https://raw.githubusercontent.com/efeberkkilic/AI-Radar/main/public/data/announcements.json',
  CATEGORIES: [
    { id: 'all', nameEn: 'All companies', nameTr: 'Tüm şirketler', iconName: 'Globe' },
    { id: 'openai', nameEn: 'OpenAI / ChatGPT', nameTr: 'OpenAI / ChatGPT', iconName: 'Brain', logoUrl: 'logos/openai.svg', monochrome: true },
    { id: 'gemini', nameEn: 'Google / Gemini', nameTr: 'Google / Gemini', iconName: 'Brain', logoUrl: 'logos/gemini.svg' },
    { id: 'anthropic', nameEn: 'Anthropic / Claude', nameTr: 'Anthropic / Claude', iconName: 'Brain', logoUrl: 'logos/claude.svg' },
    { id: 'deepseek', nameEn: 'DeepSeek', nameTr: 'DeepSeek', iconName: 'Brain', logoUrl: 'logos/deepseek.svg' },
    { id: 'grok', nameEn: 'xAI / Grok', nameTr: 'xAI / Grok', iconName: 'Brain', logoUrl: 'logos/grok.svg', monochrome: true },
    { id: 'kimi', nameEn: 'Moonshot AI / Kimi', nameTr: 'Moonshot AI / Kimi', iconName: 'Brain', logoUrl: 'logos/kimi.svg', monochrome: true },
    { id: 'meta', nameEn: 'Meta AI / Llama', nameTr: 'Meta AI / Llama', iconName: 'Brain', logoUrl: 'logos/meta.svg' },
    { id: 'qwen', nameEn: 'Qwen', nameTr: 'Qwen', iconName: 'Brain', logoUrl: 'logos/qwen.svg' },
    { id: 'mistral', nameEn: 'Mistral', nameTr: 'Mistral', iconName: 'Brain', logoUrl: 'logos/mistral.svg' }
  ] as Category[]
};
