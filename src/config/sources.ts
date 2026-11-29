import { CategoryId } from '../types/release';

interface SourceLink {
  href: string;
  tr: string;
  en: string;
}

export const NEWS_SOURCES: { company: Exclude<CategoryId, 'all'>; links: SourceLink[] }[] = [
  { company: 'openai', links: [
    { href: 'https://openai.com/news/rss.xml', tr: 'Duyurular · RSS', en: 'News · RSS' },
    { href: 'https://github.com/openai/codex/releases', tr: 'Codex sürümleri', en: 'Codex releases' }
  ] },
  { company: 'gemini', links: [
    { href: 'https://blog.google/products-and-platforms/products/gemini/rss/', tr: 'Gemini blog · RSS', en: 'Gemini blog · RSS' },
    { href: 'https://github.com/google-gemini/gemini-cli/releases', tr: 'Gemini CLI sürümleri', en: 'Gemini CLI releases' }
  ] },
  { company: 'anthropic', links: [
    { href: 'https://github.com/anthropics/claude-code/releases', tr: 'Claude Code sürümleri', en: 'Claude Code releases' }
  ] },
  { company: 'deepseek', links: [
    { href: 'https://api-docs.deepseek.com/updates/', tr: 'Değişiklik günlüğü', en: 'Changelog' }
  ] },
  { company: 'grok', links: [
    { href: 'https://github.com/xai-org/xai-sdk-python/releases', tr: 'xAI Python SDK sürümleri', en: 'xAI Python SDK releases' }
  ] },
  { company: 'kimi', links: [
    { href: 'https://www.kimi.com/code/docs/en/kimi-code/whats-new.html', tr: 'Kimi Code ürün yenilikleri', en: 'Kimi Code product updates' }
  ] },
  { company: 'qwen', links: [
    { href: 'https://github.com/QwenLM/qwen-code/releases', tr: 'Qwen Code sürümleri', en: 'Qwen Code releases' },
    { href: 'https://github.com/QwenLM/Qwen-Agent/releases', tr: 'Qwen Agent sürümleri', en: 'Qwen Agent releases' }
  ] },
  { company: 'mistral', links: [
    { href: 'https://mistral.ai/news/rss', tr: 'Duyurular · RSS', en: 'News · RSS' },
    { href: 'https://github.com/mistralai/mistral-inference/releases', tr: 'Mistral Inference sürümleri', en: 'Mistral Inference releases' }
  ] },
  { company: 'meta', links: [
    { href: 'https://about.fb.com/news/feed/', tr: 'Meta Newsroom · RSS', en: 'Meta Newsroom · RSS' }
  ] }
];
