import { useEffect, useState, type FormEvent } from 'react';
import {
  ENTRY_CATEGORIES,
  getNovelaidTagsForCategory,
  normalizeEntryId,
  normalizeRelativePath,
  resolveTargetFolderForCategory,
  type EntryCategory,
  type FolderConfig,
  type RootShinlapediaConfig,
  type WorldDef,
} from '@schema';

export interface NovelSourceDraft {
  path: string;
  excerpt?: string;
}

interface NewEntryModalProps {
  open: boolean;
  initialId?: string;
  initialNovelSource?: NovelSourceDraft | null;
  existingIds: ReadonlySet<string>;
  worlds: WorldDef[];
  defaultWorld?: string;
  rootConfig?: RootShinlapediaConfig | null;
  folderConfigs: ReadonlyMap<string, FolderConfig>;
  onClose: () => void;
  onCreate: (params: {
    id: string;
    reading: string;
    category: EntryCategory;
    world?: string;
    folderDir: string;
    novelSource?: NovelSourceDraft;
  }) => Promise<void>;
}

export function NewEntryModal({
  open,
  initialId = '',
  initialNovelSource = null,
  existingIds,
  worlds,
  defaultWorld,
  rootConfig,
  folderConfigs,
  onClose,
  onCreate,
}: NewEntryModalProps) {
  const [idInput, setIdInput] = useState(initialId);
  const [reading, setReading] = useState('');
  const [category, setCategory] = useState<EntryCategory>('地名');
  const [world, setWorld] = useState<string>(defaultWorld ?? worlds[0]?.id ?? '');
  const [folderDir, setFolderDir] = useState<string>('');
  const [folderTouched, setFolderTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      const initCat: EntryCategory = '地名';
      setIdInput(initialId);
      setReading('');
      setCategory(initCat);
      setWorld(defaultWorld ?? worlds[0]?.id ?? '');
      setFolderDir(resolveTargetFolderForCategory(initCat, rootConfig, folderConfigs));
      setFolderTouched(false);
      setError(null);
      setSubmitting(false);
    }
  }, [open, initialId, defaultWorld, worlds, rootConfig, folderConfigs]);

  const handleCategoryChange = (nextCategory: EntryCategory) => {
    setCategory(nextCategory);
    if (!folderTouched) {
      setFolderDir(resolveTargetFolderForCategory(nextCategory, rootConfig, folderConfigs));
    }
  };

  if (!open) return null;

  const compatTags = getNovelaidTagsForCategory(category);
  const normalizedPreviewId = normalizeEntryId(idInput || '項目名');
  const normDir = normalizeRelativePath(folderDir);
  const previewPath = normDir ? `${normDir}/${normalizedPreviewId}.md` : `${normalizedPreviewId}.md`;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const normalized = normalizeEntryId(idInput);
    if (!normalized) {
      setError('見出し語（ID）を入力してください。');
      return;
    }
    if (existingIds.has(normalized)) {
      setError(`「${normalized}」はすでに存在します。`);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onCreate({
        id: normalized,
        reading: reading.trim(),
        category,
        world: world || undefined,
        folderDir: normalizeRelativePath(folderDir),
        novelSource: initialNovelSource ?? undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <h2 className="modal-title">新規項目を作成</h2>
        <form onSubmit={handleSubmit}>
          {initialNovelSource && (
            <div
              style={{
                marginBottom: '0.75rem',
                padding: '0.5rem 0.7rem',
                borderRadius: '6px',
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border-color)',
                fontSize: '0.78rem',
              }}
            >
              <div>
                <strong>小説出典:</strong> <code>{initialNovelSource.path}</code>
              </div>
              <div style={{ color: 'var(--text-muted)' }}>
                未公開ドラフト（<code>publishable: false</code>）として設定フォルダーへ作成します。
              </div>
            </div>
          )}

          <div className="form-field">
            <label htmlFor="new-entry-id">見出し語・ID（ファイル名になります）</label>
            <input
              id="new-entry-id"
              type="text"
              className="modal-input"
              placeholder="例: 魔導評議会"
              value={idInput}
              onChange={(e) => setIdInput(e.target.value)}
              autoFocus
            />
          </div>

          <div className="form-field">
            <label htmlFor="new-entry-reading">読み（ひらがな・任意）</label>
            <input
              id="new-entry-reading"
              type="text"
              className="modal-input"
              placeholder="例: まどうひょうぎかい"
              value={reading}
              onChange={(e) => setReading(e.target.value)}
            />
          </div>

          <div className="form-field">
            <label htmlFor="new-entry-category">カテゴリ</label>
            <select
              id="new-entry-category"
              className="modal-input"
              value={category}
              onChange={(e) => handleCategoryChange(e.target.value as EntryCategory)}
            >
              {ENTRY_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="form-field">
            <label htmlFor="new-entry-folder">格納先フォルダー（空欄でルート直下）</label>
            <input
              id="new-entry-folder"
              type="text"
              className="modal-input"
              placeholder="例: 地名 / 人物"
              value={folderDir}
              onChange={(e) => {
                setFolderDir(e.target.value);
                setFolderTouched(true);
              }}
            />
            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
              保存先: <code>{previewPath}</code>
              {compatTags.length > 0 && ` ／ novelaide互換タグ: ${compatTags.join(', ')}`}
            </div>
          </div>

          {worlds.length > 0 && (
            <div className="form-field">
              <label htmlFor="new-entry-world">世界</label>
              <select
                id="new-entry-world"
                className="modal-input"
                value={world}
                onChange={(e) => setWorld(e.target.value)}
              >
                <option value="">（省略：既定世界またはフォルダー継承）</option>
                {worlds.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({w.id})
                  </option>
                ))}
              </select>
            </div>
          )}

          {error && <div className="error-banner">{error}</div>}

          <div className="modal-actions">
            <button type="button" className="btn" onClick={onClose} disabled={submitting}>
              キャンセル
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? '作成中...' : '作成して編集へ'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
