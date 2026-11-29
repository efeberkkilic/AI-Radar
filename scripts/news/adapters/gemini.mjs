import { rssSource, githubSource } from './common.mjs';
export default { company: 'gemini', product: 'Gemini', sources: [
  rssSource('gemini-blog', 'https://blog.google/products-and-platforms/products/gemini/rss/'),
  githubSource('gemini-cli', 'google-gemini/gemini-cli', 'Gemini CLI')
] };
