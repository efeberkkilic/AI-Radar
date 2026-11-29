import { ReleaseItem } from '../../types/release';
import { useLanguage } from '../../context/LanguageContext';
import { announcementText } from '../../utils/announcementText';
import { cardContent } from '../../utils/cardHighlights';

export const AnnouncementSections = ({ item, compact = false, onOpenDetails }: { item: ReleaseItem; compact?: boolean; onOpenDetails?: () => void }) => {
  const { language } = useLanguage();
  const isTr = language === 'tr';
  const text = announcementText(item, language);
  const content = compact ? cardContent(text.summary, text.highlights) : text;
  const highlights = content.highlights;
  if (compact) return <div className="flex-1 space-y-4">
    {item.sourceOriginal && <p className="text-[10px] text-subtle">{isTr ? 'Resmî kaynaktan · Türkçe çeviri bekleniyor' : text.pending ? 'Official source · English translation pending' : 'Official source · Original language'}</p>}
    <section>
      <h3 className="mb-1.5 text-[11px] font-semibold text-subtle">{isTr ? 'Ne değişti?' : 'What changed?'}</h3>
      <p className="line-clamp-3 text-[13px] leading-[1.7] text-foreground/85">{content.summary}</p>
    </section>
    <section className="border-t border-edge/45 pt-3.5">
      <h3 className="mb-2 text-[11px] font-semibold text-accent-ink">{isTr ? 'Öne çıkan özellikler' : 'Key features'}</h3>
      {highlights.length ? <ul className="space-y-2 text-xs leading-relaxed text-muted">
        {highlights.slice(0, 2).map(point => <li key={point} className="flex items-start gap-2">
          <span aria-hidden="true" className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-accent-ink/70" /><span className="line-clamp-2">{point}</span>
        </li>)}
      </ul> : <p className="text-xs leading-relaxed text-muted">{text.highlightsNotice || (isTr
        ? 'Bu duyuruda ek özellik detayı bulunmuyor.'
        : 'No additional feature details are provided for this announcement.')}</p>}
      {highlights.length > 2 && onOpenDetails && <button type="button" onClick={onOpenDetails} className="mt-2 rounded text-[11px] font-medium text-accent-ink hover:underline">
        {isTr ? `+${highlights.length - 2} ayrıntı daha` : `+${highlights.length - 2} more details`}
      </button>}
    </section>
    <section className="border-t border-edge/45 pt-3.5">
      <h3 className="mb-1.5 text-[11px] font-semibold text-subtle">{isTr ? 'Ne zaman kullanılabilir?' : 'When will it be available?'}</h3>
      <p className="line-clamp-3 text-xs leading-relaxed text-muted">{text.releaseTiming}</p>
    </section>
  </div>;
  const sections = [
    { title: isTr ? 'Ne değişti?' : 'What changed?', text: text.summary },
    { title: isTr ? 'Öne çıkan özellikler' : 'Key features', points: text.highlights.length ? text.highlights : undefined, text: text.highlightsNotice },
    { title: isTr ? 'Ne zaman kullanılabilir?' : 'When will it be available?', text: text.releaseTiming }
  ];
  return <div className={compact ? 'space-y-3 flex-1' : 'space-y-5'}>
    {item.sourceOriginal && <p className="text-[10px] text-subtle">{isTr ? 'Resmî kaynaktan · Türkçe çeviri bekleniyor' : text.pending ? 'Official source · English translation pending' : 'Official source · Original language'}</p>}
    {sections.map((section, index) => <section key={section.title} className={compact && index ? 'pt-3 border-t border-edge/60' : ''}>
      <h3 className={'uppercase tracking-wide font-bold text-accent-ink ' + (compact ? 'text-[10px] mb-1' : 'text-xs mb-2')}>{section.title}</h3>
      {section.points ? <ul className={'list-disc pl-4 space-y-1 leading-relaxed text-muted marker:text-accent-ink ' + (compact ? 'text-xs' : 'text-sm')}>
        {section.points.map(point => <li key={point}>{point}</li>)}
      </ul> : <p className={'leading-relaxed text-muted ' + (compact ? 'text-xs' : 'text-sm')}>{section.text}</p>}
    </section>)}
  </div>;
};
