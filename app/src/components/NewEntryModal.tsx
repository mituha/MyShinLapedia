import { useEffect, useState, type FormEvent } from 'react';
import {
  ENTRY_CATEGORIES,
  normalizeEntryId,
  type EntryCategory,
  type WorldDef,
} from '@schema';

interface NewEntryModalProps {
  open: boolean;
  initialId?: string;
  existingIds: ReadonlySet<string>;
  worlds: WorldDef[];
  defaultWorld?: string;
  onClose: () => void;
  onCreate: (params: {
    id: string;
    reading: string;
    category: EntryCategory;
    world?: string;
  }) => Promise<void>;
}

export function NewEntryModal({
  open,
  initialId = '',
  existingIds,
  worlds,
  defaultWorld,
  onClose,
  onCreate,
}: NewEntryModalProps) {
  const [idInput, setIdInput] = useState(initialId);
  const [reading, setReading] = useState('');
  const [category, setCategory] = useState<EntryCategory>('地名');
  const [world, setWorld] = useState<string>(defaultWorld ?? worlds[0]?.id ?? '');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setIdInput(initialId);
      setReading('');
      setCategory('地名');
      setWorld(defaultWorld ?? worlds[0]?.id ?? '');
      setError(null);
      setSubmitting(false);
    }
  }, [open, initialId, defaultWorld, worlds]);

  if (!open) return null;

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
              onChange={(e) => setCategory(e.target.value as EntryCategory)}
            >
              {ENTRY_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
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
                <option value="">（省略：既定世界）</option>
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
