import { EXCLUDED_SCAN_DIRS, normalizeRelativePath } from '@schema';
import { serializeMarkdownDocument } from '../core/frontmatter';
import type {
  EntryDocumentPayload,
  ProjectSnapshotData,
  ProjectStorage,
  RawFolderConfigFile,
  RawTextFile,
  SettingsRootDiscovery,
} from '../core/types';

// Vite の import.meta.glob でサンプル世界を再帰取り込み（ブラウザ単体開発・初回デモ用）
const sampleRootConfigModules = import.meta.glob('../../../templates/sample-world/shinlapedia.yaml', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const sampleSubFolderConfigModules = import.meta.glob(
  '../../../templates/sample-world/**/shinlapedia.yaml',
  {
    query: '?raw',
    import: 'default',
    eager: true,
  },
) as Record<string, string>;

const sampleMarkdownModules = import.meta.glob('../../../templates/sample-world/**/*.md', {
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

const EXCLUDED_SET = new Set<string>(EXCLUDED_SCAN_DIRS);

function extractSampleRelativePath(globKey: string): string {
  const marker = 'templates/sample-world/';
  const idx = globKey.indexOf(marker);
  return normalizeRelativePath(idx >= 0 ? globKey.slice(idx + marker.length) : globKey);
}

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
 * templates/sample-world の階層構造（shinlapedia.yaml + サブフォルダー）を完全再現する
 */
export class BundledSampleStorage implements ProjectStorage {
  readonly kind = 'bundled-sample' as const;
  private entries = new Map<string, string>();
  private rootConfigYaml: string | null = null;
  private folderConfigs: RawFolderConfigFile[] = [];
  private events: RawTextFile[] = [];
  private rulesets: RawTextFile[] = [];
  private initialized = false;

  private ensureInitialized(): void {
    if (this.initialized) return;
    this.rootConfigYaml = Object.values(sampleRootConfigModules)[0] ?? null;

    const folderCfgs: RawFolderConfigFile[] = [];
    for (const [key, content] of Object.entries(sampleSubFolderConfigModules)) {
      const rel = extractSampleRelativePath(key);
      if (rel === 'shinlapedia.yaml') continue;
      const dirRel = normalizeRelativePath(rel.replace(/\/shinlapedia\.yaml$/i, ''));
      if (dirRel) {
        folderCfgs.push({ dirRelativePath: dirRel, content });
      }
    }
    folderCfgs.sort((a, b) => a.dirRelativePath.localeCompare(b.dirRelativePath, 'ja'));
    this.folderConfigs = folderCfgs;

    for (const [key, content] of Object.entries(sampleMarkdownModules)) {
      const rel = extractSampleRelativePath(key);
      const topDir = rel.split('/')[0] ?? '';
      if (EXCLUDED_SET.has(topDir)) continue;
      this.entries.set(rel, content);
    }

    this.events = mapGlobToFiles(sampleEventModules);
    this.rulesets = mapGlobToFiles(sampleRulesetModules);
    this.initialized = true;
  }

  async discoverSettingsRoots(workspacePath: string): Promise<SettingsRootDiscovery> {
    const root = workspacePath || BUNDLED_SAMPLE_ROOT;
    return {
      workspacePath: root,
      status: 'standalone',
      candidates: [{ settingsRootPath: root, relativePath: '' }],
    };
  }

  async loadSnapshot(
    workspacePath: string,
    settingsRootPath?: string,
  ): Promise<ProjectSnapshotData> {
    this.ensureInitialized();
    const root = settingsRootPath || workspacePath || BUNDLED_SAMPLE_ROOT;
    return {
      workspacePath: workspacePath || root,
      settingsRootPath: root,
      operationMode: 'standalone',
      sourceKind: 'bundled-sample',
      rootConfigYaml: this.rootConfigYaml,
      folderConfigs: [...this.folderConfigs],
      entries: Array.from(this.entries.entries())
        .map(([relativePath, content]) => ({
          relativePath,
          fileName: relativePath.split('/').pop() ?? relativePath,
          content,
        }))
        .sort((a, b) => a.relativePath.localeCompare(b.relativePath, 'ja')),
      events: [...this.events],
      rulesets: [...this.rulesets],
    };
  }

  async writeEntry(_settingsRootPath: string, relativePath: string, content: string): Promise<void> {
    this.ensureInitialized();
    this.entries.set(normalizeRelativePath(relativePath), content);
  }

  async writeEntryDocument(
    settingsRootPath: string,
    relativePath: string,
    payload: EntryDocumentPayload,
  ): Promise<void> {
    const serialized = serializeMarkdownDocument(payload.metadata, payload.body);
    await this.writeEntry(settingsRootPath, relativePath, serialized);
  }

  async deleteEntry(_settingsRootPath: string, relativePath: string): Promise<void> {
    this.ensureInitialized();
    this.entries.delete(normalizeRelativePath(relativePath));
  }
}
