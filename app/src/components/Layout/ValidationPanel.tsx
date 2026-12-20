import React from 'react';
import type { ProjectValidationResult } from '@schema';

interface ValidationPanelProps {
  validation: ProjectValidationResult | null;
  onNavigateEntry: (entryId: string) => void;
  onCreateMissingEntry: (targetId: string) => void;
}

export const ValidationPanel: React.FC<ValidationPanelProps> = ({
  validation,
  onNavigateEntry,
  onCreateMissingEntry,
}) => {
  if (!validation) {
    return (
      <div style={{ padding: '1rem', fontSize: '0.84rem', color: 'var(--text-muted)' }}>
        プロジェクトを開くと検証レポートが表示されます。
      </div>
    );
  }

  return (
    <div className="validation-panel-body">
      <div className="validation-summary-bar">
        項目 {validation.stats.entryCount} ／ イベント {validation.stats.eventCount} ／ ルール{' '}
        {validation.stats.rulesetCount} ／ 内部リンク {validation.stats.totalLinks}
      </div>

      <section className="validation-section">
        <h3 className="validation-heading">エラー ({validation.errors.length})</h3>
        {validation.errors.length === 0 ? (
          <p className="validation-empty ok">エラーはありません。</p>
        ) : (
          <div className="validation-list">
            {validation.errors.map((issue, idx) => (
              <div key={idx} className="issue-card error">
                <div className="issue-head">
                  <span>{issue.file ?? issue.code}</span>
                  {issue.entryId && (
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => onNavigateEntry(issue.entryId!)}
                    >
                      開く
                    </button>
                  )}
                </div>
                <div>{issue.message}</div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="validation-section">
        <h3 className="validation-heading">警告 ({validation.warnings.length})</h3>
        {validation.warnings.length === 0 ? (
          <p className="validation-empty">警告はありません。</p>
        ) : (
          <div className="validation-list">
            {validation.warnings.map((issue, idx) => (
              <div key={idx} className="issue-card warning">
                <div className="issue-head">
                  <span>{issue.file ?? issue.code}</span>
                  {issue.entryId && (
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => onNavigateEntry(issue.entryId!)}
                    >
                      開く
                    </button>
                  )}
                </div>
                <div>{issue.message}</div>
              </div>
            ))}
          </div>
        )}
      </section>

      {validation.infos.length > 0 && (
        <section className="validation-section">
          <h3 className="validation-heading">情報 ({validation.infos.length})</h3>
          <div className="validation-list">
            {validation.infos.map((issue, idx) => (
              <div key={idx} className="issue-card info">
                <div className="issue-head">{issue.file ?? issue.code}</div>
                <div>{issue.message}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="validation-section">
        <h3 className="validation-heading">未作成リンク ({validation.missingLinks.length})</h3>
        {validation.missingLinks.length === 0 ? (
          <p className="validation-empty">未作成リンクはありません。</p>
        ) : (
          <div className="missing-links-wrap">
            {validation.missingLinks.map((target) => (
              <button
                key={target}
                type="button"
                className="btn"
                onClick={() => onCreateMissingEntry(target)}
                title={`「${target}」を新規作成`}
              >
                ＋ {target}
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
