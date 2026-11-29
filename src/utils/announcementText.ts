import { Language, ReleaseItem } from '../types/release';

export function announcementText(item: ReleaseItem, language: Language) {
  const isTr = language === 'tr';
  const pending = Boolean(item.sourceOriginal) && (isTr || item.originalLanguage === 'zh');
  if (pending) return {
    // Keep the actual headline usable while the verified translation is queued.
    // AnnouncementSections separately identifies untranslated source content.
    title: item.title,
    summary: isTr ? 'Bu duyurunun Türkçe metni henüz doğrulanmadı. Ayrıntıları resmî kaynaktan inceleyebilirsiniz.'
      : 'The English text of this announcement has not been verified yet. See the official source for details.',
    highlights: [] as string[],
    highlightsNotice: isTr ? 'Özelliklerin Türkçe çevirisi henüz doğrulanmadı.' : 'The English feature translation has not been verified yet.',
    releaseTiming: isTr ? 'Güncel erişim ve kullanıma açılma bilgileri için resmî duyuruyu inceleyin.'
      : 'See the official announcement for current access and rollout information.',
    pending
  };
  return {
    title: isTr ? item.translatedTitle || item.title : item.title,
    summary: isTr ? item.whatChangedTr || item.summaryTr : item.whatChangedEn || item.summaryEn,
    highlights: isTr ? item.highlightsTr : item.highlightsEn,
    highlightsNotice: undefined,
    releaseTiming: isTr ? item.releaseTimingTr : item.releaseTimingEn,
    pending
  };
}
