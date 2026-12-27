import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { EntryCategory } from '@schema';
import { EntryWorkspace, type EditorViewMode } from './components/EntryEditor';
import { EntrySidebar } from './components/EntrySidebar';
import { ProjectLauncherModal } from './components/Launcher/ProjectLauncherModal';
import { SettingsRootPickerModal } from './components/Launcher/SettingsRootPickerModal';
import {
  ActivityBar,
  RightActivityBar,
  type LeftSidePanelId,
  type RightSidePanelId,
} from './components/Layout/ActivityBar';
import { MetadataPanel } from './components/Layout/MetadataPanel';
import { NovelSourcesPanel } from './components/Layout/NovelSourcesPanel';
import { SidePane } from './components/Layout/SidePane';
import { StatusBar } from './components/Layout/StatusBar';
import { ToastContainer } from './components/Layout/ToastContainer';
import { ValidationPanel } from './components/Layout/ValidationPanel';
import { NewEntryModal, type NovelSourceDraft } from './components/NewEntryModal';
import { SettingsModal } from './components/Settings/SettingsModal';
import { NotificationProvider, useNotification } from './contexts/NotificationContext';
import { ProjectProvider, useProject } from './contexts/ProjectContext';
import { SettingsProvider, useSettings } from './contexts/SettingsContext';
import { ThemeProvider, useTheme } from './contexts/ThemeContext';
import {
  createNewEntryTemplate,
  filterEntries,
  validateSingleEntryMarkdown,
  type EntryFilterOptions,
} from './core/entry-service';
import { applyEntryProposal, type EntryChangeProposal } from './core/entry-tools';
import type { AppThemeMode } from './core/settings/types';
import { useWindowCloseHandler } from './hooks/useWindowCloseHandler';

const INITIAL_FILTER: EntryFilterOptions = {
  query: '',
  category: 'ALL',
  world: 'ALL',
  canonStatus: 'ALL',
};

function WorkbenchContent() {
  const { effectiveTheme } = useTheme();
  const { settings, updateSetting, openSettings } = useSettings();
  const { notify } = useNotification();
  const {
    project,
    activeStorage,
    projectName,
    openLauncher,
    reloadProject,
    registerBeforeLeaveHandler,
  } = useProject();

  const [leftActivePanel, setLeftActivePanel] = useState<LeftSidePanelId>('entries');
  const [rightActivePanel, setRightActivePanel] = useState<RightSidePanelId>(null);
  const [filter, setFilter] = useState<EntryFilterOptions>(INITIAL_FILTER);
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<EditorViewMode>(
    () => settings.defaultViewMode || 'view',
  );

  const [draftRaw, setDraftRaw] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [newModalOpen, setNewModalOpen] = useState(false);
  const [newModalInitialId, setNewModalInitialId] = useState('');
  const [newModalNovelSource, setNewModalNovelSource] = useState<NovelSourceDraft | null>(null);

  const lastProjectKeyRef = useRef<string | null>(null);

  // プロジェクト切替時に初期項目と既定表示モードを適用
  useEffect(() => {
    if (!project) {
      lastProjectKeyRef.current = null;
      setSelectedEntryId(null);
      setDraftRaw('');
      return;
    }

    const projectKey = `${project.workspaceRoot}::${project.settingsRoot}`;
    const isProjectChanged = lastProjectKeyRef.current !== projectKey;
    lastProjectKeyRef.current = projectKey;

    if (isProjectChanged) {
      setFilter(INITIAL_FILTER);
      setViewMode(settings.defaultViewMode || 'view');
      if (project.operationMode === 'standalone' && leftActivePanel === 'novels') {
        setLeftActivePanel('entries');
      }
      const first =
        project.entries.find((e) => e.id === '魔法学園都市') ?? project.entries[0] ?? null;
      setSelectedEntryId(first?.id ?? null);
      setDraftRaw(first?.raw ?? '');
      setSaveError(null);
      setSaveStatus(null);
      return;
    }

    const current =
      project.entries.find((e) => e.id === selectedEntryId) ?? project.entries[0] ?? null;
    if (current) {
      setSelectedEntryId(current.id);
      setDraftRaw(current.raw);
    }
  }, [leftActivePanel, project, selectedEntryId, settings.defaultViewMode]);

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

  const resolveNextRelativePath = useCallback(
    (entry: NonNullable<typeof selectedEntry>, raw: string) => {
      const check = validateSingleEntryMarkdown(raw, {
        relativePath: entry.relativePath,
        fileName: entry.fileName,
        folderConfigs: project?.folderConfigs,
      });
      const nextFileName = check.targetFileName ?? entry.fileName;
      const nextRelativePath = entry.folderPath
        ? `${entry.folderPath}/${nextFileName}`
        : nextFileName;
      const nextId = check.targetId ?? entry.id;
      return { nextRelativePath, nextId };
    },
    [project?.folderConfigs],
  );

  const handleSaveEntry = useCallback(async () => {
    if (!project || !activeStorage || !selectedEntry) return;

    const { nextRelativePath, nextId } = resolveNextRelativePath(selectedEntry, draftRaw);

    if (
      nextRelativePath !== selectedEntry.relativePath &&
      project.entries.some((e) => e.relativePath === nextRelativePath)
    ) {
      const msg = `保存先ファイル「${nextRelativePath}」は既に存在します。別の id を指定してください。`;
      setSaveError(msg);
      notify(msg, 'error');
      return;
    }

    setIsSaving(true);
    setSaveError(null);
    try {
      await activeStorage.writeEntry(project.settingsRoot, nextRelativePath, draftRaw);
      if (nextRelativePath !== selectedEntry.relativePath) {
        await activeStorage.deleteEntry(project.settingsRoot, selectedEntry.relativePath);
      }
      setSelectedEntryId(nextId);
      await reloadProject();
      setSaveStatus('保存しました');
      notify(`「${nextId}」を保存しました`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setSaveError(msg);
      notify(`保存エラー: ${msg}`, 'error');
    } finally {
      setIsSaving(false);
    }
  }, [activeStorage, draftRaw, notify, project, reloadProject, resolveNextRelativePath, selectedEntry]);

  // プロジェクト切替・アプリ終了時の未保存自動保存フック
  const savePendingBeforeLeave = useCallback(async () => {
    if (!isDirty || !project || !activeStorage || !selectedEntry) return;
    const { nextRelativePath } = resolveNextRelativePath(selectedEntry, draftRaw);
    if (
      nextRelativePath !== selectedEntry.relativePath &&
      project.entries.some((e) => e.relativePath === nextRelativePath)
    ) {
      return;
    }
    await activeStorage.writeEntry(project.settingsRoot, nextRelativePath, draftRaw);
    if (nextRelativePath !== selectedEntry.relativePath) {
      await activeStorage.deleteEntry(project.settingsRoot, selectedEntry.relativePath);
    }
  }, [activeStorage, draftRaw, isDirty, project, resolveNextRelativePath, selectedEntry]);

  useEffect(() => {
    registerBeforeLeaveHandler(savePendingBeforeLeave);
    return () => registerBeforeLeaveHandler(null);
  }, [registerBeforeLeaveHandler, savePendingBeforeLeave]);

  useWindowCloseHandler(savePendingBeforeLeave);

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

  const handleRevertEntry = useCallback(() => {
    if (!selectedEntry) return;
    setDraftRaw(selectedEntry.raw);
    setSaveError(null);
    setSaveStatus(null);
  }, [selectedEntry]);

  const handleApplyProposal = useCallback(
    async (proposal: EntryChangeProposal) => {
      if (!project || !activeStorage) return;
      setIsSaving(true);
      try {
        await applyEntryProposal(activeStorage, project, proposal);
        await reloadProject();
        if (
          proposal.nextPayload.metadata.id &&
          typeof proposal.nextPayload.metadata.id === 'string'
        ) {
          setSelectedEntryId(proposal.nextPayload.metadata.id);
        }
        notify(proposal.summary, 'success');
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        notify(`メタデータ更新に失敗しました: ${msg}`, 'error');
        throw err;
      } finally {
        setIsSaving(false);
      }
    },
    [activeStorage, notify, project, reloadProject],
  );

  const handleOpenNewEntryModal = useCallback(
    (prefillId = '', novelSource: NovelSourceDraft | null = null) => {
      setNewModalInitialId(prefillId);
      setNewModalNovelSource(novelSource);
      setNewModalOpen(true);
    },
    [],
  );

  const handleCreateEntry = useCallback(
    async (params: {
      id: string;
      reading: string;
      category: EntryCategory;
      world?: string;
      folderDir: string;
      novelSource?: NovelSourceDraft;
    }) => {
      if (!project || !activeStorage) {
        throw new Error('プロジェクトが開かれていません。');
      }
      const authorName =
        (typeof settings.defaultAuthor === 'string' && settings.defaultAuthor.trim()) ||
        project.worldConfig?.author?.name;
      const created = createNewEntryTemplate({
        id: params.id,
        reading: params.reading,
        category: params.category,
        world: params.world,
        author: authorName,
        folderDir: params.folderDir,
        rootConfig: project.worldConfig,
        folderConfigs: project.folderConfigs,
        novelSource: params.novelSource
          ? {
              path: params.novelSource.path,
              work: project.worldConfig?.title,
              excerpt: params.novelSource.excerpt,
            }
          : undefined,
      });
      await activeStorage.writeEntry(project.settingsRoot, created.relativePath, created.content);
      setSelectedEntryId(created.id);
      await reloadProject();
      setDraftRaw(created.content);
      setViewMode('split');
      setSaveStatus(`「${created.relativePath}」を作成しました`);
      notify(`新規項目「${created.relativePath}」を作成しました`, 'success');
    },
    [activeStorage, notify, project, reloadProject, settings.defaultAuthor],
  );

  const handleCycleTheme = useCallback(
    (next: AppThemeMode) => {
      updateSetting('theme', next);
    },
    [updateSetting],
  );

  const errorCount = project?.validation.errors.length ?? 0;
  const warningCount = project?.validation.warnings.length ?? 0;
  const issueCount = errorCount + warningCount;

  const activeBodyText = useMemo(() => {
    if (!selectedEntry) return '';
    if (!isDirty) return selectedEntry.body;
    return validateSingleEntryMarkdown(draftRaw, {
      relativePath: selectedEntry.relativePath,
      fileName: selectedEntry.fileName,
      folderConfigs: project?.folderConfigs,
    }).body;
  }, [draftRaw, isDirty, project?.folderConfigs, selectedEntry]);

  const bodyCharCount = useMemo(
    () => activeBodyText.replace(/\s+/g, '').length,
    [activeBodyText],
  );

  const isAttachedNovel = project?.operationMode === 'attached';

  return (
    <div className="app-shell">
      <div className="workbench-body">
        <ActivityBar
          activePanel={leftActivePanel}
          showNovelPanel={Boolean(isAttachedNovel)}
          onSelectPanel={setLeftActivePanel}
          onOpenSettings={() => openSettings()}
          onCycleTheme={handleCycleTheme}
        />

        {project && leftActivePanel === 'entries' && (
          <SidePane side="left" title="項目一覧" onClose={() => setLeftActivePanel(null)}>
            <EntrySidebar
              entries={filteredEntries}
              totalCount={project.entries.length}
              selectedEntryId={selectedEntryId}
              dirtyEntryId={isDirty ? selectedEntryId : null}
              filter={filter}
              worlds={project.worldConfig?.worlds ?? []}
              folderConfigs={project.folderConfigs}
              onFilterChange={setFilter}
              onSelectEntry={selectEntry}
              onOpenNewEntry={() => handleOpenNewEntryModal('')}
            />
          </SidePane>
        )}

        {project && isAttachedNovel && leftActivePanel === 'novels' && (
          <SidePane
            side="left"
            title="小説参照（読み取り専用）"
            onClose={() => setLeftActivePanel(null)}
          >
            <NovelSourcesPanel
              onCreateEntryFromNovel={({ sourcePath, excerpt, suggestedId }) =>
                handleOpenNewEntryModal(suggestedId ?? '', { path: sourcePath, excerpt })
              }
            />
          </SidePane>
        )}

        {project ? (
          selectedEntry ? (
            <EntryWorkspace
              entry={selectedEntry}
              allEntries={project.entries}
              worldConfig={project.worldConfig}
              folderConfigs={project.folderConfigs}
              theme={effectiveTheme}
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
            <main className="main-pane">
              <div className="empty-state">
                <h2>項目が選択されていません</h2>
                <p>左サイドペインから項目を選ぶか、新規項目を作成してください。</p>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => handleOpenNewEntryModal('')}
                >
                  新規項目を作成
                </button>
              </div>
            </main>
          )
        ) : (
          <main className="main-pane">
            <div className="empty-state">
              <h2>MyShinLapedia — 世界設定作業台</h2>
              <p>プロジェクトランチャーから世界を選択してください。</p>
            </div>
          </main>
        )}

        {project && rightActivePanel === 'metadata' && (
          <SidePane side="right" title="メタデータ" onClose={() => setRightActivePanel(null)}>
            <MetadataPanel
              project={project}
              entry={selectedEntry}
              actor={
                (typeof settings.defaultAuthor === 'string' && settings.defaultAuthor.trim()) ||
                (typeof project.worldConfig?.author === 'string'
                  ? project.worldConfig.author
                  : project.worldConfig?.author?.name) ||
                'author'
              }
              isBusy={isSaving}
              onApplyProposal={handleApplyProposal}
              onNavigateEntry={selectEntry}
            />
          </SidePane>
        )}

        {project && rightActivePanel === 'validation' && (
          <SidePane side="right" title="プロジェクト検証" onClose={() => setRightActivePanel(null)}>
            <ValidationPanel
              validation={project.validation}
              onNavigateEntry={selectEntry}
              onCreateMissingEntry={(targetId) => handleOpenNewEntryModal(targetId)}
            />
          </SidePane>
        )}

        <RightActivityBar
          activePanel={rightActivePanel}
          issueCount={issueCount}
          hasErrors={errorCount > 0}
          onSelectPanel={setRightActivePanel}
        />
      </div>

      <StatusBar
        projectTitle={
          project
            ? `${projectName ?? project.workspaceRoot}${
                project.sourceKind === 'bundled-sample'
                  ? '（サンプル）'
                  : project.operationMode === 'attached'
                    ? '（小説併用）'
                    : ''
              }`
            : null
        }
        activeFileName={selectedEntry?.relativePath ?? null}
        isDirty={isDirty}
        charCount={bodyCharCount}
        errorCount={errorCount}
        warningCount={warningCount}
        isLeftPaneOpen={leftActivePanel !== null}
        isRightPaneOpen={rightActivePanel !== null}
        onOpenLauncher={openLauncher}
        onToggleLeftPane={() =>
          setLeftActivePanel((prev) => (prev ? null : 'entries'))
        }
        onToggleRightPane={() =>
          setRightActivePanel((prev) => (prev ? null : 'metadata'))
        }
        onOpenValidation={() =>
          setRightActivePanel((prev) => (prev === 'validation' ? null : 'validation'))
        }
        onCycleTheme={handleCycleTheme}
      />

      <NewEntryModal
        open={newModalOpen}
        initialId={newModalInitialId}
        initialNovelSource={newModalNovelSource}
        existingIds={existingIds}
        worlds={project?.worldConfig?.worlds ?? []}
        defaultWorld={project?.worldConfig?.default_world}
        rootConfig={project?.worldConfig}
        folderConfigs={project?.folderConfigs ?? new Map()}
        onClose={() => {
          setNewModalOpen(false);
          setNewModalNovelSource(null);
        }}
        onCreate={handleCreateEntry}
      />

      <ProjectLauncherModal />
      <SettingsRootPickerModal />
      <SettingsModal />
      <ToastContainer />
    </div>
  );
}

function SettingsBoundApp() {
  const { setTheme } = useTheme();

  const handleSettingChange = useCallback(
    (key: string, value: unknown) => {
      if (key === 'theme' && typeof value === 'string') {
        setTheme(value as AppThemeMode);
      }
    },
    [setTheme],
  );

  return (
    <SettingsProvider onSettingChange={handleSettingChange}>
      <NotificationProvider>
        <ProjectProvider>
          <WorkbenchContent />
        </ProjectProvider>
      </NotificationProvider>
    </SettingsProvider>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <SettingsBoundApp />
    </ThemeProvider>
  );
}
