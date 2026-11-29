import { memo } from 'react';
import { ReleaseItem } from '../../types/release';
import { useLanguage } from '../../context/LanguageContext';
import { formatDate } from '../../utils/dateUtils';
import { UpdateKindBadge } from '../common/UpdateKindBadge';
import { CompanyLogo } from '../common/CompanyLogo';
import { AnnouncementSections } from '../common/AnnouncementSections';
import { ArrowRight, Calendar } from 'lucide-react';
import { announcementText } from '../../utils/announcementText';

interface PresetProps {
  releases: ReleaseItem[];
  onSelectRelease: (item: ReleaseItem) => void;
  readIds?: ReadonlySet<string>;
}

export const MinimalistGrid = memo(({ releases, onSelectRelease, readIds }: PresetProps) => {
  return <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
    {releases.map(item => <NewsCard key={item.id} item={item} read={readIds?.has(item.id) ?? false} onSelectRelease={onSelectRelease} />)}
  </div>;
});

const NewsCard = memo(({ item, read, onSelectRelease }: { item: ReleaseItem; read: boolean; onSelectRelease: PresetProps['onSelectRelease'] }) => {
  const { language } = useLanguage();
  const isTr = language === 'tr';
  const { title } = announcementText(item, language);
  return <article data-read={read} aria-label={read ? (isTr ? 'Okundu: ' : 'Read: ') + title : undefined}
        onClick={event => {
          // Child actions handle their own clicks; selecting copy must remain possible.
          if (event.defaultPrevented || (event.target as Element).closest('button, a, input, select, textarea, [role="button"]')) return;
          const selection = window.getSelection?.();
          if (selection && !selection.isCollapsed && event.currentTarget.contains(selection.anchorNode)) return;
          event.currentTarget.querySelector<HTMLButtonElement>('h2 button')?.focus({ preventScroll: true });
          onSelectRelease(item);
        }}
        className="news-card group relative isolate min-w-0 cursor-pointer flex flex-col p-5 sm:p-6 rounded-2xl bg-surface/95 border border-edge/70 hover:border-accent-ink/55 focus-within:border-accent-ink/55 transition-[border-color] duration-200 motion-reduce:transition-none">
        <div className="flex items-center justify-between gap-3 mb-5 flex-wrap">
          <div className="flex min-w-0 items-center gap-2.5"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-edge/60 bg-surface-raised/70"><CompanyLogo company={item.category} size={22} /></span><span className="min-w-0 break-words font-semibold text-xs text-muted">{item.repoName}</span></div>
          {item.updateKind && <UpdateKindBadge kind={item.updateKind} />}
        </div>
        {item.prerelease && <span className="text-[11px] text-accent-ink mb-2">{isTr ? 'Önizleme' : 'Preview'}</span>}
        <h2 lang={item.sourceOriginal ? item.originalLanguage || 'en' : language} className="font-heading text-[18px] font-bold leading-snug mb-5 tracking-tight">
          <button onClick={() => onSelectRelease(item)} className="break-words text-left hover:text-accent-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink rounded">{title}</button>
        </h2>
        <AnnouncementSections item={item} compact onOpenDetails={() => onSelectRelease(item)} />
        <div className="flex items-center justify-between gap-2 pt-4 mt-5 border-t border-edge/60 text-[11px] text-subtle">
          <time dateTime={item.publishedAt} className="inline-flex items-center gap-1.5"><Calendar className="w-3 h-3" />{formatDate(item.publishedAt, language)}</time>
          <button onClick={() => onSelectRelease(item)} aria-label={(isTr ? 'Duyuruyu incele: ' : 'View announcement: ') + title} className="inline-flex items-center gap-1 font-semibold text-accent-ink rounded hover:bg-accent-soft transition-colors px-2 py-1 -mr-2">{isTr ? 'İncele' : 'View'}<ArrowRight className="w-3 h-3" /></button>
        </div>
      </article>;
});
