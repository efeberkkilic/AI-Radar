import { Sun, Moon, Languages } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { useLanguage } from '../../context/LanguageContext';

export const Header = ({ onHome }: { onHome?: () => void }) => {
  const { theme, toggleTheme } = useTheme();
  const { language, toggleLanguage } = useLanguage();
  const isTr = language === 'tr';
  const languageLabel = isTr ? 'İngilizceye geç' : 'Switch to Turkish';
  const themeLabel = isTr ? (theme === 'dark' ? 'Açık temaya geç' : 'Koyu temaya geç') : (theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
  const actionClass = 'inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-edge/70 bg-surface-raised/65 text-[11px] font-medium text-muted shadow-sm shadow-canvas/15 transition-[background-color,border-color,color,box-shadow] duration-200 hover:border-accent-ink/45 hover:bg-accent-soft/70 hover:text-accent-ink active:bg-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink motion-reduce:transition-none sm:h-11';

  return <header className="sticky top-0 z-40 w-full px-3 py-2 sm:px-6 sm:py-3 lg:px-8">
    <nav aria-label={isTr ? 'Ana gezinme' : 'Main navigation'} className="radar-nav relative mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 rounded-2xl border border-edge/70 px-3 sm:px-5">
      <a href="#top" onClick={onHome} className="group inline-flex min-w-0 items-center gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink" aria-label={isTr ? 'AI-Radar ana sayfa' : 'AI-Radar home'}>
        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-accent-ink/25 bg-canvas/70 transition-colors group-hover:border-accent-ink/60 sm:h-11 sm:w-11">
          <img src={import.meta.env.BASE_URL + 'brand/radar.svg'} alt="" aria-hidden="true" width="36" height="36" />
        </span>
        <span className="min-w-0">
          <span className="block truncate font-heading text-lg font-bold leading-tight tracking-tight text-foreground sm:text-xl">AI<span className="text-accent-ink">-Radar</span></span>
          <span className="mt-0.5 hidden truncate text-[10px] font-medium tracking-wide text-subtle sm:block">{isTr ? 'Model Güncellemeleri' : 'Model Updates'}</span>
        </span>
      </a>
      <div className="inline-flex shrink-0 items-center gap-2 sm:gap-3">
        <button type="button" onClick={toggleLanguage} className={actionClass + ' w-16 sm:w-[72px]'} title={languageLabel} aria-label={languageLabel}>
          <Languages className="h-3.5 w-3.5 text-accent-ink" aria-hidden="true" /><span>{language.toUpperCase()}</span>
        </button>
        <button type="button" onClick={toggleTheme} className={actionClass + ' w-10 sm:w-11'} title={themeLabel} aria-label={themeLabel}>
          {theme === 'dark' ? <Moon className="h-3.5 w-3.5 text-accent-ink" aria-hidden="true" /> : <Sun className="h-3.5 w-3.5 text-accent-ink" aria-hidden="true" />}
        </button>
      </div>
    </nav>
  </header>;
};
