import { useEffect, useMemo } from 'react';
import { Columns2, Eye, FileCode2, RotateCcw, Save } from 'lucide-react';
import { analyzeEntryRubyTs, type FolderConfig, type RootShinlapediaConfig } from '@schema';
import { useSettings } from '../contexts/SettingsContext';
import { validateSingleEntryMarkdown } from '../core/entry-service';
import type { EffectiveTheme } from '../core/settings/types';
import type { LoadedEntry } from '../core/types';
import { EntryViewer } from './EntryViewer';

export type EditorViewMode = 'view' | 'split' | 'edit';

interface EntryWorkspaceProps {
  entry: LoadedEntry;
  allEntries: LoadedEntry[];
  worldConfig: RootShinlapediaConfig | null;
  folderConfigs: ReadonlyMap<string, FolderConfig>;
  theme: EffectiveTheme;
  mode: EditorViewMode;
  draftRaw: string;
  isDirty: boolean;
  isSaving: boolean;
  saveStatus: string | null;
  saveError: string | null;
  onModeChange: (mode: EditorViewMode) => void;
  onDraftChange: (nextRaw: string) => void;
  onSave: () => void;
  onRevert: () => void;
  onNavigateEntry: (targetId: string) => void;
  onCreateMissingEntry: (targetId: string) => void;
}

export function EntryWorkspace({
  entry,
  allEntries,
  worldConfig,
  folderConfigs,
  theme,
  mode,
  draftRaw,
  isDirty,
  isSaving,
  saveStatus,
  saveError,
  onModeChange,
  onDraftChange,
  onSave,
  onRevert,
  onNavigateEntry,
  onCreateMissingEntry,
}: EntryWorkspaceProps) {
  const { settings } = useSettings();
  const liveValidation = useMemo(
    () =>
      validateSingleEntryMarkdown(draftRaw, {
        relativePath: entry.relativePath,
        fileName: entry.fileName,
        folderConfigs,
      }),
    [draftRaw, entry.fileName, entry.relativePath, folderConfigs],
  );

  // Ctrl+S / Cmd+S によるクイック保存
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        if (mode !== 'view' && isDirty) {
          e.preventDefault();
          onSave();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mode, isDirty, onSave]);

  // 自動保存（設定で有効化されている場合、スキーマ検証 OK 時のみ実行）
  const autoSaveSeconds =
    typeof settings.autoSaveSeconds === 'number' ? settings.autoSaveSeconds : 0;
  useEffect(() => {
    if (autoSaveSeconds <= 0 || !isDirty || isSaving || !liveValidation.valid) {
      return;
    }
    const timer = window.setTimeout(() => {
      onSave();
    }, autoSaveSeconds * 1000);
    return () => window.clearTimeout(timer);
  }, [autoSaveSeconds, draftRaw, isDirty, isSaving, liveValidation.valid, onSave]);

  const editorStyle = useMemo<React.CSSProperties>(
    () => ({
      fontFamily:
        typeof settings.editorFontFamily === 'string'
          ? settings.editorFontFamily
          : 'var(--font-mono)',
      fontSize: `${typeof settings.editorFontSize === 'number' ? settings.editorFontSize : 14}px`,
      lineHeight:
        typeof settings.editorLineHeight === 'number' ? settings.editorLineHeight : 1.65,
      whiteSpace: settings.editorWordWrap === 'off' ? 'pre' : 'pre-wrap',
      overflowX: settings.editorWordWrap === 'off' ? 'auto' : 'hidden',
    }),
    [
      settings.editorFontFamily,
      settings.editorFontSize,
      settings.editorLineHeight,
      settings.editorWordWrap,
    ],
  );

  const previewEntry = useMemo<LoadedEntry>(() => {
    if (!isDirty) return entry;
    const nextFileName = liveValidation.targetFileName ?? entry.fileName;
    const nextRelPath = entry.folderPath ? `${entry.folderPath}/${nextFileName}` : nextFileName;
    const nextId = liveValidation.targetId ?? entry.id;
    return {
      relativePath: nextRelPath,
      folderPath: entry.folderPath,
      fileName: nextFileName,
      id: nextId,
      lemma: liveValidation.frontmatter?.lemma ?? entry.lemma,
      raw: draftRaw,
      rawFrontmatter: entry.rawFrontmatter,
      body: liveValidation.body,
      frontmatter: liveValidation.frontmatter,
      rubyAnalysis: analyzeEntryRubyTs(nextId, liveValidation.frontmatter, liveValidation.body),
      inheritedFromDir: entry.inheritedFromDir,
      errors: liveValidation.errors,
    };
  }, [draftRaw, entry, isDirty, liveValidation]);

  return (
    <main className="main-pane">
      <div className="pane-toolbar">
        <div className="pane-toolbar-left">
          <div className="view-tabs" role="group" aria-label="表示モード">
            <button
              type="button"
              className={`view-tab ${mode === 'view' ? 'active' : ''}`}
              onClick={() => onModeChange('view')}
            >
              <Eye size={14} />
              閲覧
            </button>
            <button
              type="button"
              className={`view-tab ${mode === 'split' ? 'active' : ''}`}
              onClick={() => onModeChange('split')}
            >
              <Columns2 size={14} />
              分割
            </button>
            <button
              type="button"
              className={`view-tab ${mode === 'edit' ? 'active' : ''}`}
              onClick={() => onModeChange('edit')}
            >
              <FileCode2 size={14} />
              編集
            </button>
          </div>

          <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            {entry.relativePath}
          </span>

          {isDirty && <span className="dirty-indicator">● 未保存の変更あり</span>}
          {!isDirty && saveStatus && <span className="status-toast">{saveStatus}</span>}
        </div>

        <div className="pane-toolbar-right">
          {mode !== 'view' && (
            <>
              <button
                type="button"
                className="btn"
                disabled={!isDirty || isSaving}
                onClick={onRevert}
                title="変更を破棄して元に戻す"
              >
                <RotateCcw size={14} />
                戻す
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!isDirty || isSaving}
                onClick={onSave}
                title="保存 (Ctrl+S)"
              >
                <Save size={14} />
                {isSaving ? '保存中...' : '保存 (Ctrl+S)'}
              </button>
            </>
          )}
        </div>
      </div>

      {saveError && (
        <div className="editor-diagnostics" role="alert">
          <strong>保存エラー:</strong> {saveError}
        </div>
      )}

      {mode === 'view' ? (
        <EntryViewer
          entry={previewEntry}
          allEntries={allEntries}
          worldConfig={worldConfig}
          theme={theme}
          onNavigateEntry={onNavigateEntry}
          onCreateMissingEntry={onCreateMissingEntry}
        />
      ) : (
        <div className="split-container">
          <div className={`editor-pane ${mode === 'edit' ? 'full' : ''}`}>
            {!liveValidation.valid && (
              <div className="editor-diagnostics" role="status">
                <strong>フロントマター／スキーマ検証エラー（修正して保存してください）</strong>
                <ul>
                  {liveValidation.errors.map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              </div>
            )}
            <textarea
              className="editor-textarea"
              aria-label="項目 Markdown エディタ"
              spellCheck={false}
              style={editorStyle}
              value={draftRaw}
              onChange={(e) => onDraftChange(e.target.value)}
            />
          </div>

          {mode === 'split' && (
            <div className="preview-pane">
              <EntryViewer
                entry={previewEntry}
                allEntries={allEntries}
                worldConfig={worldConfig}
                theme={theme}
                onNavigateEntry={onNavigateEntry}
                onCreateMissingEntry={onCreateMissingEntry}
              />
            </div>
          )}
        </div>
      )}
    </main>
  );
}
