// Fold Turkish dotted/dotless I and accents identically in queries and content.
export function searchText(value) {
  return value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('ı', 'i');
}
