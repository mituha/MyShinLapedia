import { Plus, Search } from 'lucide-react';
import {
  CANON_STATUSES,
  CANON_STATUS_LABELS,
  ENTRY_CATEGORIES,
  type CanonStatus,
  type EntryCategory,
  type WorldDef,
} from '@schema';
import type { EntryFilterOptions } from '../core/entry-service';
import type { LoadedEntry } from '../core/types';

interface EntrySidebarProps {
  entries: LoadedEntry[];
  totalCount: number;
  selectedEntryId: string | null;
  dirtyEntryId: string | null;
  filter: EntryFilterOptions;
  worlds: WorldDef[];
  onFilterChange: (next: EntryFilterOptions) => void;
  onSelectEntry: (entryId: string) => void;
  onOpenNewEntry: () => void;
}

export function EntrySidebar({
  entries,
  totalCount,
  selectedEntryId,
  dirtyEntryId,
  filter,
  worlds,
  onFilterChange,
  onSelectEntry,
  onOpenNewEntry,
}: EntrySidebarProps) {
  return (
    <aside className="sidebar" aria-label="項目一覧">
      <div className="sidebar-top">
        <div className="sidebar-actions-row">
          <button
            type="button"
            className="btn btn-primary"
            style={{ width: '100%', justifyContent: 'center' }}
            onClick={onOpenNewEntry}
          >
            <Plus size={15} />
            新規項目を作成
          </button>
        </div>

        <div className="search-input-wrap">
          <Search size={14} />
          <input
            type="search"
            className="search-input"
            placeholder="見出し語・読み・タグ・本文を検索..."
            value={filter.query}
            onChange={(e) => onFilterChange({ ...filter, query: e.target.value })}
          />
        </div>

        <div className="filter-grid">
          <select
            className="filter-select"
            aria-label="カテゴリフィルタ"
            value={filter.category}
            onChange={(e) =>
              onFilterChange({
                ...filter,
                category: e.target.value as EntryCategory | 'ALL',
              })
            }
          >
            <option value="ALL">全カテゴリ</option>
            {ENTRY_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <select
            className="filter-select"
            aria-label="確度フィルタ"
            value={filter.canonStatus}
            onChange={(e) =>
              onFilterChange({
                ...filter,
                canonStatus: e.target.value as CanonStatus | 'ALL',
              })
            }
          >
            <option value="ALL">全ステータス</option>
            {CANON_STATUSES.map((st) => (
              <option key={st} value={st}>
                {CANON_STATUS_LABELS[st]}
              </option>
            ))}
          </select>
        </div>

        {worlds.length > 1 && (
          <select
            className="filter-select"
            aria-label="世界フィルタ"
            value={filter.world}
            onChange={(e) => onFilterChange({ ...filter, world: e.target.value })}
          >
            <option value="ALL">すべての世界</option>
            {worlds.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name} ({w.id})
              </option>
            ))}
          </select>
        )}

        <div className="sidebar-count">
          <span>
            表示: {entries.length} / {totalCount} 件
          </span>
        </div>
      </div>

      <div className="entry-list">
        {entries.length === 0 ? (
          <div style={{ padding: '1rem', fontSize: '0.84rem', color: 'var(--text-muted)' }}>
            条件に一致する項目がありません。
          </div>
        ) : (
          entries.map((entry) => {
            const fm = entry.frontmatter;
            const isSelected = entry.id === selectedEntryId;
            const isDirty = entry.id === dirtyEntryId;
            const canonStatus = fm?.canon?.status;
            return (
              <button
                key={entry.fileName}
                type="button"
                className={`entry-list-item ${isSelected ? 'selected' : ''}`}
                onClick={() => onSelectEntry(entry.id)}
              >
                <div className="entry-list-head">
                  <span className="entry-list-lemma">
                    {entry.lemma}
                    {isDirty ? ' *' : ''}
                  </span>
                  {entry.errors.length > 0 && <span className="mini-tag err">要修正</span>}
                </div>
                <div className="entry-list-sub">
                  {fm?.category && <span className="mini-tag">{fm.category}</span>}
                  {canonStatus && (
                    <span className={`mini-tag ${canonStatus}`}>
                      {CANON_STATUS_LABELS[canonStatus]}
                    </span>
                  )}
                  {fm?.reading && <span>{fm.reading}</span>}
                </div>
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
}
