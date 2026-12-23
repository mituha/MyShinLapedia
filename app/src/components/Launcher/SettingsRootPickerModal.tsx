import React, { useEffect, useState, type FormEvent } from 'react';
import { FolderOpen, FolderPlus } from 'lucide-react';
import { useProject } from '../../contexts/ProjectContext';
import { extractProjectFolderName } from '../../core/recent-projects';

export const SettingsRootPickerModal: React.FC = () => {
  const {
    pendingDiscovery,
    cancelDiscovery,
    selectSettingsRootCandidate,
    initSettingsFolderInWorkspace,
  } = useProject();

  const [createMode, setCreateMode] = useState<'subfolder' | 'standalone'>('subfolder');
  const [folderName, setFolderName] = useState('shinlapedia');
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!pendingDiscovery) return;
    setTitle(extractProjectFolderName(pendingDiscovery.workspacePath));
    setFolderName('shinlapedia');
    setCreateMode('subfolder');
    setError(null);
    setSubmitting(false);
  }, [pendingDiscovery]);

  if (!pendingDiscovery) return null;

  const hasCandidates = pendingDiscovery.candidates.length > 0;

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError('世界のタイトルを入力してください。');
      return;
    }
    if (createMode === 'subfolder' && !folderName.trim()) {
      setError('作成する設定フォルダー名を入力してください。');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await initSettingsFolderInWorkspace(
        createMode === 'subfolder' ? folderName.trim() : null,
        trimmedTitle,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSubmitting(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      style={{ zIndex: 1300 }}
      onClick={cancelDiscovery}
      role="dialog"
      aria-modal="true"
      aria-label="設定フォルダーの選択・作成"
    >
      <div className="modal-card" style={{ width: 'min(540px, 94vw)' }} onClick={(e) => e.stopPropagation()}>
        <h2 className="modal-title">
          {hasCandidates ? '設定フォルダー（shinlapedia.yaml）を選択' : '設定フォルダーを新規作成'}
        </h2>
        <p style={{ margin: '0 0 0.85rem', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
          対象フォルダー: <code style={{ fontFamily: 'var(--font-mono)' }}>{pendingDiscovery.workspacePath}</code>
        </p>

        {hasCandidates && (
          <div style={{ marginBottom: '1rem' }}>
            <p style={{ margin: '0 0 0.5rem', fontSize: '0.84rem' }}>
              複数の管理フォルダー（<code>shinlapedia.yaml</code>）が見つかりました。使用する設定ルートを選択してください（選択結果はアプリ設定へ保存されます）。
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
              {pendingDiscovery.candidates.map((cand) => (
                <button
                  key={cand.settingsRootPath}
                  type="button"
                  className="btn"
                  style={{ justifyContent: 'flex-start', padding: '0.55rem 0.75rem' }}
                  disabled={submitting}
                  onClick={async () => {
                    setSubmitting(true);
                    try {
                      await selectSettingsRootCandidate(cand.settingsRootPath);
                    } catch (err) {
                      setError(err instanceof Error ? err.message : String(err));
                      setSubmitting(false);
                    }
                  }}
                >
                  <FolderOpen size={15} />
                  <span style={{ fontWeight: 600 }}>
                    {cand.relativePath || '（ルート直下）'}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {!hasCandidates && (
          <form onSubmit={handleCreate}>
            <p style={{ margin: '0 0 0.85rem', fontSize: '0.84rem' }}>
              このフォルダー配下に <code>shinlapedia.yaml</code> が見つかりませんでした。設定フォルダーを新しく作成しますか？
            </p>

            <div className="form-field">
              <label>配置形態</label>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={`btn ${createMode === 'subfolder' ? 'btn-primary' : ''}`}
                  onClick={() => setCreateMode('subfolder')}
                >
                  小説と併用（子フォルダーに作成）
                </button>
                <button
                  type="button"
                  className={`btn ${createMode === 'standalone' ? 'btn-primary' : ''}`}
                  onClick={() => setCreateMode('standalone')}
                >
                  単独形態（このフォルダー直下に作成）
                </button>
              </div>
            </div>

            {createMode === 'subfolder' && (
              <div className="form-field">
                <label htmlFor="init-settings-folder-name">設定フォルダー名（任意名可）</label>
                <input
                  id="init-settings-folder-name"
                  type="text"
                  className="modal-input"
                  value={folderName}
                  onChange={(e) => setFolderName(e.target.value)}
                  placeholder="例: shinlapedia / settings / world"
                />
              </div>
            )}

            <div className="form-field">
              <label htmlFor="init-settings-title">世界プロジェクトのタイトル</label>
              <input
                id="init-settings-title"
                type="text"
                className="modal-input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="例: アルカディア戦記"
              />
            </div>

            {error && <div className="error-banner">{error}</div>}

            <div className="modal-actions">
              <button type="button" className="btn" onClick={cancelDiscovery} disabled={submitting}>
                キャンセル
              </button>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                <FolderPlus size={14} />
                {submitting ? '作成中...' : '設定フォルダーを作成して開く'}
              </button>
            </div>
          </form>
        )}

        {hasCandidates && (
          <>
            {error && <div className="error-banner">{error}</div>}
            <div className="modal-actions">
              <button type="button" className="btn" onClick={cancelDiscovery} disabled={submitting}>
                キャンセル
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
