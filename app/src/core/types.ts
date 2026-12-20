import type {
  EntryFrontmatter,
  ProjectValidationResult,
  WorldConfig,
} from '@schema';

export interface RawTextFile {
  fileName: string;
  content: string;
}

export interface ProjectSnapshotData {
  rootPath: string;
  sourceKind: 'tauri-fs' | 'bundled-sample';
  worldYaml: string | null;
  entries: RawTextFile[];
  events: RawTextFile[];
  rulesets: RawTextFile[];
}

export interface LoadedEntry {
  /** 実際のファイル名（例: 魔法学園都市.md） */
  fileName: string;
  /** frontmatter.id（パース失敗時は拡張子なしファイル名） */
  id: string;
  /** 表示用見出し語 */
  lemma: string;
  /** 生の Markdown 全文（frontmatter 含む） */
  raw: string;
  /** frontmatter を除いた本文 */
  body: string;
  /** Zod 検証通過済みの frontmatter（エラー時は null） */
  frontmatter: EntryFrontmatter | null;
  /** パースまたはスキーマ検証エラー一覧 */
  errors: string[];
}

export interface LoadedProject {
  rootPath: string;
  sourceKind: 'tauri-fs' | 'bundled-sample';
  worldConfig: WorldConfig | null;
  entries: LoadedEntry[];
  validation: ProjectValidationResult;
}

/**
 * プロジェクトファイル I/O 抽象インターフェース
 * - Tauri 環境では Rust コマンド実装、ブラウザ／テスト時はインメモリ実装を差し替える
 */
export interface ProjectStorage {
  readonly kind: 'tauri-fs' | 'bundled-sample';
  pickProjectDirectory?(): Promise<string | null>;
  createProject?(parentDir: string, name: string): Promise<string>;
  loadSnapshot(rootPath: string): Promise<ProjectSnapshotData>;
  writeEntry(rootPath: string, fileName: string, content: string): Promise<void>;
  deleteEntry(rootPath: string, fileName: string): Promise<void>;
}
