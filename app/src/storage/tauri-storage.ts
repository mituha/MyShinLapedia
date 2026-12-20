import { invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';
import type { ProjectSnapshotData, ProjectStorage } from '../core/types';

interface RustTextFileEntry {
  file_name: string;
  content: string;
}

interface RustProjectSnapshot {
  root_path: string;
  world_yaml: string | null;
  entries: RustTextFileEntry[];
  events: RustTextFileEntry[];
  rulesets: RustTextFileEntry[];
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
    // 非 Tauri 環境や保存失敗時は localStorage へフォールバック済み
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
      title: 'MyShinLapedia プロジェクトフォルダを選択',
    });
    if (typeof selected === 'string') {
      return selected;
    }
    return null;
  }

  async createProject(parentDir: string, name: string): Promise<string> {
    return await invoke<string>('create_world_project', { parentDir, name });
  }

  async loadSnapshot(rootPath: string): Promise<ProjectSnapshotData> {
    const snap = await invoke<RustProjectSnapshot>('load_project_snapshot', {
      rootPath,
    });
    return {
      rootPath: snap.root_path,
      sourceKind: 'tauri-fs',
      worldYaml: snap.world_yaml,
      entries: snap.entries.map((e) => ({ fileName: e.file_name, content: e.content })),
      events: snap.events.map((e) => ({ fileName: e.file_name, content: e.content })),
      rulesets: snap.rulesets.map((e) => ({ fileName: e.file_name, content: e.content })),
    };
  }

  async writeEntry(rootPath: string, fileName: string, content: string): Promise<void> {
    await invoke('write_entry_file', { rootPath, fileName, content });
  }

  async deleteEntry(rootPath: string, fileName: string): Promise<void> {
    await invoke('delete_entry_file', { rootPath, fileName });
  }
}
