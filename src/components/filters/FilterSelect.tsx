import { useEffect, useId, useRef, useState, KeyboardEvent } from 'react';
import { Check, ChevronDown, SlidersHorizontal } from 'lucide-react';
import { searchText } from '../../../shared/search-text.mjs';

interface FilterSelectProps {
  options: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
  label: string;
  menuLabel: string;
  className?: string;
}

export const FilterSelect = ({ options, value, onChange, label, menuLabel, className = '' }: FilterSelectProps) => {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef({ text: '', time: 0 });
  const id = useId();
  const selectedIndex = Math.max(0, options.findIndex(option => option.value === value));
  const active = Math.min(activeIndex, options.length - 1);

  useEffect(() => {
    if (!open) return;
    listRef.current?.focus();
    const closeOutside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const focusOutside = (event: FocusEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('focusin', focusOutside);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('focusin', focusOutside);
    };
  }, [open]);

  useEffect(() => {
    if (open) listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  const show = () => { setActiveIndex(selectedIndex); searchRef.current.text = ''; setOpen(true); };
  const choose = (index: number) => {
    onChange(options[index].value);
    setOpen(false);
    buttonRef.current?.focus();
  };
  const handleKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (['ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter', ' ', 'Escape'].includes(event.key)) event.preventDefault();
    if (event.key === 'ArrowDown') setActiveIndex((active + 1) % options.length);
    else if (event.key === 'ArrowUp') setActiveIndex((active - 1 + options.length) % options.length);
    else if (event.key === 'Home') setActiveIndex(0);
    else if (event.key === 'End') setActiveIndex(options.length - 1);
    else if (event.key === 'Enter' || event.key === ' ') choose(active);
    else if (event.key === 'Escape') { setOpen(false); buttonRef.current?.focus(); }
    // Tab follows normal focus order; focusin closes the menu at an outside target.
    else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const now = Date.now();
      searchRef.current.text = (now - searchRef.current.time < 700 ? searchRef.current.text : '') + event.key;
      searchRef.current.time = now;
      const index = options.findIndex(option => searchText(option.label).startsWith(searchText(searchRef.current.text)));
      if (index >= 0) setActiveIndex(index);
    }
  };

  return <div ref={rootRef} className={'relative ' + className}>
    <button ref={buttonRef} type="button" aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? id : undefined}
      aria-label={label + ': ' + options[selectedIndex].label}
      onClick={() => open ? setOpen(false) : show()}
      onKeyDown={event => { if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); show(); } }}
      className={'inline-flex items-center gap-2 rounded-xl border px-3 py-2.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink ' +
        (open ? 'border-accent-ink/70 bg-accent-soft text-accent-ink' : 'border-edge/80 bg-surface/90 text-muted hover:border-accent-ink/70 hover:bg-surface-hover')}>
      <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-accent-ink" />
      <span className="max-w-44 truncate font-medium">{options[selectedIndex].label}</span>
      <ChevronDown className={'h-3.5 w-3.5 shrink-0 transition-transform motion-reduce:transition-none ' + (open ? 'rotate-180' : '')} />
    </button>
    {open && <div className="absolute left-0 sm:left-auto sm:right-0 top-full z-30 mt-2 w-64 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-edge bg-surface-raised shadow-xl shadow-black/20">
      <div className="border-b border-edge/70 px-3.5 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-subtle">{menuLabel}</div>
      <div ref={listRef} id={id} role="listbox" tabIndex={0} aria-label={label}
        aria-activedescendant={`${id}-${active}`} onKeyDown={handleKeys}
        className="max-h-64 overflow-y-auto overscroll-contain p-1.5 outline-none">
        {options.map((option, index) => <div key={option.value} id={`${id}-${index}`} role="option" aria-selected={value === option.value} data-index={index}
          onPointerMove={() => setActiveIndex(index)} onClick={() => choose(index)}
          className={'flex cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-xs transition-colors ' +
            (active === index ? 'bg-accent-soft text-accent-ink' : value === option.value ? 'text-accent-ink' : 'text-muted hover:bg-surface-hover')}>
          <span className="break-words font-medium">{option.label}</span>
          {value === option.value && <Check aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />}
        </div>)}
      </div>
    </div>}
  </div>;
};
