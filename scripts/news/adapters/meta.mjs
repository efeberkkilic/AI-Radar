import { rssSource } from './common.mjs';
export default { company: 'meta', product: 'Meta AI', sources: [
  rssSource('meta-newsroom-ai', 'https://about.fb.com/news/feed/', {
    titlePattern: /\b(?:Meta AI|Muse (?:Spark|Wonder|Glimmer)|Llama)\b/i, stripPostFooter: true
  })
], limitations: ['Newsroom RSS has a bounded recent feed; only AI product/model titles are eligible. Corporate and unrelated Meta news is excluded.'] };
