import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { getVersion } from '@tauri-apps/api/app';
import { getCurrentWindow } from '@tauri-apps/api/window';
import packageJson from '../../package.json';
import { buildLoadedProject } from '../core/entry-service';
import { hydrateProjectRubyAnalysis } from '../core/ruby-runtime';
import {
  extractProjectFolderName,
  isSameProjectPath,
  normalizeProjectPath,
  removeRecentProjectItem,
  upsertRecentProject,
  type RecentProjectItem,
} from '../core/recent-projects';
import type {
  LoadedProject,
  NovelSourceItem,
  ProjectStorage,
  SettingsRootDiscovery,
} from '../core/types';
import { BUNDLED_SAMPLE_ROOT, BundledSampleStorage } from '../storage/memory-storage';
import {
  isTauriRuntime,
  resolveSampleWorldPathInTauri,
  TauriProjectStorage,
} from '../storage/tauri-storage';
import { useNotification } from './NotificationContext';
import { useSettings } from './SettingsContext';

const RECENT_PROJECTS_KEY = 'my-shinlapedia:recent-projects';
const CURRENT_PROJECT_KEY = 'my-shinlapedia:last-project-path';

export interface ProjectContextType {
  inTauri: boolean;
  appVersion: string;
  project: LoadedProject | null;
  activeStorage: ProjectStorage | null;
  projectPath: string | null;
  projectName: string | null;
  recentProjects: RecentProjectItem[];
  loading: boolean;
  loadError: string | null;
  isLauncherOpen: boolean;
  pendingDiscovery: SettingsRootDiscovery | null;
  openLauncher: () => void;
  closeLauncher: () => void;
  cancelDiscovery: () => void;
  pickDirectory: () => Promise<string | undefined>;
  openProject: (workspacePath: string, customName?: string) => Promise<void>;
  selectSettingsRootCandidate: (settingsRootPath: string) => Promise<void>;
  initSettingsFolderInWorkspace: (folderName: string | null, title: string) => Promise<void>;
  reselectSettingsRootForCurrentWorkspace: () => Promise<void>;
  createProject: (parentDir: string, name: string) => Promise<string | undefined>;
  openSampleWorld: () => Promise<void>;
  reloadProject: () => Promise<void>;
  closeProject: () => Promise<void>;
  removeRecentProject: (path: string) => void;
  registerBeforeLeaveHandler: (handler: (() => Promise<void> | void) | null) => void;
  listNovelSources: () => Promise<NovelSourceItem[]>;
  readNovelSource: (relativePath: string) => Promise<string>;
}

const ProjectContext = createContext<ProjectContextType | undefined>(undefined);

function loadRecentProjectsFromStorage(): RecentProjectItem[] {
  try {
    const raw = localStorage.getItem(RECENT_PROJECTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter(
        (item): item is RecentProjectItem =>
          typeof item?.name === 'string' && typeof item?.path === 'string',
      );
    }
  } catch {
    // 無視
  }
  return [];
}

export const ProjectProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const inTauri = useMemo(() => isTauriRuntime(), []);
  const { settings, updateSetting } = useSettings();
  const { notify } = useNotification();

  const tauriStorageRef = useRef<TauriProjectStorage | null>(null);
  const bundledStorageRef = useRef<BundledSampleStorage | null>(null);
  if (!tauriStorageRef.current && inTauri) {
    tauriStorageRef.current = new TauriProjectStorage();
  }
  if (!bundledStorageRef.current) {
    bundledStorageRef.current = new BundledSampleStorage();
  }

  const [appVersion, setAppVersion] = useState<string>(packageJson.version);
  const [activeStorage, setActiveStorage] = useState<ProjectStorage | null>(null);
  const [project, setProject] = useState<LoadedProject | null>(null);
  const [recentProjects, setRecentProjects] = useState<RecentProjectItem[]>(
    loadRecentProjectsFromStorage,
  );
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isLauncherOpen, setIsLauncherOpen] = useState(true);
  const [pendingDiscovery, setPendingDiscovery] = useState<SettingsRootDiscovery | null>(null);

  const beforeLeaveHandlerRef = useRef<(() => Promise<void> | void) | null>(null);
  const initializedRef = useRef(false);

  const projectPath = project?.workspaceRoot ?? null;
  const projectName =
    project?.worldConfig?.title ?? (projectPath ? extractProjectFolderName(projectPath) : null);

  const registerBeforeLeaveHandler = useCallback(
    (handler: (() => Promise<void> | void) | null) => {
      beforeLeaveHandlerRef.current = handler;
    },
    [],
  );

  useEffect(() => {
    if (!inTauri) return;
    getVersion()
      .then((ver) => {
        if (ver) setAppVersion(ver);
      })
      .catch(() => {});
  }, [inTauri]);

  useEffect(() => {
    const versionStr = appVersion ? ` v${appVersion}` : '';
    const projStr = projectName ? ` - ${projectName}` : '';
    const title = `MyShinLapedia${versionStr}${projStr}`;
    document.title = title;
    if (inTauri) {
      getCurrentWindow()
        .setTitle(title)
        .catch(() => {});
    }
  }, [appVersion, projectName, inTauri]);

  const addRecentProject = useCallback((name: string, path: string) => {
    setRecentProjects((prev) => {
      const next = upsertRecentProject(prev, { name, path });
      try {
        localStorage.setItem(RECENT_PROJECTS_KEY, JSON.stringify(next));
      } catch {
        // 無視
      }
      return next;
    });
  }, []);

  const removeRecentProject = useCallback((path: string) => {
    setRecentProjects((prev) => {
      const next = removeRecentProjectItem(prev, path);
      try {
        localStorage.setItem(RECENT_PROJECTS_KEY, JSON.stringify(next));
      } catch {
        // 無視
      }
      return next;
    });
  }, []);

  const saveExplicitSettingsRoot = useCallback(
    (workspacePath: string, settingsRootPath: string) => {
      const currentMap =
        settings.projectSettingsRootMap && typeof settings.projectSettingsRootMap === 'object'
          ? { ...settings.projectSettingsRootMap }
          : {};
      currentMap[normalizeProjectPath(workspacePath)] = settingsRootPath;
      updateSetting('projectSettingsRootMap', currentMap);
    },
    [settings.projectSettingsRootMap, updateSetting],
  );

  const runBeforeLeave = useCallback(async () => {
    if (beforeLeaveHandlerRef.current) {
      await beforeLeaveHandlerRef.current();
    }
  }, []);

  const loadWithStorage = useCallback(
    async (
      storage: ProjectStorage,
      workspacePath: string,
      settingsRootPath?: string,
      options?: { recordHistory?: boolean; customName?: string },
    ) => {
      setLoading(true);
      setLoadError(null);
      try {
        const snapshot = await storage.loadSnapshot(workspacePath, settingsRootPath);
        const loaded = await hydrateProjectRubyAnalysis(buildLoadedProject(snapshot));
        setActiveStorage(storage);
        setProject(loaded);
        setIsLauncherOpen(false);
        setPendingDiscovery(null);

        const displayName =
          options?.customName ??
          loaded.worldConfig?.title ??
          extractProjectFolderName(loaded.workspaceRoot);

        if (storage.kind === 'tauri-fs') {
          try {
            localStorage.setItem(CURRENT_PROJECT_KEY, loaded.workspaceRoot);
          } catch {
            // 無視
          }
          if (options?.recordHistory !== false) {
            addRecentProject(displayName, loaded.workspaceRoot);
          }
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        setLoadError(message);
        notify(`プロジェクト読み込みエラー: ${message}`, 'error');
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [addRecentProject, notify],
  );

  /**
   * Issue #1 の 4 段階解決順に従ってワークスペースを開く
   * 1. アプリ設定の明示指定 → 2. 単独形態 → 3. 子フォルダー(1件なら自動 / 複数なら選択) → 4. 新規作成提案
   */
  const openProject = useCallback(
    async (workspacePath: string, customName?: string) => {
      if (project && !isSameProjectPath(project.workspaceRoot, workspacePath)) {
        await runBeforeLeave();
      }
      if (workspacePath === BUNDLED_SAMPLE_ROOT && bundledStorageRef.current) {
        await loadWithStorage(bundledStorageRef.current, BUNDLED_SAMPLE_ROOT, BUNDLED_SAMPLE_ROOT, {
          recordHistory: false,
          customName,
        });
        return;
      }
      if (!tauriStorageRef.current) {
        notify('ローカルフォルダーを開くにはデスクトップアプリ（Tauri）で起動してください。', 'warning');
        return;
      }

      const storage = tauriStorageRef.current;

      // 1. アプリ設定に明示指定があり、実際に読み込み可能なら採用
      const savedMap = settings.projectSettingsRootMap;
      const savedRoot = savedMap?.[normalizeProjectPath(workspacePath)];
      if (savedRoot) {
        try {
          await loadWithStorage(storage, workspacePath, savedRoot, {
            recordHistory: true,
            customName,
          });
          return;
        } catch {
          // 移動・削除されていた場合は自動探索へフォールバック
        }
      }

      // 2〜4. shinlapedia.yaml を探索して解決
      const discovery = await storage.discoverSettingsRoots(workspacePath);
      if (discovery.status === 'standalone' || discovery.status === 'attached') {
        const chosen = discovery.candidates[0].settingsRootPath;
        await loadWithStorage(storage, workspacePath, chosen, {
          recordHistory: true,
          customName,
        });
        return;
      }

      // 複数候補 or 未発見 → モーダルでユーザー選択／作成を促す
      setPendingDiscovery(discovery);
    },
    [loadWithStorage, notify, project, runBeforeLeave, settings.projectSettingsRootMap],
  );

  const selectSettingsRootCandidate = useCallback(
    async (settingsRootPath: string) => {
      if (!pendingDiscovery || !tauriStorageRef.current) return;
      saveExplicitSettingsRoot(pendingDiscovery.workspacePath, settingsRootPath);
      await loadWithStorage(
        tauriStorageRef.current,
        pendingDiscovery.workspacePath,
        settingsRootPath,
        { recordHistory: true },
      );
      notify('設定フォルダーを選択して保存しました', 'success');
    },
    [loadWithStorage, notify, pendingDiscovery, saveExplicitSettingsRoot],
  );

  const initSettingsFolderInWorkspace = useCallback(
    async (folderName: string | null, title: string) => {
      if (!pendingDiscovery || !tauriStorageRef.current) return;
      const createdSettingsRoot = await tauriStorageRef.current.initSettingsFolder(
        pendingDiscovery.workspacePath,
        folderName,
        title,
      );
      if (folderName) {
        saveExplicitSettingsRoot(pendingDiscovery.workspacePath, createdSettingsRoot);
      }
      await loadWithStorage(
        tauriStorageRef.current,
        pendingDiscovery.workspacePath,
        createdSettingsRoot,
        { recordHistory: true, customName: title },
      );
      notify(`設定フォルダー「${title}」を作成しました`, 'success');
    },
    [loadWithStorage, notify, pendingDiscovery, saveExplicitSettingsRoot],
  );

  const reselectSettingsRootForCurrentWorkspace = useCallback(async () => {
    if (!project || !tauriStorageRef.current) return;
    const discovery = await tauriStorageRef.current.discoverSettingsRoots(project.workspaceRoot);
    setPendingDiscovery(discovery);
  }, [project]);

  const createProject = useCallback(
    async (parentDir: string, name: string): Promise<string | undefined> => {
      if (!tauriStorageRef.current) {
        notify('新規プロジェクトフォルダーの作成はデスクトップアプリ（Tauri）で利用できます。', 'warning');
        return undefined;
      }
      if (project) {
        await runBeforeLeave();
      }
      try {
        const createdPath = await tauriStorageRef.current.createProject(parentDir, name);
        await loadWithStorage(tauriStorageRef.current, createdPath, createdPath, {
          recordHistory: true,
          customName: name,
        });
        notify(`新規世界プロジェクト「${name}」を作成しました`, 'success');
        return createdPath;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        notify(`プロジェクト作成失敗: ${message}`, 'error');
        return undefined;
      }
    },
    [loadWithStorage, notify, project, runBeforeLeave],
  );

  const openSampleWorld = useCallback(async () => {
    if (project) {
      await runBeforeLeave();
    }
    if (inTauri && tauriStorageRef.current) {
      const samplePath = await resolveSampleWorldPathInTauri();
      if (samplePath) {
        await loadWithStorage(tauriStorageRef.current, samplePath, samplePath, {
          recordHistory: true,
        });
        return;
      }
    }
    if (bundledStorageRef.current) {
      await loadWithStorage(bundledStorageRef.current, BUNDLED_SAMPLE_ROOT, BUNDLED_SAMPLE_ROOT, {
        recordHistory: false,
      });
    }
  }, [inTauri, loadWithStorage, project, runBeforeLeave]);

  const reloadProject = useCallback(async () => {
    if (!project || !activeStorage) return;
    const snapshot = await activeStorage.loadSnapshot(project.workspaceRoot, project.settingsRoot);
    const loaded = buildLoadedProject(snapshot);
    setProject(loaded);
  }, [activeStorage, project]);

  const closeProject = useCallback(async () => {
    await runBeforeLeave();
    setProject(null);
    setActiveStorage(null);
    setIsLauncherOpen(true);
    try {
      localStorage.removeItem(CURRENT_PROJECT_KEY);
    } catch {
      // 無視
    }
  }, [runBeforeLeave]);

  const pickDirectory = useCallback(async (): Promise<string | undefined> => {
    if (!tauriStorageRef.current) return undefined;
    const selected = await tauriStorageRef.current.pickProjectDirectory();
    return selected ?? undefined;
  }, []);

  const listNovelSources = useCallback(async (): Promise<NovelSourceItem[]> => {
    if (!project || !activeStorage?.listNovelSources) return [];
    return await activeStorage.listNovelSources(project.workspaceRoot, project.settingsRoot);
  }, [activeStorage, project]);

  const readNovelSource = useCallback(
    async (relativePath: string): Promise<string> => {
      if (!project || !activeStorage?.readNovelSource) {
        throw new Error('小説ソースの読み込みに対応していません');
      }
      return await activeStorage.readNovelSource(
        project.workspaceRoot,
        project.settingsRoot,
        relativePath,
      );
    },
    [activeStorage, project],
  );

  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;

    if (settings.startupBehavior === 'show-launcher') {
      setIsLauncherOpen(true);
      return;
    }

    (async () => {
      if (inTauri && tauriStorageRef.current) {
        const lastPath = localStorage.getItem(CURRENT_PROJECT_KEY);
        if (lastPath) {
          try {
            await openProject(lastPath);
            return;
          } catch {
            // 移動・削除時はランチャーへ
          }
        }
      }
      setIsLauncherOpen(true);
    })();
  }, [inTauri, openProject, settings.startupBehavior]);

  const openLauncher = useCallback(() => setIsLauncherOpen(true), []);
  const closeLauncher = useCallback(() => {
    if (project) {
      setIsLauncherOpen(false);
    }
  }, [project]);
  const cancelDiscovery = useCallback(() => setPendingDiscovery(null), []);

  return (
    <ProjectContext.Provider
      value={{
        inTauri,
        appVersion,
        project,
        activeStorage,
        projectPath,
        projectName,
        recentProjects,
        loading,
        loadError,
        isLauncherOpen,
        pendingDiscovery,
        openLauncher,
        closeLauncher,
        cancelDiscovery,
        pickDirectory,
        openProject,
        selectSettingsRootCandidate,
        initSettingsFolderInWorkspace,
        reselectSettingsRootForCurrentWorkspace,
        createProject,
        openSampleWorld,
        reloadProject,
        closeProject,
        removeRecentProject,
        registerBeforeLeaveHandler,
        listNovelSources,
        readNovelSource,
      }}
    >
      {children}
    </ProjectContext.Provider>
  );
};

export function useProject(): ProjectContextType {
  const ctx = useContext(ProjectContext);
  if (!ctx) {
    throw new Error('useProject must be used within a ProjectProvider');
  }
  return ctx;
}
