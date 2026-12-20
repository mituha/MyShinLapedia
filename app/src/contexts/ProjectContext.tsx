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
import {
  extractProjectFolderName,
  isSameProjectPath,
  removeRecentProjectItem,
  upsertRecentProject,
  type RecentProjectItem,
} from '../core/recent-projects';
import type { LoadedProject, ProjectStorage } from '../core/types';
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
  openLauncher: () => void;
  closeLauncher: () => void;
  pickDirectory: () => Promise<string | undefined>;
  openProject: (path: string, customName?: string, preferredEntryId?: string) => Promise<void>;
  createProject: (parentDir: string, name: string) => Promise<string | undefined>;
  openSampleWorld: () => Promise<void>;
  reloadProject: (preferredEntryId?: string) => Promise<void>;
  closeProject: () => Promise<void>;
  removeRecentProject: (path: string) => void;
  registerBeforeLeaveHandler: (handler: (() => Promise<void> | void) | null) => void;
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
  const { settings } = useSettings();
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

  const beforeLeaveHandlerRef = useRef<(() => Promise<void> | void) | null>(null);
  const initializedRef = useRef(false);

  const projectPath = project?.rootPath ?? null;
  const projectName = project?.worldConfig?.title ?? (projectPath ? extractProjectFolderName(projectPath) : null);

  const registerBeforeLeaveHandler = useCallback(
    (handler: (() => Promise<void> | void) | null) => {
      beforeLeaveHandlerRef.current = handler;
    },
    [],
  );

  // Tauri バージョン取得
  useEffect(() => {
    if (!inTauri) return;
    getVersion()
      .then((ver) => {
        if (ver) setAppVersion(ver);
      })
      .catch(() => {
        // package.json バージョンを維持
      });
  }, [inTauri]);

  // ウィンドウタイトル同期
  useEffect(() => {
    const versionStr = appVersion ? ` v${appVersion}` : '';
    const projStr = projectName ? ` - ${projectName}` : '';
    const title = `MyShinLapedia${versionStr}${projStr}`;
    document.title = title;
    if (inTauri) {
      getCurrentWindow()
        .setTitle(title)
        .catch(() => {
          // 無視
        });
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

  const runBeforeLeave = useCallback(async () => {
    if (beforeLeaveHandlerRef.current) {
      await beforeLeaveHandlerRef.current();
    }
  }, []);

  const loadWithStorage = useCallback(
    async (
      storage: ProjectStorage,
      rootPath: string,
      options?: { recordHistory?: boolean; customName?: string },
    ) => {
      setLoading(true);
      setLoadError(null);
      try {
        const snapshot = await storage.loadSnapshot(rootPath);
        const loaded = buildLoadedProject(snapshot);
        setActiveStorage(storage);
        setProject(loaded);
        setIsLauncherOpen(false);

        const displayName =
          options?.customName ??
          loaded.worldConfig?.title ??
          extractProjectFolderName(loaded.rootPath);

        if (storage.kind === 'tauri-fs') {
          try {
            localStorage.setItem(CURRENT_PROJECT_KEY, loaded.rootPath);
          } catch {
            // 無視
          }
          if (options?.recordHistory !== false) {
            addRecentProject(displayName, loaded.rootPath);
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

  const openProject = useCallback(
    async (path: string, customName?: string) => {
      if (project && !isSameProjectPath(project.rootPath, path)) {
        await runBeforeLeave();
      }
      if (path === BUNDLED_SAMPLE_ROOT && bundledStorageRef.current) {
        await loadWithStorage(bundledStorageRef.current, BUNDLED_SAMPLE_ROOT, {
          recordHistory: false,
          customName,
        });
        return;
      }
      if (!tauriStorageRef.current) {
        notify('ローカルフォルダを開くにはデスクトップアプリ（Tauri）で起動してください。', 'warning');
        return;
      }
      await loadWithStorage(tauriStorageRef.current, path, {
        recordHistory: true,
        customName,
      });
    },
    [loadWithStorage, notify, project, runBeforeLeave],
  );

  const createProject = useCallback(
    async (parentDir: string, name: string): Promise<string | undefined> => {
      if (!tauriStorageRef.current) {
        notify('新規プロジェクトフォルダの作成はデスクトップアプリ（Tauri）で利用できます。', 'warning');
        return undefined;
      }
      if (project) {
        await runBeforeLeave();
      }
      try {
        const createdPath = await tauriStorageRef.current.createProject(parentDir, name);
        await loadWithStorage(tauriStorageRef.current, createdPath, {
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
        await loadWithStorage(tauriStorageRef.current, samplePath, { recordHistory: true });
        return;
      }
    }
    if (bundledStorageRef.current) {
      await loadWithStorage(bundledStorageRef.current, BUNDLED_SAMPLE_ROOT, {
        recordHistory: false,
      });
    }
  }, [inTauri, loadWithStorage, project, runBeforeLeave]);

  const reloadProject = useCallback(async () => {
    if (!project || !activeStorage) return;
    const snapshot = await activeStorage.loadSnapshot(project.rootPath);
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

  // 初回起動処理: 設定に応じて前回プロジェクトを復元、または全画面ランチャーを表示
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
            await loadWithStorage(tauriStorageRef.current, lastPath, { recordHistory: false });
            return;
          } catch {
            // 移動・削除されていた場合はランチャーを表示
          }
        }
      }
      setIsLauncherOpen(true);
    })();
  }, [inTauri, loadWithStorage, settings.startupBehavior]);

  const openLauncher = useCallback(() => setIsLauncherOpen(true), []);
  const closeLauncher = useCallback(() => {
    if (project) {
      setIsLauncherOpen(false);
    }
  }, [project]);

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
        openLauncher,
        closeLauncher,
        pickDirectory,
        openProject,
        createProject,
        openSampleWorld,
        reloadProject,
        closeProject,
        removeRecentProject,
        registerBeforeLeaveHandler,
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
