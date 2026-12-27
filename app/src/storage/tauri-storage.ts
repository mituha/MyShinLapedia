import { invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';
import { serializeMarkdownDocument } from '../core/frontmatter';
import type {
  EntryDocumentPayload,
  NovelSourceItem,
  ProjectOperationMode,
  ProjectSnapshotData,
  ProjectStorage,
  SettingsRootDiscovery,
} from '../core/types';

interface RustTextFileEntry {
  file_name: string;
  content: string;
}

interface RustRelativeTextFileEntry {
  relative_path: string;
  file_name: string;
  content: string;
}

interface RustFolderConfigEntry {
  dir_relative_path: string;
  content: string;
}

interface RustProjectSnapshot {
  workspace_path: string;
  settings_root_path: string;
  operation_mode: string;
  root_config_yaml: string | null;
  folder_configs: RustFolderConfigEntry[];
  entries: RustRelativeTextFileEntry[];
  events: RustTextFileEntry[];
  rulesets: RustTextFileEntry[];
}

interface RustSettingsRootDiscovery {
  workspace_path: string;
  status: 'standalone' | 'attached' | 'multiple' | 'none';
  candidates: Array<{
    settings_root_path: string;
    relative_path: string;
  }>;
}

interface RustNovelSourceItem {
  relative_path: string;
  file_name: string;
  size_bytes: number;
}

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export async function resolveSampleWorldPathInTauri(): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  try {
    return await invoke<string | null>('resolve_sample_world_path');
  } catch {
    return null;
  }
}

export async function loadNativeSettings(): Promise<Record<string, unknown> | null> {
  if (!isTauriRuntime()) return null;
  try {
    return await invoke<Record<string, unknown>>('load_settings');
  } catch {
    return null;
  }
}

export async function saveNativeSettings(settings: Record<string, unknown>): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    await invoke('save_settings', { settings });
  } catch {
    // localStorage へフォールバック済み
  }
}

export async function resetNativeSettings(): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    await invoke('reset_settings');
  } catch {
    // 無視
  }
}

export async function getNativeSettingsPath(): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  try {
    return await invoke<string>('get_settings_path');
  } catch {
    return null;
  }
}

export class TauriProjectStorage implements ProjectStorage {
  readonly kind = 'tauri-fs' as const;

  async pickProjectDirectory(): Promise<string | null> {
    const selected = await open({
      directory: true,
      multiple: false,
      title: 'MyShinLapedia プロジェクト／小説フォルダーを選択',
    });
    if (typeof selected === 'string') {
      return selected;
    }
    return null;
  }

  async discoverSettingsRoots(workspacePath: string): Promise<SettingsRootDiscovery> {
    const res = await invoke<RustSettingsRootDiscovery>('discover_settings_roots', {
      workspacePath,
    });
    return {
      workspacePath: res.workspace_path,
      status: res.status,
      candidates: res.candidates.map((c) => ({
        settingsRootPath: c.settings_root_path,
        relativePath: c.relative_path,
      })),
    };
  }

  async initSettingsFolder(
    parentDir: string,
    folderName: string | null,
    title: string,
  ): Promise<string> {
    return await invoke<string>('init_settings_folder', {
      parentDir,
      folderName,
      title,
    });
  }

  async createProject(parentDir: string, name: string): Promise<string> {
    return await invoke<string>('create_world_project', { parentDir, name });
  }

  async loadSnapshot(
    workspacePath: string,
    settingsRootPath?: string,
  ): Promise<ProjectSnapshotData> {
    const snap = await invoke<RustProjectSnapshot>('load_project_snapshot', {
      workspacePath,
      settingsRootPath: settingsRootPath ?? null,
    });
    return {
      workspacePath: snap.workspace_path,
      settingsRootPath: snap.settings_root_path,
      operationMode: (snap.operation_mode === 'attached'
        ? 'attached'
        : 'standalone') as ProjectOperationMode,
      sourceKind: 'tauri-fs',
      rootConfigYaml: snap.root_config_yaml,
      folderConfigs: snap.folder_configs.map((fc) => ({
        dirRelativePath: fc.dir_relative_path,
        content: fc.content,
      })),
      entries: snap.entries.map((e) => ({
        relativePath: e.relative_path,
        fileName: e.file_name,
        content: e.content,
      })),
      events: snap.events.map((e) => ({ fileName: e.file_name, content: e.content })),
      rulesets: snap.rulesets.map((e) => ({ fileName: e.file_name, content: e.content })),
    };
  }

  async writeEntry(
    settingsRootPath: string,
    relativePath: string,
    content: string,
  ): Promise<void> {
    await invoke('write_entry_file', { settingsRootPath, relativePath, content });
  }

  async writeEntryDocument(
    settingsRootPath: string,
    relativePath: string,
    payload: EntryDocumentPayload,
  ): Promise<void> {
    const content = serializeMarkdownDocument(payload.metadata, payload.body);
    await this.writeEntry(settingsRootPath, relativePath, content);
  }

  async deleteEntry(settingsRootPath: string, relativePath: string): Promise<void> {
    await invoke('delete_entry_file', { settingsRootPath, relativePath });
  }

  async listNovelSources(
    workspacePath: string,
    settingsRootPath: string,
  ): Promise<NovelSourceItem[]> {
    const items = await invoke<RustNovelSourceItem[]>('list_novel_sources', {
      workspacePath,
      settingsRootPath,
    });
    return items.map((i) => ({
      relativePath: i.relative_path,
      fileName: i.file_name,
      sizeBytes: i.size_bytes,
    }));
  }

  async readNovelSource(
    workspacePath: string,
    settingsRootPath: string,
    relativePath: string,
  ): Promise<string> {
    return await invoke<string>('read_novel_source', {
      workspacePath,
      settingsRootPath,
      relativePath,
    });
  }
}
