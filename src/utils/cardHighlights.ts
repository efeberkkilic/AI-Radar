import { searchText } from '../../shared/search-text.mjs';

// Remove only verbatim-equivalent repetitions. Paraphrases may contain distinct facts.
export function cardHighlights(summary: string | null | undefined, highlights: string[]) {
  const normalize = (value: string) => searchText(value).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const body = ' ' + normalize(summary || '') + ' ';
  const seen = new Set<string>();
  return highlights.filter(point => {
    const text = normalize(point);
    if (!text || seen.has(text)) return false;
    seen.add(text);
    return !((text.length >= 35 && body.includes(' ' + text + ' ')) || body.trim() === text);
  });
}

export function cardContent(summary: string | null | undefined, highlights: string[]) {
  const body = summary || '';
  const distinct = cardHighlights(body, highlights);
  if (distinct.length) return { summary: body, highlights: distinct };

  // Move an existing feature out of the compact summary only when it is a
  // separate sentence or clause. Version numbers and source wording stay intact.
  for (const point of highlights) {
    const feature = point.trim().replace(/[.!?]+$/u, '');
    if (!feature) continue;
    let remaining = '';
    if (body.startsWith(feature)) {
      const suffix = body.slice(feature.length);
      const separator = suffix.match(/^(?:[.!?;]+\s+|\s+(?:ve|and)\s+)/iu);
      if (separator) remaining = suffix.slice(separator[0].length).trim();
    } else {
      const index = body.lastIndexOf(feature);
      if (index > 0 && /^[.!?\s]*$/u.test(body.slice(index + feature.length))) {
        const prefix = body.slice(0, index);
        if (/[.!?]\s+$/u.test(prefix)) remaining = prefix.trim();
        else if (/\s+(?:ve|and)\s+$/iu.test(prefix)) remaining = prefix.replace(/\s+(?:ve|and)\s+$/iu, '').trim();
      }
    }
    if (remaining.length >= 35 && remaining.split(/\s+/u).length >= 4 && cardHighlights(remaining, [point]).length) {
      return { summary: remaining, highlights: [point] };
    }
  }
  return { summary: body, highlights: distinct };
}
