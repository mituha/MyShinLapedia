import { useMemo, useState } from 'react';
import { Folder, FolderTree, List, Plus, Search } from 'lucide-react';
import {
  CANON_STATUSES,
  CANON_STATUS_LABELS,
  ENTRY_CATEGORIES,
  type CanonStatus,
  type EntryCategory,
  type FolderConfig,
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
  folderConfigs: ReadonlyMap<string, FolderConfig>;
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
  folderConfigs,
  onFilterChange,
  onSelectEntry,
  onOpenNewEntry,
}: EntrySidebarProps) {
  const [groupByFolder, setGroupByFolder] = useState(true);

  const groupedFolders = useMemo(() => {
    if (!groupByFolder) return [];
    const groups = new Map<string, LoadedEntry[]>();
    for (const entry of entries) {
      const key = entry.folderPath;
      const list = groups.get(key) ?? [];
      list.push(entry);
      groups.set(key, list);
    }

    return Array.from(groups.entries())
      .map(([dir, items]) => {
        const cfg = folderConfigs.get(dir);
        return {
          dir,
          label: cfg?.label ?? (dir || '（ルート直下）'),
          order: cfg?.order ?? (dir ? 999 : 0),
          items,
        };
      })
      .sort((a, b) => a.order - b.order || a.label.localeCompare(b.label, 'ja'));
  }, [entries, folderConfigs, groupByFolder]);

  const renderEntryButton = (entry: LoadedEntry) => {
    const fm = entry.frontmatter;
    const isSelected = entry.id === selectedEntryId;
    const isDirty = entry.id === dirtyEntryId;
    const canonStatus = fm?.canon?.status;
    return (
      <button
        key={entry.relativePath}
        type="button"
        className={`entry-list-item ${isSelected ? 'selected' : ''}`}
        onClick={() => onSelectEntry(entry.id)}
        title={entry.relativePath}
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
          {entry.rubyAnalysis.primaryReading && (
            <span>{entry.rubyAnalysis.primaryReading}</span>
          )}
        </div>
      </button>
    );
  };

  return (
    <div className="sidebar-inner">
      <div className="sidebar-top">
        <div className="sidebar-actions-row">
          <button
            type="button"
            className="btn btn-primary"
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={onOpenNewEntry}
          >
            <Plus size={15} />
            新規項目を作成
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => setGroupByFolder((prev) => !prev)}
            title={groupByFolder ? 'フラット一覧に切替' : 'フォルダー階層表示に切替'}
            aria-label="表示形式切替"
          >
            {groupByFolder ? <FolderTree size={14} /> : <List size={14} />}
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
          <span>{groupByFolder ? '階層表示' : 'フラット'}</span>
        </div>
      </div>

      <div className="entry-list">
        {entries.length === 0 ? (
          <div style={{ padding: '1rem', fontSize: '0.84rem', color: 'var(--text-muted)' }}>
            条件に一致する項目がありません。
          </div>
        ) : groupByFolder ? (
          groupedFolders.map((group) => (
            <div key={group.dir || '__root__'} className="folder-group">
              <div className="folder-group-header" title={group.dir || '設定ルート直下'}>
                <Folder size={13} />
                <span className="folder-group-label">{group.label}</span>
                <span className="folder-group-count">{group.items.length}</span>
              </div>
              <div className="folder-group-items">{group.items.map(renderEntryButton)}</div>
            </div>
          ))
        ) : (
          entries.map(renderEntryButton)
        )}
      </div>
    </div>
  );
}
