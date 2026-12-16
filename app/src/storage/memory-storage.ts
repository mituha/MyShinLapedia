import type { ProjectSnapshotData, ProjectStorage, RawTextFile } from '../core/types';

// Vite の import.meta.glob でサンプル世界をバンドル取り込み（ブラウザ単体開発・初回デモ用）
const sampleWorldYamlModules = import.meta.glob('../../../templates/sample-world/world.yaml', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const sampleEntryModules = import.meta.glob('../../../templates/sample-world/entries/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const sampleEventModules = import.meta.glob('../../../templates/sample-world/events/*.yaml', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const sampleRulesetModules = import.meta.glob('../../../templates/sample-world/rulesets/*.yaml', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

function mapGlobToFiles(globMap: Record<string, string>): RawTextFile[] {
  return Object.entries(globMap)
    .map(([fullPath, content]) => ({
      fileName: fullPath.split('/').pop() ?? fullPath,
      content,
    }))
    .sort((a, b) => a.fileName.localeCompare(b.fileName, 'ja'));
}

export const BUNDLED_SAMPLE_ROOT = 'bundled://templates/sample-world';

/**
 * ブラウザプレビュー・デモ・単体テスト用のインメモリストレージ
 * 初回ロード時に templates/sample-world の内容をロードし、編集・作成・削除をメモリ上で保持する
 */
export class BundledSampleStorage implements ProjectStorage {
  readonly kind = 'bundled-sample' as const;
  private entries = new Map<string, string>();
  private worldYaml: string | null = null;
  private events: RawTextFile[] = [];
  private rulesets: RawTextFile[] = [];
  private initialized = false;

  private ensureInitialized(): void {
    if (this.initialized) return;
    const worldEntries = Object.values(sampleWorldYamlModules);
    this.worldYaml = worldEntries[0] ?? null;
    for (const file of mapGlobToFiles(sampleEntryModules)) {
      this.entries.set(file.fileName, file.content);
    }
    this.events = mapGlobToFiles(sampleEventModules);
    this.rulesets = mapGlobToFiles(sampleRulesetModules);
    this.initialized = true;
  }

  async loadSnapshot(rootPath: string): Promise<ProjectSnapshotData> {
    this.ensureInitialized();
    return {
      rootPath: rootPath || BUNDLED_SAMPLE_ROOT,
      sourceKind: 'bundled-sample',
      worldYaml: this.worldYaml,
      entries: Array.from(this.entries.entries())
        .map(([fileName, content]) => ({ fileName, content }))
        .sort((a, b) => a.fileName.localeCompare(b.fileName, 'ja')),
      events: [...this.events],
      rulesets: [...this.rulesets],
    };
  }

  async writeEntry(_rootPath: string, fileName: string, content: string): Promise<void> {
    this.ensureInitialized();
    this.entries.set(fileName, content);
  }

  async deleteEntry(_rootPath: string, fileName: string): Promise<void> {
    this.ensureInitialized();
    this.entries.delete(fileName);
  }
}
