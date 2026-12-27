# 06_frontmatter分離とEntryツール層仕様

- 作成日: 2026-12-27
- ステータス: Phase 1 実装中（`v0.5.0`）
- 対象: `app/src/core/frontmatter/`, `app/src/core/entry-tools.ts`, `app/src/core/types.ts`, `app/src/storage/`, `app/src/components/Layout/MetadataPanel.tsx`
- 関連仕様: [01_データモデルと項目スキーマ仕様](./01_データモデルと項目スキーマ仕様.md), [04_プロジェクト構造とnovelaide併用仕様](./04_プロジェクト構造とnovelaide併用仕様.md), [05_項目ページ描画とfrontmatter変換仕様](./05_項目ページ描画とfrontmatter変換仕様.md)

---

## 1. 背景と目的

MyShinLapedia は、将来的には **本文・メタデータともにユーザーによる直接テキスト編集を行わず、AI チャット（内蔵エージェント／MCP）経由での編集を主軸とする** 方針を採る。

この方針のもとで安全かつ拡張性の高い編集基盤を実現するため、現行の「Markdown 全文（`draftRaw`）一括編集」構造を改め、以下を満たす **`{ metadata, body }` 分離管理と Entry ツール層への一本化** を仕様化する。

1. **AI 編集の安全性**: メタデータ部分更新（関係追加・座標ピン固定・魔力更新等）から本文を隔離し、本文編集からは `canon.pinned` / `place.geo.pinned` 等の保護済みメタデータを構造的に守る。
2. **「提案・承認」レビューの共通化**: 初期権限モード（提案・承認）において、メタデータの構造化差分と本文のテキスト差分を分離してプレビュー・承認できる統一データ契約（`EntryChangeProposal`）を定める。
3. **将来の切り出しと `novelaide` 内蔵**: Pure TypeScript（React / Tauri 非依存）のモジュールをまず `app/src/core/frontmatter/` 内に整理して育て、API 安定後に独立パッケージ `novelaid-frontmatter` として切り出せる境界を保つ。また、`ProjectStorage` を `{ metadata, body }` 互換にすることで、将来の `novelaide`（`tauri-plugin-novelaid-fs`）内蔵時の透過接続を可能にする。

---

## 2. アーキテクチャ全体像

```mermaid
flowchart TB
    subgraph Callers["操作元（すべて Entry ツール層へ一本化）"]
        AI["内蔵 AI チャット"]
        MCP["外部 MCP サーバー"]
        Views["地図ビュー / 歴史ビュー"]
        UI["現行 UI（新規作成・過渡期ソース編集）"]
    end

    subgraph ToolLayer["Entry ツール層 (app/src/core/entry-tools.ts)"]
        Ops["proposeCreateEntry / proposeUpdateMetadata\nproposeUpdateBody / proposeUpsertRelation\nproposeUpdatePlaceGeo"]
        Guard["pinned 保護ガード & Zod スキーマ検証"]
        Proposal["EntryChangeProposal\n(metadataDiffs + bodyDiffs)"]
        Apply["applyEntryProposal()"]
        Ops --> Guard --> Proposal --> Apply
    end

    subgraph FMCore["Pure TS Frontmatter 層 (app/src/core/frontmatter/)"]
        Parse["parse.ts: 分離・書き戻し（未知キー保持）"]
        Patch["patch.ts: 部分パッチマージ・pinned 保護"]
        Diff["diff.ts: メタデータ構造化差分・本文行差分"]
        Rel["relation-dsl.ts: novelaidraw 相関図 DSL 生成"]
    end

    subgraph Storage["ProjectStorage 抽象"]
        Tauri["TauriProjectStorage\n(serialize → Rust write_entry_file)"]
        Sample["BundledSampleStorage\n(インメモリ)"]
        Novelaid["将来の novelaide アダプタ\n(tauri-plugin-novelaid-fs へ直接接続)"]
    end

    AI --> Ops
    MCP --> Ops
    Views --> Ops
    UI --> Ops
    ToolLayer --> FMCore
    Apply --> Storage
```

---

## 3. Pure TS Frontmatter モジュール仕様（`app/src/core/frontmatter/`）

React・Tauri・Node 固有 API に一切依存しない Pure TypeScript モジュールとして `app/src/core/frontmatter/` に配置する（将来的に独立パッケージ `novelaid-frontmatter` として切り出す対象）。

### 3.1 ファイル構成と責務

| ファイル | 主な関数・型 | 責務 |
| :--- | :--- | :--- |
| `parse.ts` | `parseMarkdownDocument`, `serializeMarkdownDocument`, `cleanFrontmatterObject` | YAML frontmatter と本文の分離・書き戻し。未知の frontmatter キーを保持し、空文字（`reading` 除く）・空配列の任意キーを整理 |
| `patch.ts` | `mergeMetadataPatch`, `checkPinnedProtection` | ネスト項目（`place` / `time` / `fields` / `canon` / `profile`）の部分マージ、`null` 指定による任意キー削除、`updated_at` / `generated` 更新、`pinned` 保護チェック |
| `diff.ts` | `diffMetadata`, `diffBodyLines` | メタデータのフィールドパス単位の構造化差分（`added` / `modified` / `removed`）と、本文の行単位差分（`BodyDiffHunk[]`）の算出 |
| `relation-dsl.ts` | `buildRelationDsl` | `relations` から `novelaidraw` の `relation` DSL を生成。`LoadedEntry` 非依存とし、任意の `resolveTarget?: (targetId: string) => RelationTargetInfo \| undefined` を省略時は単体動作、指定時は相手 `role` と 2 ホップ相互エッジを解決 |
| `index.ts` | バレルエクスポート | 公開 API の単一入口 |

### 3.2 `pinned` 保護ガードの規則

- `canon.pinned === true` の項目に対して、正史に関わるメタデータ変更（`id` / `lemma` / `category` / `place` / `time` / `fields` / `relations` / `canon` 等）を行う場合、`allowPinnedOverride: true` が明示されない限り `blockedByPin = true` として自動適用を拒否する。
- `place.geo.pinned === true` の項目に対して `place.geo` の座標を上書きする場合も、同様に `allowPinnedOverride: true` が無ければ `blockedByPin = true` とする（地図自動レイアウト再生成や AI 提案による意図しない座標移動を防止）。
- 本文編集ツール（`proposeUpdateBody`）はメタデータを一切変更しないため、`canon.pinned` を破壊しない（ただし `canon.pinned === true` の項目本文を AI が変更する場合も、初期権限「提案・承認」では必ず差分レビューを通す）。

---

## 4. データモデル拡張と `ProjectStorage` 契約

### 4.1 `LoadedEntry` と `EntryDocumentPayload`

`app/src/core/types.ts` において、未知キーを含む元の frontmatter オブジェクトと本文を明示的に保持する。

```ts
export interface EntryDocumentPayload {
  /** 未知キーを含む YAML frontmatter オブジェクト */
  metadata: Record<string, unknown>;
  /** frontmatter を除いた Markdown 本文 */
  body: string;
}

export interface LoadedEntry {
  relativePath: string;
  folderPath: string;
  fileName: string;
  id: string;
  lemma: string;
  /** 生の Markdown 全文（フォールバック・検証用） */
  raw: string;
  /** 未知キーを保持した元の frontmatter オブジェクト（パース失敗時は null） */
  rawFrontmatter: Record<string, unknown> | null;
  /** frontmatter を除いた本文 */
  body: string;
  /** フォルダー継承と互換補完・Zod 検証を通過した frontmatter */
  frontmatter: EntryFrontmatter | null;
  inheritedFromDir: string | null;
  errors: string[];
}
```

### 4.2 `ProjectStorage` の `{ metadata, body }` 互換化

- `ProjectStorage` に `writeEntryDocument(settingsRootPath: string, relativePath: string, payload: EntryDocumentPayload): Promise<void>` を追加する。
- **MyShinLapedia 単独版（`TauriProjectStorage` / `BundledSampleStorage`）**: `serializeMarkdownDocument(payload.metadata, payload.body)` で結合し、既存の安全な書き込み口（設定ルート内限定・`shinlapedia.yaml` 保護）へ渡す。
- **将来の `novelaide` 内蔵版**: `tauri-plugin-novelaid-fs` の `{ content, metadata }` 保存 API へ直接接続し、Rust 分離バックエンドと透過的に連携する。

---

## 5. Entry ツール層仕様（`app/src/core/entry-tools.ts`）

すべての項目変更（内蔵 AI チャット・外部 MCP・地図／歴史ビュー・UI）を単一のツール層へ集約する。

### 5.1 変更提案モデル（`EntryChangeProposal`）

```ts
export type EntryToolOperation =
  | 'create_entry'
  | 'update_metadata'
  | 'update_body'
  | 'upsert_relation'
  | 'remove_relation'
  | 'update_place_geo'
  | 'replace_raw';

export interface MetadataDiffItem {
  path: string; // 例: "place.geo.lat", "relations[1]", "fields.mana.level"
  kind: 'added' | 'modified' | 'removed';
  before?: unknown;
  after?: unknown;
}

export interface BodyDiffHunk {
  kind: 'context' | 'added' | 'removed';
  lineNumberBefore?: number;
  lineNumberAfter?: number;
  text: string;
}

export interface EntryChangeProposal {
  id: string;
  entryId: string;
  relativePath: string;
  targetRelativePath: string;
  operation: EntryToolOperation;
  summary: string;
  actor: string;
  metadataDiffs: MetadataDiffItem[];
  bodyDiffs: BodyDiffHunk[];
  validationErrors: string[];
  validationWarnings: string[];
  blockedByPin: boolean;
  nextPayload: EntryDocumentPayload;
}
```

### 5.2 提供ツール関数

- `proposeCreateEntry(project, input)`: カテゴリから格納先フォルダーと `novelaide` 互換タグを自動決定し、新規項目の `EntryChangeProposal` を生成。
- `proposeUpdateMetadata(project, entryId, patch, options)`: 本文（`body`）を一切変更せず `rawFrontmatter` へ部分パッチを適用し、フォルダー継承＋Zod 検証・`pinned` チェック・`metadataDiffs` を算出。
- `proposeUpdateBody(project, entryId, nextBody, options)`: メタデータを一切変更せず `body` のみを更新し、`bodyDiffs` を算出。
- `proposeUpsertRelation(project, entryId, relation, options)` / `proposeRemoveRelation(project, entryId, target, options)`: `relations` 配列に対する構造化操作。
- `proposeUpdatePlaceGeo(project, entryId, geo, options)`: 地図ビューのピン移動・固定操作向けの特化ツール。
- `applyEntryProposal(storage, project, proposal)`: `validationErrors.length === 0` かつ `!proposal.blockedByPin` の場合のみ `writeEntryDocument`（ID 変更時は旧ファイル削除含む）で永続化する。

### 5.3 右ペイン「メタデータパネル（ハイブリッド構成）」との接続

`v0.5.0` では、本ツール層の最初の UI 消費者として右ペインに `MetadataPanel` を配置する。スキーマの今後の進化に柔軟に対応するため、**ハイブリッド構成** を採用する。

- **構造化サマリー＋クイック保護トグル**:
  - 選択中項目の基本情報・フォルダー継承元・タグ・場所／時間／場／関係・未知キー（`novelaide` 互換保持）を俯瞰表示する。
  - `canon.pinned`（正史固定）・`canon.publishable`（公開可否）・`place.geo.pinned`（座標ピン固定）を `proposeUpdateMetadata` → `applyEntryProposal` 経由で本文を触らずワンクリック切替できる。
- **プレーン YAML 編集部（frontmatter 専用・リアルタイム検証付き）**:
  - 現在の `rawFrontmatter` をプレーンな YAML テキストとして編集し、リアルタイムに YAML パース＋フォルダー継承＋Zod スキーマ検証を行ったうえで、ツール層経由で **本文（`body`）を一切変更せずに frontmatter のみ適用** できる。

---

## 6. 段階的実装ロードマップ

| Phase | 内容 | 実施タイミング |
| :--- | :--- | :--- |
| **Phase 1（コア基盤）** | `app/src/core/frontmatter/`（`parse` / `patch` / `diff` / `relation-dsl`）、`LoadedEntry.rawFrontmatter`、`ProjectStorage.writeEntryDocument`、`entry-tools.ts` と単体テストを実装 | 次マイルストーン開始時 |
| **Phase 2（承認 UI・閲覧主軸化）** | `EntryChangeReviewModal`（構造化メタデータ差分＋本文差分＋検証結果の承認 UI）を実装し、既定表示を閲覧（`view`）へ整理（現行 `EntryEditor` は過渡期・緊急用ソース編集へ） | M2（地図・歴史ビュー）または M3（内蔵 AI チャット）と同時 |
| **Phase 3（外部切り出し・統合）** | `app/src/core/frontmatter/` を独立パッケージ `novelaid-frontmatter` として切り出し、`novelaide` の `MarkdownPreview.tsx` への相関図導入および `novelaide` 内蔵アダプタ接続を実施 | API 安定後 |
