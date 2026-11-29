import { useState } from 'react';
import { Bookmark, Play, Save, Trash2 } from 'lucide-react';
import { BenchmarkModel } from '../../types/benchmark';
import { useLanguage } from '../../context/LanguageContext';
import { SavedComparison } from '../../utils/localPreferences';
import { ComparisonModelFilter } from './ComparisonModelFilter';

interface ComparisonListsProps {
  models: BenchmarkModel[];
  selectableModels: BenchmarkModel[];
  lists: SavedComparison[];
  onSave: (list: SavedComparison) => void;
  onLoad: (ids: string[]) => void;
  onDelete: (id: string) => void;
}

export const ComparisonLists = ({ models, selectableModels, lists, onSave, onLoad, onDelete }: ComparisonListsProps) => {
  const { language } = useLanguage();
  const isTr = language === 'tr';
  const [name, setName] = useState('');
  const [error, setError] = useState(false);
  const [draftModels, setDraftModels] = useState<Set<string>>(() => new Set());
  const [filterVersion, setFilterVersion] = useState(0);
  const availableIds = new Set(models.map(model => model.id));
  const selectedIds = [...draftModels].filter(id => availableIds.has(id));
  const resetDraft = () => { setName(''); setError(false); setDraftModels(new Set()); setFilterVersion(previous => previous + 1); };
  const changeModels = (ids: Set<string>) => { setDraftModels(ids); onLoad([...ids]); };
  const action = 'inline-flex items-center gap-1.5 rounded-xl border border-edge px-3 py-2 text-xs font-semibold text-muted hover:bg-surface-hover hover:text-accent-ink disabled:cursor-default disabled:opacity-40';
  return <section aria-label={isTr ? 'Karşılaştırma listelerim' : 'My comparison lists'} className="mb-6 rounded-xl border border-edge bg-surface-raised p-4">
    <h3 className="mb-3 flex items-center gap-2 text-xs font-semibold text-foreground"><Bookmark className="h-3.5 w-3.5 text-accent-ink" />{isTr ? 'Karşılaştırma listelerim' : 'My comparison lists'}</h3>
    <form className="flex flex-wrap items-center gap-2" onSubmit={event => {
      event.preventDefault();
      const title = name.trim();
      if (!title || !selectedIds.length || lists.length >= 20) return;
      if (lists.some(list => list.name.toLocaleLowerCase(language) === title.toLocaleLowerCase(language))) {
        setError(true); return;
      }
      onSave({ id: globalThis.crypto?.randomUUID?.() || `comparison-${Date.now()}-${Math.random().toString(36).slice(2)}`, name: title, modelIds: selectedIds });
      resetDraft();
    }}>
      <input aria-label={isTr ? 'Liste adı' : 'List name'} value={name} maxLength={60} onChange={event => { setName(event.target.value); setError(false); }}
        placeholder={isTr ? 'Örn. Takip ettiğim modeller' : 'e.g. Models I follow'}
        className="min-w-0 flex-1 basis-52 rounded-xl border border-edge bg-surface px-3 py-2 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-accent-ink" />
      <button type="submit" disabled={!name.trim() || !selectedIds.length || lists.length >= 20} className={action}><Save className="h-3.5 w-3.5" />{isTr ? 'Seçimi kaydet' : 'Save selection'}</button>
    </form>
    <ComparisonModelFilter key={filterVersion} models={selectableModels} selected={draftModels}
      onToggle={id => {
        const next = new Set(draftModels);
        if (next.has(id)) next.delete(id); else next.add(id);
        changeModels(next);
      }} onClear={() => changeModels(new Set())} />
    {error && <p role="alert" className="mt-2 text-xs text-accent-ink">{isTr ? 'Bu isimde bir liste zaten var. Başka bir isim seçin.' : 'A list with this name already exists. Choose another name.'}</p>}
    <p className="mt-2 text-[11px] text-subtle">{lists.length >= 20 ? (isTr ? 'En fazla 20 liste kaydedebilirsiniz.' : 'You can save up to 20 lists.') : selectedIds.length
      ? (isTr ? `${selectedIds.length} seçili model bu listeye kaydedilecek.` : `${selectedIds.length} selected models will be saved to this list.`)
      : (isTr ? 'Yeni liste için modelleri yukarıdan seçin. İlk seçim önceki karşılaştırmanın yerini alır.' : 'Choose models above for a new list. The first selection replaces the previous comparison.')}</p>
    {!lists.length ? <p className="mt-4 text-xs text-muted">{isTr ? 'Henüz kaydedilmiş listeniz yok.' : 'No saved lists yet.'}</p>
      : <ul className="mt-4 space-y-2">{lists.map(list => {
        const ids = list.modelIds.filter(id => availableIds.has(id));
        return <li key={list.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-edge/70 p-3">
          <div className="min-w-0 flex-1 basis-32"><p className="break-words text-xs font-semibold text-foreground">{list.name}</p>
            <p className="mt-1 text-[11px] text-subtle">{isTr ? `${ids.length}/${list.modelIds.length} model mevcut` : `${ids.length}/${list.modelIds.length} models available`}</p></div>
          <div className="flex items-center gap-2">
            <button type="button" aria-label={(isTr ? 'Listeyi aç: ' : 'Load list: ') + list.name} disabled={!ids.length} onClick={() => { resetDraft(); onLoad(ids); }} className={action}><Play className="h-3 w-3" />{isTr ? 'Karşılaştır' : 'Compare'}</button>
            <button type="button" aria-label={(isTr ? 'Listeyi sil: ' : 'Delete list: ') + list.name} onClick={() => onDelete(list.id)} className="rounded-lg p-2 text-subtle hover:bg-surface-hover hover:text-accent-ink"><Trash2 className="h-3.5 w-3.5" /></button>
          </div>
        </li>;
      })}</ul>}
  </section>;
};
