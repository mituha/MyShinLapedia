import { invoke } from '@tauri-apps/api/core';
import type { EntryRubyAnalysis } from '@schema';
import { isTauriRuntime } from '../storage/tauri-storage';
import type { LoadedEntry, LoadedProject } from './types';

interface RustEntryRubyInput {
  entryId: string;
  lemma: string;
  reading: string | null;
  rubyItems: string[];
  body: string;
}

function toRubyItems(ruby: string | string[] | undefined): string[] {
  if (!ruby) return [];
  return Array.isArray(ruby) ? ruby : [ruby];
}

/**
 * Tauri 実行時（Rust 使用可能時）は app/src-tauri/src/ruby.rs の `analyze_entries_ruby` で
 * 全項目のルビ解析・HTML 変換・親文字一致検証を一括実行し、LoadedProject へ反映する。
 * 非 Tauri 環境（ブラウザ単独・Vitest 等）では buildLoadedProject で算出済みの TS 結果をそのまま返す。
 */
export async function hydrateProjectRubyAnalysis(project: LoadedProject): Promise<LoadedProject> {
  if (!isTauriRuntime() || project.entries.length === 0) {
    return project;
  }

  const inputs: RustEntryRubyInput[] = project.entries.map((entry) => ({
    entryId: entry.id,
    lemma: entry.lemma,
    reading: entry.frontmatter?.reading || null,
    rubyItems: toRubyItems(entry.frontmatter?.ruby),
    body: entry.body,
  }));

  try {
    const rustResults = await invoke<EntryRubyAnalysis[]>('analyze_entries_ruby', {
      items: inputs,
    });
    const byId = new Map<string, EntryRubyAnalysis>(
      rustResults.map((res) => [res.entryId, res]),
    );

    const nextEntries: LoadedEntry[] = project.entries.map((entry) => {
      const rustAnalysis = byId.get(entry.id);
      if (!rustAnalysis) return entry;
      return {
        ...entry,
        rubyAnalysis: rustAnalysis,
      };
    });

    return {
      ...project,
      entries: nextEntries,
    };
  } catch (err) {
    // Rust 呼び出し失敗時は TS フォールバック結果を維持して動作継続
    console.warn('[ruby-runtime] Rust analyze_entries_ruby fallback to TS:', err);
    return project;
  }
}
