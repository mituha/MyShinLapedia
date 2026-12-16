import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FolderOpen, Sparkles } from 'lucide-react';
import type { EntryCategory } from '@schema';
import { EntryWorkspace, type EditorViewMode } from './components/EntryEditor';
import { EntrySidebar } from './components/EntrySidebar';
import { NewEntryModal } from './components/NewEntryModal';
import { TopBar, type AppTheme } from './components/TopBar';
import { ValidationDrawer } from './components/ValidationDrawer';
import {
  buildLoadedProject,
  createNewEntryTemplate,
  filterEntries,
  validateSingleEntryMarkdown,
  type EntryFilterOptions,
} from './core/entry-service';
import type { LoadedProject, ProjectStorage } from './core/types';
import { BUNDLED_SAMPLE_ROOT, BundledSampleStorage } from './storage/memory-storage';
import {
  isTauriRuntime,
  resolveSampleWorldPathInTauri,
  TauriProjectStorage,
} from './storage/tauri-storage';

const LAST_PROJECT_STORAGE_KEY = 'my-shinlapedia:last-project-path';
const THEME_STORAGE_KEY = 'my-shinlapedia:theme';

const INITIAL_FILTER: EntryFilterOptions = {
  query: '',
  category: 'ALL',
  world: 'ALL',
  canonStatus: 'ALL',
};

export default function App() {
  const inTauri = useMemo(() => isTauriRuntime(), []);
  const tauriStorageRef = useRef<TauriProjectStorage | null>(null);
  const bundledStorageRef = useRef<BundledSampleStorage | null>(null);
  if (!tauriStorageRef.current && inTauri) {
    tauriStorageRef.current = new TauriProjectStorage();
  }
  if (!bundledStorageRef.current) {
    bundledStorageRef.current = new BundledSampleStorage();
  }

  const [theme, setTheme] = useState<AppTheme>(() => {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'paper' || saved === 'dark') return saved;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'paper';
  });

  const [activeStorage, setActiveStorage] = useState<ProjectStorage | null>(null);
  const [project, setProject] = useState<LoadedProject | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [filter, setFilter] = useState<EntryFilterOptions>(INITIAL_FILTER);
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<EditorViewMode>('view');

  const [draftRaw, setDraftRaw] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [newModalOpen, setNewModalOpen] = useState(false);
  const [newModalInitialId, setNewModalInitialId] = useState('');
  const [validationOpen, setValidationOpen] = useState(false);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  }, [theme]);

  const loadWithStorage = useCallback(
    async (storage: ProjectStorage, rootPath: string, preferredEntryId?: string) => {
      setLoading(true);
      setLoadError(null);
      try {
        const snapshot = await storage.loadSnapshot(rootPath);
        const loaded = buildLoadedProject(snapshot);
        setActiveStorage(storage);
        setProject(loaded);
        if (storage.kind === 'tauri-fs') {
          localStorage.setItem(LAST_PROJECT_STORAGE_KEY, loaded.rootPath);
        }

        const nextEntry =
          (preferredEntryId
            ? loaded.entries.find((e) => e.id === preferredEntryId)
            : undefined) ??
          loaded.entries.find((e) => e.id === '魔法学園都市') ??
          loaded.entries[0] ??
          null;

        setSelectedEntryId(nextEntry?.id ?? null);
        setDraftRaw(nextEntry?.raw ?? '');
        setSaveError(null);
        setSaveStatus(null);
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : String(err));
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  const openSampleWorld = useCallback(async () => {
    if (inTauri && tauriStorageRef.current) {
      const samplePath = await resolveSampleWorldPathInTauri();
      if (samplePath) {
        await loadWithStorage(tauriStorageRef.current, samplePath);
        return;
      }
    }
    if (bundledStorageRef.current) {
      await loadWithStorage(bundledStorageRef.current, BUNDLED_SAMPLE_ROOT);
    }
  }, [inTauri, loadWithStorage]);

  const handlePickFolder = useCallback(async () => {
    if (!tauriStorageRef.current) return;
    const picked = await tauriStorageRef.current.pickProjectDirectory();
    if (picked) {
      setFilter(INITIAL_FILTER);
      setViewMode('view');
      await loadWithStorage(tauriStorageRef.current, picked);
    }
  }, [loadWithStorage]);

  // 初回起動時: 前回のローカルプロジェクトまたはサンプル世界を自動ロード
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (inTauri && tauriStorageRef.current) {
        const lastPath = localStorage.getItem(LAST_PROJECT_STORAGE_KEY);
        if (lastPath) {
          try {
            const snap = await tauriStorageRef.current.loadSnapshot(lastPath);
            if (!cancelled) {
              const loaded = buildLoadedProject(snap);
              setActiveStorage(tauriStorageRef.current);
              setProject(loaded);
              const first =
                loaded.entries.find((e) => e.id === '魔法学園都市') ?? loaded.entries[0] ?? null;
              setSelectedEntryId(first?.id ?? null);
              setDraftRaw(first?.raw ?? '');
              return;
            }
          } catch {
            // 前回フォルダが移動・削除されていた場合はサンプルへフォールバック
          }
        }
      }
      if (!cancelled) {
        await openSampleWorld();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [inTauri, openSampleWorld]);

  const selectedEntry = useMemo(
    () => project?.entries.find((e) => e.id === selectedEntryId) ?? null,
    [project, selectedEntryId],
  );

  const isDirty = Boolean(selectedEntry && draftRaw !== selectedEntry.raw);

  const filteredEntries = useMemo(() => {
    if (!project) return [];
    return filterEntries(project.entries, filter, project.worldConfig?.default_world);
  }, [project, filter]);

  const existingIds = useMemo(
    () => new Set((project?.entries ?? []).map((e) => e.id)),
    [project],
  );

  const selectEntry = useCallback(
    (entryId: string) => {
      if (entryId === selectedEntryId) return;
      if (isDirty) {
        const ok = window.confirm('未保存の変更があります。破棄して別項目へ移動しますか？');
        if (!ok) return;
      }
      const next = project?.entries.find((e) => e.id === entryId) ?? null;
      if (!next) return;
      setSelectedEntryId(next.id);
      setDraftRaw(next.raw);
      setSaveError(null);
      setSaveStatus(null);
    },
    [isDirty, project, selectedEntryId],
  );

  const handleSaveEntry = useCallback(async () => {
    if (!project || !activeStorage || !selectedEntry) return;

    const check = validateSingleEntryMarkdown(draftRaw);
    const nextFileName = check.targetFileName ?? selectedEntry.fileName;
    const nextId = check.targetId ?? selectedEntry.id;

    // 改名時の重複チェック
    if (
      nextFileName !== selectedEntry.fileName &&
      project.entries.some((e) => e.fileName === nextFileName)
    ) {
      setSaveError(`保存先ファイル「${nextFileName}」は既に存在します。別の id を指定してください。`);
      return;
    }

    setIsSaving(true);
    setSaveError(null);
    try {
      await activeStorage.writeEntry(project.rootPath, nextFileName, draftRaw);
      if (nextFileName !== selectedEntry.fileName) {
        await activeStorage.deleteEntry(project.rootPath, selectedEntry.fileName);
      }
      await loadWithStorage(activeStorage, project.rootPath, nextId);
      setSaveStatus('保存しました');
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsSaving(false);
    }
  }, [activeStorage, draftRaw, loadWithStorage, project, selectedEntry]);

  const handleRevertEntry = useCallback(() => {
    if (!selectedEntry) return;
    setDraftRaw(selectedEntry.raw);
    setSaveError(null);
    setSaveStatus(null);
  }, [selectedEntry]);

  const handleOpenNewEntryModal = useCallback((prefillId = '') => {
    setNewModalInitialId(prefillId);
    setNewModalOpen(true);
  }, []);

  const handleCreateEntry = useCallback(
    async (params: {
      id: string;
      reading: string;
      category: EntryCategory;
      world?: string;
    }) => {
      if (!project || !activeStorage) {
        throw new Error('プロジェクトが開かれていません。');
      }
      const created = createNewEntryTemplate({
        id: params.id,
        reading: params.reading,
        category: params.category,
        world: params.world,
        author: project.worldConfig?.author?.name,
      });
      await activeStorage.writeEntry(project.rootPath, created.fileName, created.content);
      await loadWithStorage(activeStorage, project.rootPath, created.id);
      setViewMode('split');
      setSaveStatus(`「${created.id}」を作成しました`);
    },
    [activeStorage, loadWithStorage, project],
  );

  return (
    <div className="app-shell">
      <TopBar
        project={project}
        theme={theme}
        canPickFolder={inTauri}
        onPickFolder={handlePickFolder}
        onOpenSample={openSampleWorld}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'paper' : 'dark'))}
        onOpenValidation={() => setValidationOpen(true)}
      />

      {loadError && (
        <div className="error-banner" style={{ margin: '0.75rem 1rem 0' }} role="alert">
          プロジェクト読み込みエラー: {loadError}
        </div>
      )}

      {loading && !project ? (
        <div className="empty-state">
          <p>プロジェクトを読み込んでいます...</p>
        </div>
      ) : project ? (
        <div className="workspace-body">
          <EntrySidebar
            entries={filteredEntries}
            totalCount={project.entries.length}
            selectedEntryId={selectedEntryId}
            dirtyEntryId={isDirty ? selectedEntryId : null}
            filter={filter}
            worlds={project.worldConfig?.worlds ?? []}
            onFilterChange={setFilter}
            onSelectEntry={selectEntry}
            onOpenNewEntry={() => handleOpenNewEntryModal('')}
          />

          {selectedEntry ? (
            <EntryWorkspace
              entry={selectedEntry}
              allEntries={project.entries}
              worldConfig={project.worldConfig}
              theme={theme}
              mode={viewMode}
              draftRaw={draftRaw}
              isDirty={isDirty}
              isSaving={isSaving}
              saveStatus={saveStatus}
              saveError={saveError}
              onModeChange={setViewMode}
              onDraftChange={(next) => {
                setDraftRaw(next);
                setSaveStatus(null);
              }}
              onSave={handleSaveEntry}
              onRevert={handleRevertEntry}
              onNavigateEntry={selectEntry}
              onCreateMissingEntry={(targetId) => handleOpenNewEntryModal(targetId)}
            />
          ) : (
            <div className="empty-state">
              <h2>項目が選択されていません</h2>
              <p>左サイドバーから項目を選ぶか、新規項目を作成してください。</p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => handleOpenNewEntryModal('')}
              >
                新規項目を作成
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="empty-state">
          <h2>MyShinLapedia — 世界設定作業台</h2>
          <p>小説の世界設定フォルダを開くか、サンプル世界から始められます。</p>
          <div style={{ display: 'flex', gap: '0.6rem' }}>
            {inTauri && (
              <button type="button" className="btn btn-primary" onClick={handlePickFolder}>
                <FolderOpen size={15} />
                プロジェクトフォルダを開く
              </button>
            )}
            <button type="button" className="btn" onClick={openSampleWorld}>
              <Sparkles size={15} />
              サンプル世界を開く
            </button>
          </div>
        </div>
      )}

      <NewEntryModal
        open={newModalOpen}
        initialId={newModalInitialId}
        existingIds={existingIds}
        worlds={project?.worldConfig?.worlds ?? []}
        defaultWorld={project?.worldConfig?.default_world}
        onClose={() => setNewModalOpen(false)}
        onCreate={handleCreateEntry}
      />

      <ValidationDrawer
        open={validationOpen}
        validation={project?.validation ?? null}
        onClose={() => setValidationOpen(false)}
        onNavigateEntry={selectEntry}
        onCreateMissingEntry={(targetId) => handleOpenNewEntryModal(targetId)}
      />
    </div>
  );
}
