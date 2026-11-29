import { UpdateKind } from '../../types/release';
import { useLanguage } from '../../context/LanguageContext';

export const UpdateKindBadge = ({ kind }: { kind: UpdateKind }) => {
  const { language } = useLanguage();
  const labels = {
    model: { tr: 'Yeni model', en: 'New model' },
    feature: { tr: 'Yeni özellik', en: 'New feature' },
    improvement: { tr: 'İyileştirme', en: 'Improvement' },
    api_update: { tr: 'API güncellemesi', en: 'API update' },
    pricing: { tr: 'Fiyat değişikliği', en: 'Pricing change' }
  };
  return <span className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold bg-accent-soft text-accent-ink border border-accent/30">{labels[kind][language]}</span>;
};
