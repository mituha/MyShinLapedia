# 05_項目ページ描画とfrontmatter変換仕様

- 作成日: 2026-12-27
- 対象: `app/src/core/frontmatter.ts`, `app/src/core/markdown-bridge.ts`, `app/src/components/EntryViewer.tsx`, `schema/`
- 関連仕様: [01_データモデルと項目スキーマ仕様](./01_データモデルと項目スキーマ仕様.md), [02_アプリ設計とM1実装仕様](./02_アプリ設計とM1実装仕様.md), [04_プロジェクト構造とnovelaide併用仕様](./04_プロジェクト構造とnovelaide併用仕様.md)

## 1. 概要と 4 層パイプライン

MyShinLapedia の項目ページは、1 項目 1 Markdown の YAML frontmatter と本文から、プロフィール表・世界設定メタカード・人物相関図・被リンク一覧を動的に組み立てて表示する。

重要な設計原則として、**frontmatter の解析・正規化・相関図 DSL の生成は `novelaid-markdown` の内部には入れず、アプリ側（コア層＋`schema/`）で処理し、`novelaid-markdown` には本文と生成済み図表 DSL の描画のみを委譲**する 4 層構造を採用している。

```mermaid
flowchart LR
    Raw["1項目 Markdown 原文"] --> L1["Layer 1: frontmatter.ts\nparseMarkdownDocument()"]
    L1 --> FM["YAML frontmatter"]
    L1 --> Body["Markdown 本文"]
    FM --> L2["Layer 2: schema/\nZod検証・正規化\nフォルダー継承・場継承"]
    FM --> L3["Layer 3: markdown-bridge.ts\nbuildEntryRelationDsl()"]
    Index["プロジェクト全項目 Map\n(entryById)"] -. "相手 role・2ホップ関係" .-> L3
    L3 --> DSL["novelaidraw relation DSL"]
    Body --> Pre["preprocessWikiLinks()\n内部リンク前処理"]
    Pre --> NM1["NovelaidMarkdown\n(本文描画)"]
    DSL --> NM2["NovelaidMarkdown\n(```novelaid 描画)"]
    L2 --> Viewer["Layer 4: EntryViewer.tsx"]
    NM1 --> Viewer
    NM2 --> Viewer
```

---

## 2. 各レイヤーの責務と実装仕様

### Layer 1：Frontmatter 分離・シリアライズ（`app/src/core/frontmatter.ts`）

- `parseMarkdownDocument(raw: string)`:
  - 先頭の BOM を除去したうえで `^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n([\s\S]*))?$` にマッチさせ、`yaml` パッケージで YAML オブジェクトへパースする（ブラウザ・Tauri 双方で動作する Pure TypeScript 実装）。
  - frontmatter 欠落・非オブジェクト・YAML 構文エラー時は `parseError` を返しつつ、本文の表示は継続可能とする。
- `cleanFrontmatterObject()` / `serializeMarkdownDocument()`:
  - `novelaide` 流儀に合わせ、未知の frontmatter キーを破壊・削除せず保持したまま、`undefined`・空文字（`reading` 除く）・空配列の任意キーのみ整理して YAML 書き戻しを行う。

### Layer 2：スキーマ正規化・継承解決（`schema/`）

`EntryViewer.tsx` は、検証済み `frontmatter` とプロジェクト全体の文脈から以下の表示データを純粋関数で算出する。

- **プロフィール行**: `personProfileRows(fm.profile)`（`schema/person.ts`）により、性別・年齢・種族・役割・所属などを `{ field, label, value }[]` に変換する。
- **場（`fields`）の継承解決**: `resolveEntryFields(fm.id, fmMap)` により、自項目に定義が無い場（例: `mana`）を `place.within` の親項目を辿って解決し、継承元項目 ID（`inheritedFrom`）を付与する。
- **存在期間・有効期間**: `formatTimeSpan(fm.time, calendarsById)` により、プロジェクトの暦定義（`shinlapedia.yaml` の `calendars`）を用いて表示用文字列を生成する。
- **世界・出典・記録者**: `normalizeEntryWorlds()`・`getEntryAuthor()`・`getEntryUpdatedDate()`・`getEntrySources()` で統一フォーマットへ正規化する。

### Layer 3：WikiLink 前処理と人物相関図 DSL 生成（`app/src/core/markdown-bridge.ts`）

#### 3.1 WikiLink・相対 Markdown リンク前処理（`preprocessWikiLinks`）

- フェンスドコードブロック（```` ``` ```` / `~~~`）およびインラインコード（`` `...` ``）の内部を保護したうえで、通常テキスト内の以下を内部スキーム URL へ変換する。
  - `[[見出し語]]` / `[[見出し語|表示名]]` / `[[見出し語#節]]`
  - `[表示名](記事名.md)`（相対パスからベース名を取り出し NFC 正規化）
- 既存項目は `shinlapedia-entry:<encodedId>`、未作成項目は `shinlapedia-missing:<encodedId>` へ変換し、`<NovelaidMarkdown onLinkClick={...} />` で捕捉して項目遷移または新規項目作成モーダル起動へ振り分ける。

#### 3.2 人物相関図 DSL 生成（`buildEntryRelationDsl`）

`fm.relations` が 1 件以上ある場合、`novelaidraw` の `relation` ダイアグラム用 DSL 文字列を自動生成する。

1. **ノード登録**:
   - 中心ノード（現在表示中の項目）を `p0` として登録し、`color: "#38bdf8"` と `fm.profile?.role`（存在時）を付与する。
   - `fm.relations` の各 `target` を `entryById` で引き、見出し語（未作成なら `rel.target` そのまま）と相手側の `profile.role` を用いてノード登録する。
2. **エッジ生成（直接関係＋2 ホップ相互関係）**:
   - 中心ノード → 各 `target` へ `p0 --> p1 : "ラベル" [type: <type>]` を追加（`label` 未指定時は `RELATION_TYPE_LABELS[rel.type]` を使用）。
   - さらに各 `target` 側項目が持つ `relations` を参照し、**すでに図に含まれているノード同士を結ぶエッジ（2 ホップ目の相互関係）** も重複排除しつつ自動追加する。
3. **出力フォーマット**:

```text
---
title: セレス 関係図
---
relation

p0 "セレス" [role: "特任講師", color: "#38bdf8"]
p1 "魔法学園都市"

p0 --> p1 : "所属・教鞭をとる" [type: trust]
```

### Layer 4：項目ページの組み立てと `NovelaidMarkdown` 委譲（`app/src/components/EntryViewer.tsx`）

項目ページは上から次の順序でセクションを組み立てる。

1. スキーマ検証エラーバナー（存在時のみ）
2. パンくず（プロジェクト名 / カテゴリ / 見出し語）
3. ヘッダー（読み・見出し語・別読み・カテゴリ／世界／正史バッジ・タグ・記録者／更新日／フォルダー継承元／出典／正史メモ）
   - 先頭見出し（H1）ルビ・`reading`・`ruby` の優先順位で解決した代表ルビがカクヨム記法ルビ（例: `|藤野《ふじの》|京《きょう》`）の場合は、`<h1>` に漢字ごとの `<ruby>` を表示し、上部の重複 1 行読みは省略する。
   - 素の読みの場合は従来通り題名の上に 1 行表示する。別読み（2 番目以降の異なる読み）がある場合は「別読み: ...」として表示する。
   - ルビ解析は Tauri 実行時は Rust（`app/src-tauri/src/ruby.rs`：`analyze_entries_ruby`）を優先使用し、非 Tauri 環境では `schema/`（`novelaid-ruby`）へフォールバックする。
4. 世界設定メタカード（`place`・`time`・継承解決済み `fields`）
5. プロフィール表（`profileRows`）
6. **本文エリア**: 本文冒頭に題名（`strip_ruby(lemma)`）と一致する先頭 H1 見出しがある場合は重複表示を防ぐため除去（`stripDuplicateHeading`）したうえで、前処理済み本文を `<NovelaidMarkdown content={preprocessedBody} ... />` で描画
7. **関係セクション**:
   - `relationDsl` が生成された場合、```` ```novelaid\n${relationDsl}\n``` ```` として **別の `<NovelaidMarkdown />` インスタンス** へ渡し、`novelaidraw` プラグイン（ズーム・レイアウト切替・PNG/SVG 出力・テーマ追従）に描画を委譲する。
   - その直下に、項目リンクボタン・関係種別タグ・有効期間（`rel.valid`）付きのテキスト関係リストを表示する。
8. 関連・被リンク一覧（`collectBacklinks()` による本文リンク・関係・`within`・`relative` 参照の逆引き）

---

## 3. `novelaid-markdown` との責務境界および将来の切り出し指針

将来的に `novelaide` 側へ「frontmatter からの人物相関図・プロフィール表示」機能のみを移植・共有する場合の設計指針を以下に整理する（現時点では検討メモであり、コード分割は未実施）。

- **`novelaid-markdown` は描画専任のまま維持する**:
  - `novelaid-markdown` はチャット欄（frontmatter を持たない通常 Markdown）でも利用されるため、アプリ固有のスキーマやプロジェクト横断インデックスを持ち込まない。
  - 必要になった場合でも、`stripFrontmatter?: boolean` のような軽量オプション程度に留める。
- **解析・正規化・DSL 生成は `novelaid-frontmatter`（Pure TypeScript）として切り出す案を有力候補とする**:
  - React 非依存・Node 非依存の Pure TypeScript パッケージとして、frontmatter の分離・書き戻し・プロフィール抽出・`buildRelationDsl(current, { resolveTarget? })` を提供する。
  - `resolveTarget` を省略すれば **1 ファイル単体** で直接関係の相関図を生成でき、`novelaide` 側のメタデータキャッシュ（`tauri-plugin-novelaid-metadata` 等）を `resolveTarget` として渡せば **相手 `role` や 2 ホップ関係まで拡張**できる。
  - `novelaide` の `MarkdownPreview.tsx` では、分離した本文の末尾へ生成済み ```` ```novelaid ... ``` ```` ブロックを結合して既存の `<NovelaidMarkdown />` へ渡すだけで最小コスト導入が可能となる。

---

## 4. 編集方針（AI チャット主軸）と frontmatter 分離管理の設計方針

### 4.1 編集の将来方針（決定事項: 2026-12-27）

- **MyShinLapedia としては、将来的には本文・メタデータともにユーザーによる直接テキスト編集を行わず、AI チャット（内蔵エージェント／MCP ツール層）経由での編集を主軸とする。**
- 現行のソース直接編集 UI（`EntryEditor.tsx` における `draftRaw` 一括編集）は、内蔵エージェントおよび構造化ツール層が整うまでの過渡期実装（あるいは緊急微調整用のフォールバック）と位置づける。

### 4.2 `{ metadata, body }` 分離管理へ寄せる理由

AI チャット経由の編集を前提とした場合、現行の「未分離・Markdown 全文一括編集」ではなく、`novelaide` と同様の **`{ metadata, body }` 分離管理** を採用するメリットが圧倒的に大きい。

1. **AI による意図しない本文改変・省略の防止**:
   - 関係追加・魔力レベル更新・地図座標ピン固定などのメタデータ操作を構造化ツール（例: `update_entry_metadata` / `add_relation` / `pin_place_geo`）へ限定でき、本文（`body`）を一切書き換えずに安全更新できる。
2. **保護ガード（`canon.pinned` / `place.geo.pinned`）の構造的保証**:
   - 本文追記・推敲ツールからはメタデータを変更不可とすることで、作者が固定した正史・座標ピンを確実に保護できる。
3. **「提案・承認」レビュー体験の向上**:
   - 初期権限モード（提案・承認）において、**メタデータの構造化差分** と **本文のテキスト差分** を分離して提示でき、承認判断が容易になる。
4. **`novelaide` 統合との親和性**:
   - `novelaide` の `DocumentState { content, metadata }` とモデルが一致し、将来の内蔵プラグイン化がスムーズになる。

### 4.3 分離処理の配置（Rust vs Pure TypeScript）

- **データモデル契約**: アプリ内部およびツール層・`ProjectStorage` の契約は `{ metadata, body }` 分離モデルへ統一する方向とする。
- **分離・シリアライズ実装の正本**: MyShinLapedia 単独配布の間は、Zod スキーマ検証・検証 CLI（`scripts/validate.ts`）・ブラウザテストとの単一ソース性を維持するため、**Pure TypeScript 側（コア層／将来の `novelaid-frontmatter`）** に置く。
- **将来の `novelaide` 内蔵時**: `ProjectStorage` アダプタ層を `tauri-plugin-novelaid-fs`（Rust 分離）接続版へ差し替えることで、Rust バックエンド分離方式とも透過的に接続できる構造とする。
