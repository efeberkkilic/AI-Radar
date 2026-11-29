import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { parseHTML } from 'linkedom';

export function plainText(html) {
  const { document } = parseHTML('<html><body>' + String(html || '') + '</body></html>');
  document.querySelectorAll('script,style,nav,footer,form,iframe').forEach(node => node.remove());
  document.querySelectorAll('br,p,li,h1,h2,h3,h4').forEach(node => node.appendChild(document.createTextNode('\n')));
  return document.body.textContent.replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/```[\s\S]*?```/g, '')
    .replace(/(?:^|\n)\s*#{1,6}\s*/g, '\n').replace(/[*`]/g, '')
    .replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
}
const list = value => value === undefined ? [] : Array.isArray(value) ? value : [value];
const text = value => typeof value === 'object' && value ? value['#text'] || '' : value || '';

export function releaseDescription(value) {
  // Changesets credits are not change descriptions. Keep the text after the credit, not the "Thanks!" sentence.
  return plainText(value).split('\n').map(line => line
    .replace(/^\s*(?:major|minor|patch) changes\b\s*[-:]?\s*/i, '')
    .replace(/^\s*[-*]?\s*(?:#\d+\s+)?(?:[a-f\d]{7,40}\s+)?Thanks?\s+@[\w-]+!\s*(?:-\s*)?/i, '')
    .replace(/^\s*[-*]\s*/, '')
    .trim()).filter(line => line && !/^(?:what'?s changed|full changelog|new contributors|updated dependencies)\s*:?(?:\s+https?:\/\/\S+)?$/i.test(line)).join('\n');
}

export function parseSyndication(xml, baseUrl) {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml) || XMLValidator.validate(xml) !== true) throw new Error('Invalid or unsafe XML feed');
  const data = new XMLParser({ ignoreAttributes: false, parseTagValue: false, processEntities: false }).parse(xml);
  const rss = data.rss?.channel;
  const atom = data.feed;
  if (!rss && !atom) throw new Error('Source is not RSS or Atom');
  return list(rss ? rss.item : atom.entry).map(entry => {
    const links = list(entry.link);
    const link = rss ? text(entry.link) : (links.find(link => !link['@_rel'] || link['@_rel'] === 'alternate')?.['@_href'] || '');
    return {
      sourceId: String(text(entry.guid || entry.id) || link),
      title: plainText(text(entry.title)),
      description: plainText(text(entry.description || entry.summary || entry['content:encoded'] || entry.content)),
      publishedAt: String(text(entry.pubDate || entry.published || entry['dc:date']) || ''),
      // Atom's updated date is intentionally not substituted for a missing publication date.
      url: link ? new URL(link, baseUrl).href : ''
    };
  });
}

export function parseDeepSeekChangelog(html, baseUrl) {
  const { document } = parseHTML(html);
  const article = document.querySelector('article');
  if (!article) throw new Error('DeepSeek changelog structure changed: article missing');
  const entries = [];
  for (const heading of article.querySelectorAll('h2')) {
    const match = heading.textContent.match(/Date:\s*(\d{4}-\d{2}-\d{2})/);
    if (!match) continue;
    const parts = []; let next = heading.nextElementSibling; let title = '';
    while (next && next.tagName !== 'H2') {
      if (!title && next.tagName === 'H3') title = next.textContent.replace(/[\u200b#]/g, '').trim();
      parts.push(next.outerHTML);
      next = next.nextElementSibling;
    }
    const url = new URL(baseUrl); url.hash = heading.id || 'date-' + match[1];
    entries.push({ sourceId: 'deepseek-date-' + match[1], title, description: plainText(parts.join('\n')), publishedAt: match[1], url: url.href });
  }
  if (!entries.length) throw new Error('DeepSeek changelog structure changed: dated sections missing');
  return entries;
}

export function parseArticleDescription(html, title = '') {
  const { document } = parseHTML(html);
  // Some sites reuse a corporate SEO tagline on every article. Prefer the actual article's short lead.
  const lead = [...document.querySelectorAll('article p')].map(node => plainText(node.outerHTML))
    .find(text => text.length >= 40 && text.length <= 700);
  if (lead) return lead;
  const metadata = plainText(document.querySelector('meta[property="og:description"]')?.getAttribute('content')
    || document.querySelector('meta[name="description"]')?.getAttribute('content') || '');
  const subject = plainText(title).replace(/^(?:introducing|announcing|meet)\s+/i, '').toLowerCase().trim();
  return subject.length >= 8 && metadata.toLowerCase().includes(subject) ? metadata : '';
}

export function parseKimiWhatsNew(html, baseUrl) {
  const { document } = parseHTML(html);
  const sections = [...document.querySelectorAll('.vp-doc .wn-entry')];
  if (!sections.length) throw new Error('Kimi feature journal structure changed');
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  return sections.flatMap(section => {
    const product = section.querySelector('.wn-product')?.textContent.trim();
    if (!/^Kimi Code (?:Desktop|CLI|for VS Code)$/.test(product || '')) return [];
    const heading = section.querySelector('h2');
    const dateText = heading?.querySelector('.wn-date')?.textContent.trim();
    // The historical first release has only a month, which is insufficient for a publication date.
    if (/^[A-Za-z]+ \d{4}$/.test(dateText || '')) return [];
    const match = dateText?.match(/^([A-Za-z]+) (\d{1,2}), (\d{4})$/);
    if (!match || !months.includes(match[1]) || !heading.id) throw new Error('Kimi feature journal date/identity missing');
    const date = `${match[3]}-${String(months.indexOf(match[1]) + 1).padStart(2, '0')}-${match[2].padStart(2, '0')}`;
    const content = section.querySelector('.wn-content');
    const highlights = [...(content?.querySelectorAll('h4') || [])].flatMap(feature => {
      const paragraph = feature.nextElementSibling;
      if (paragraph?.tagName !== 'P') return [];
      const text = plainText(paragraph.outerHTML).replace(/\s*→[\s\S]*$/, '').trim();
      return text.length >= 40 && text.length <= 360 ? [text] : [];
    }).slice(0, 4);
    const features = [...(content?.querySelectorAll('h4') || [])].map(node => node.textContent.replace(/\u200b/g, '').trim()).slice(0, 3);
    const version = heading.querySelector('.ignore-header')?.textContent.trim() || '';
    const url = new URL(baseUrl); url.hash = heading.id;
    return [{ sourceId: 'kimi-features:' + heading.id, publishedAt: date, product,
      title: `${product} ${version}: ${features.join(', ')}`, description: highlights.join('\n\n'), highlights, url: url.href }];
  });
}
