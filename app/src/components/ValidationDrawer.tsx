import { X } from 'lucide-react';
import type { ProjectValidationResult } from '@schema';

interface ValidationDrawerProps {
  open: boolean;
  validation: ProjectValidationResult | null;
  onClose: () => void;
  onNavigateEntry: (entryId: string) => void;
  onCreateMissingEntry: (targetId: string) => void;
}

export function ValidationDrawer({
  open,
  validation,
  onClose,
  onNavigateEntry,
  onCreateMissingEntry,
}: ValidationDrawerProps) {
  if (!open || !validation) return null;

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside className="drawer-panel" onClick={(e) => e.stopPropagation()} aria-label="検証レポート">
        <div className="drawer-header">
          <strong>プロジェクト検証レポート</strong>
          <button type="button" className="btn btn-ghost" onClick={onClose} aria-label="閉じる">
            <X size={16} />
          </button>
        </div>

        <div className="drawer-body">
          <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
            項目 {validation.stats.entryCount} 件 ／ イベント {validation.stats.eventCount} 件 ／
            ルールセット {validation.stats.rulesetCount} 件 ／ 内部リンク延べ{' '}
            {validation.stats.totalLinks} 件
          </div>

          <section>
            <h3 style={{ margin: '0 0 0.5rem', fontSize: '0.9rem' }}>
              エラー ({validation.errors.length})
            </h3>
            {validation.errors.length === 0 ? (
              <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--accent-emerald)' }}>
                エラーはありません。
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                {validation.errors.map((issue, idx) => (
                  <div key={idx} className="issue-card error">
                    <div style={{ fontWeight: 600 }}>
                      {issue.file ?? issue.code}
                      {issue.entryId && (
                        <>
                          {' '}
                          —{' '}
                          <button
                            type="button"
                            className="link-btn"
                            onClick={() => {
                              onNavigateEntry(issue.entryId!);
                              onClose();
                            }}
                          >
                            {issue.entryId}を開く
                          </button>
                        </>
                      )}
                    </div>
                    <div>{issue.message}</div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section>
            <h3 style={{ margin: '0 0 0.5rem', fontSize: '0.9rem' }}>
              警告 ({validation.warnings.length})
            </h3>
            {validation.warnings.length === 0 ? (
              <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                警告はありません。
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                {validation.warnings.map((issue, idx) => (
                  <div key={idx} className="issue-card warning">
                    <div style={{ fontWeight: 600 }}>
                      {issue.file ?? issue.code}
                      {issue.entryId && (
                        <>
                          {' '}
                          —{' '}
                          <button
                            type="button"
                            className="link-btn"
                            onClick={() => {
                              onNavigateEntry(issue.entryId!);
                              onClose();
                            }}
                          >
                            {issue.entryId}を開く
                          </button>
                        </>
                      )}
                    </div>
                    <div>{issue.message}</div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {validation.infos.length > 0 && (
            <section>
              <h3 style={{ margin: '0 0 0.5rem', fontSize: '0.9rem' }}>
                情報 ({validation.infos.length})
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                {validation.infos.map((issue, idx) => (
                  <div key={idx} className="issue-card info">
                    <div style={{ fontWeight: 600 }}>{issue.file ?? issue.code}</div>
                    <div>{issue.message}</div>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section>
            <h3 style={{ margin: '0 0 0.5rem', fontSize: '0.9rem' }}>
              未作成リンク ({validation.missingLinks.length})
            </h3>
            {validation.missingLinks.length === 0 ? (
              <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                未作成リンクはありません。
              </p>
            ) : (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                {validation.missingLinks.map((target) => (
                  <button
                    key={target}
                    type="button"
                    className="btn"
                    onClick={() => {
                      onCreateMissingEntry(target);
                      onClose();
                    }}
                    title={`「${target}」を新規作成`}
                  >
                    ＋ {target}
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      </aside>
    </div>
  );
}
