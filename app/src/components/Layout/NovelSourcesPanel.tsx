import React, { useEffect, useMemo, useState } from 'react';
import { FileText, Plus, RefreshCw, Search } from 'lucide-react';
import { useProject } from '../../contexts/ProjectContext';
import type { NovelSourceItem } from '../../core/types';

interface NovelSourcesPanelProps {
  onCreateEntryFromNovel: (params: {
    sourcePath: string;
    excerpt?: string;
    suggestedId?: string;
  }) => void;
}

export const NovelSourcesPanel: React.FC<NovelSourcesPanelProps> = ({
  onCreateEntryFromNovel,
}) => {
  const { project, listNovelSources, readNovelSource } = useProject();
  const [sources, setSources] = useState<NovelSourceItem[]>([]);
  const [query, setQuery] = useState('');
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [content, setContent] = useState<string>('');
  const [loadingList, setLoadingList] = useState(false);
  const [loadingContent, setLoadingContent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadList = async () => {
    setLoadingList(true);
    setError(null);
    try {
      const items = await listNovelSources();
      setSources(items);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    void loadList();
    setSelectedPath(null);
    setContent('');
  }, [project?.workspaceRoot, project?.settingsRoot]);

  const handleSelectFile = async (relPath: string) => {
    setSelectedPath(relPath);
    setLoadingContent(true);
    setError(null);
    try {
      const text = await readNovelSource(relPath);
      setContent(text);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setContent('');
    } finally {
      setLoadingContent(false);
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sources;
    return sources.filter((s) => s.relativePath.toLowerCase().includes(q));
  }, [query, sources]);

  const handleCreateFromCurrent = () => {
    if (!selectedPath) return;
    const selection = window.getSelection()?.toString().trim() ?? '';
    const shortSuggested =
      selection && selection.length <= 24 && !selection.includes('\n') ? selection : '';
    onCreateEntryFromNovel({
      sourcePath: selectedPath,
      excerpt: selection || content.slice(0, 160).trim(),
      suggestedId: shortSuggested,
    });
  };

  return (
    <div className="novel-panel-body">
      <div className="sidebar-top">
        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', lineHeight: 1.45 }}>
          小説本文エリアは<strong>読み取り専用</strong>です。原稿を参照し、出典付きで設定フォルダーへ項目を作成できます。
        </div>
        <div style={{ display: 'flex', gap: '0.35rem' }}>
          <div className="search-input-wrap" style={{ flex: 1 }}>
            <Search size={14} />
            <input
              type="search"
              className="search-input"
              placeholder="原稿ファイル名で絞り込み..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <button
            type="button"
            className="btn"
            onClick={() => void loadList()}
            disabled={loadingList}
            title="原稿一覧を再読み込み"
          >
            <RefreshCw size={14} />
          </button>
        </div>
      </div>

      {error && (
        <div className="error-banner" style={{ margin: '0.5rem' }}>
          {error}
        </div>
      )}

      <div className="novel-source-list">
        {filtered.length === 0 ? (
          <div style={{ padding: '0.75rem', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            {loadingList ? '読み込み中...' : '参照可能な小説原稿（.md / .txt）がありません。'}
          </div>
        ) : (
          filtered.map((item) => (
            <button
              key={item.relativePath}
              type="button"
              className={`entry-list-item ${selectedPath === item.relativePath ? 'selected' : ''}`}
              onClick={() => void handleSelectFile(item.relativePath)}
            >
              <div className="entry-list-head">
                <span className="entry-list-lemma" style={{ fontSize: '0.84rem', fontFamily: 'var(--font-sans)' }}>
                  <FileText size={12} style={{ verticalAlign: '-1px', marginRight: '0.3rem' }} />
                  {item.fileName}
                </span>
              </div>
              <div className="entry-list-sub">{item.relativePath}</div>
            </button>
          ))
        )}
      </div>

      {selectedPath && (
        <div className="novel-preview-box">
          <div className="novel-preview-header">
            <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {selectedPath}（読み取り専用）
            </span>
            <button
              type="button"
              className="btn btn-primary"
              style={{ padding: '0.24rem 0.55rem', fontSize: '0.75rem' }}
              onClick={handleCreateFromCurrent}
            >
              <Plus size={13} />
              項目を作成
            </button>
          </div>
          <pre className="novel-preview-content">
            {loadingContent ? '読み込み中...' : content}
          </pre>
        </div>
      )}
    </div>
  );
};
