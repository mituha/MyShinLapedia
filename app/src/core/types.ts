import type {
  EntryFrontmatter,
  EntryRubyAnalysis,
  FolderConfig,
  ProjectValidationResult,
  RootShinlapediaConfig,
} from '@schema';

export type ProjectOperationMode = 'standalone' | 'attached';

export interface RawTextFile {
  fileName: string;
  content: string;
}

export interface RelativeRawTextFile {
  relativePath: string;
  fileName: string;
  content: string;
}

export interface RawFolderConfigFile {
  dirRelativePath: string;
  content: string;
}

export interface SettingsRootCandidate {
  settingsRootPath: string;
  relativePath: string;
}

export interface SettingsRootDiscovery {
  workspacePath: string;
  status: 'standalone' | 'attached' | 'multiple' | 'none';
  candidates: SettingsRootCandidate[];
}

export interface NovelSourceItem {
  relativePath: string;
  fileName: string;
  sizeBytes: number;
}

export interface ProjectSnapshotData {
  workspacePath: string;
  settingsRootPath: string;
  operationMode: ProjectOperationMode;
  sourceKind: 'tauri-fs' | 'bundled-sample';
  rootConfigYaml: string | null;
  folderConfigs: RawFolderConfigFile[];
  entries: RelativeRawTextFile[];
  events: RawTextFile[];
  rulesets: RawTextFile[];
}

export interface EntryDocumentPayload {
  /** 未知キーを含む YAML frontmatter オブジェクト */
  metadata: Record<string, unknown>;
  /** frontmatter を除いた Markdown 本文 */
  body: string;
}

export interface LoadedEntry {
  /** 設定ルートからの相対パス（例: 地名/魔法学園都市.md） */
  relativePath: string;
  /** 格納フォルダー相対パス（ルート直下は ""） */
  folderPath: string;
  /** 実際のファイル名（例: 魔法学園都市.md） */
  fileName: string;
  /** frontmatter.id（パース失敗時は拡張子なしファイル名） */
  id: string;
  /** 表示用見出し語 */
  lemma: string;
  /** 生の Markdown 全文（frontmatter 含む） */
  raw: string;
  /** 未知キーを保持した元の frontmatter オブジェクト（パース失敗時は null） */
  rawFrontmatter: Record<string, unknown> | null;
  /** frontmatter を除いた本文 */
  body: string;
  /** フォルダー継承と互換補完・Zod 検証を通過した frontmatter（エラー時は null） */
  frontmatter: EntryFrontmatter | null;
  /** ルビ解析結果（Tauri 実行時は Rust 優先、非 Tauri は Pure TS フォールバック） */
  rubyAnalysis: EntryRubyAnalysis;
  /** 継承に効いたフォルダー相対パス（未継承なら null） */
  inheritedFromDir: string | null;
  /** パースまたはスキーマ検証エラー一覧 */
  errors: string[];
}

export interface LoadedProject {
  /** 互換エイリアス（settingsRoot と同値） */
  rootPath: string;
  workspaceRoot: string;
  settingsRoot: string;
  operationMode: ProjectOperationMode;
  sourceKind: 'tauri-fs' | 'bundled-sample';
  worldConfig: RootShinlapediaConfig | null;
  folderConfigs: Map<string, FolderConfig>;
  entries: LoadedEntry[];
  validation: ProjectValidationResult;
}

/**
 * プロジェクトファイル I/O 抽象インターフェース
 * - Tauri 環境では Rust コマンド実装、ブラウザ／テスト時はインメモリ実装を差し替える
 * - 書き込みは settingsRoot 配下に厳格限定される
 */
export interface ProjectStorage {
  readonly kind: 'tauri-fs' | 'bundled-sample';
  pickProjectDirectory?(): Promise<string | null>;
  discoverSettingsRoots?(workspacePath: string): Promise<SettingsRootDiscovery>;
  initSettingsFolder?(
    parentDir: string,
    folderName: string | null,
    title: string,
  ): Promise<string>;
  createProject?(parentDir: string, name: string): Promise<string>;
  loadSnapshot(workspacePath: string, settingsRootPath?: string): Promise<ProjectSnapshotData>;
  writeEntry(settingsRootPath: string, relativePath: string, content: string): Promise<void>;
  /** { metadata, body } 分離ペイロードで安全に書き込む（将来の novelaide Rust 分離バックエンド互換） */
  writeEntryDocument?(
    settingsRootPath: string,
    relativePath: string,
    payload: EntryDocumentPayload,
  ): Promise<void>;
  deleteEntry(settingsRootPath: string, relativePath: string): Promise<void>;
  listNovelSources?(workspacePath: string, settingsRootPath: string): Promise<NovelSourceItem[]>;
  readNovelSource?(
    workspacePath: string,
    settingsRootPath: string,
    relativePath: string,
  ): Promise<string>;
}
