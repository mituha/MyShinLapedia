# 04_プロジェクト構造とnovelaide併用仕様

- 作成日: 2026-12-23
- 対象 Issue: [GitHub Issue #1: プロジェクト構造の再検討（再帰走査・shinlapedia.yaml・novelaide併用）](https://github.com/mituha/MyShinLapedia/issues/1)
- 方針決定: 旧 `world.yaml` の互換維持は行わず、`shinlapedia.yaml` ベースの構造へ一本化する（2026-12-23 開発者決定）。

---

## 1. 運用形態とフォルダー非依存の原則

フォルダー名そのものには依存せず、**`shinlapedia.yaml` の配置** によって管理範囲と運用形態を判定する。

1. **単独形態 (`standalone`)**:
   - 開いたワークスペースフォルダー（`workspaceRoot`）直下に `shinlapedia.yaml` が存在する形態。
   - `settingsRoot === workspaceRoot` となり、ルート全体が設定管理対象となる。
2. **小説プロジェクト併用形態 (`attached`)**:
   - `novelaide` の小説プロジェクトフォルダーを `workspaceRoot` として開き、その配下の子フォルダー（例: `settings/`, `world/`, `資料/` など任意名）に `shinlapedia.yaml` が置かれる形態。
   - **書き込みスコープ分離**: 書き込み・作成・削除を許可するのは `settingsRoot` 配下のみとし、`workspaceRoot` の小説本文エリアは **読み取り専用** とする。

---

## 2. `shinlapedia.yaml` の役割と設定ルート解決順

`type: project` のような種別宣言は設けず、**置き場所（最外側かサブフォルダーか）と記述されたキー** で役割を区別する。

### 2.1 最外側 `shinlapedia.yaml`（設定ルート）
- プロジェクト全体設定（`schema_version`, `title`, `subtitle?`, `description?`, `author?`, `default_world`, `worlds[]`, `calendars[]`, `seed?`）を記述する。
- 任意で `categoryFolders`（カテゴリ→格納フォルダー相対パス対応マップ）およびルート自身のフォルダー既定値も記述できる。

### 2.2 サブフォルダー `shinlapedia.yaml`
- そのフォルダー配下の役割・既定値を記述する。
  - `label?`（表示ラベル）, `description?`, `icon?`, `order?`（並び順）, `category?`, `tagGroups?`, `exclude?`
  - `defaults?`: `{ world?, tags?, status?, canon?, place?: { within? }, fields? }`

### 2.3 設定ルートの 4 段階解決順
1. **明示指定**: アプリ設定（`projectSettingsRootMap`）にワークスペースごとの設定ルートが保存されており実在するならそれを使用する。
2. **単独形態**: 開いたフォルダー直下に `shinlapedia.yaml` があればそこを設定ルートとする。
3. **小説プロジェクト併用形態**: 子フォルダー配下（最大深度 6・隠し／除外ディレクトリ無視）に `shinlapedia.yaml` がある場合、
   - 1 件のみなら自動採用。
   - 複数件あれば「設定フォルダー選択モーダル」でユーザーに選択させ、結果をアプリ設定へ保存する。
4. **未発見**: いずれも見つからない場合は「設定フォルダーの新規作成」ダイアログを提案する（単独形態または任意名のサブフォルダーを作成）。

---

## 3. 再帰走査・除外規則・フォルダー継承

### 3.1 再帰走査と除外規則
- 設定ルート配下を最大深度 `16` で再帰走査する（シンボリックリンク非追従で循環防止）。
- 以下のパスは走査から除外する:
  - `.` 始まりの隠しファイル・フォルダー（`.shinlapedia/`, `.git/`, `.vscode/` 等）
  - `node_modules/`, `target/`, `dist/`
  - 構造化データ専用フォルダー（`events/`, `rulesets/`, `maps/`, `snapshots/`）※ `events/*.yaml`・`rulesets/*.yaml` はそれぞれ専用ローダーで読み込む
  - 予約名ファイル（`shinlapedia.yaml`）
  - サブフォルダー `shinlapedia.yaml` に `exclude: true` が設定されている配下

### 3.2 項目判定と相対パス保持
- 設定ルート配下の `.md` ファイルのうち、YAML frontmatter を持ち、`id` / `lemma` / `title` / `name` / `category` / `tags` / `tag` / `tagGroups` のいずれかを含むものを項目（Entry）として認識する。
- frontmatter の無い `README.md` 等の説明ファイルはエラーにせずスキップする。
- 全項目は設定ルートからの `/` 区切り相対パス `relativePath`（例: `地名/魔法学園都市.md`）を保持し、編集・保存時は同じ相対パスへ書き戻す。

### 3.3 フォルダー記述の継承と新規項目の配置
- **継承優先順**: ルート `shinlapedia.yaml` ＜ 親サブフォルダー ＜ 直近の親サブフォルダー ＜ 項目自身の frontmatter。
- **新規項目の格納先決定順**:
  1. サブフォルダー `shinlapedia.yaml` で `category` が一致するフォルダー（複数時は `order` 昇順）
  2. ルート `shinlapedia.yaml` の `categoryFolders[category]`
  3. 組み込み既定名（`人物`, `地名`, `組織`, `世界観`, `種族・生物`, `道具・アイテム`→`アイテム`, `技能・魔法`→`魔法`, `現象・出来事`→`出来事`, その他→設定ルート直下）
  - 新規作成モーダルでは提案先を確認・変更可能。
- **項目移動時のカテゴリ追随**: 項目自身の `category` は自動改変せず維持し、移動先フォルダーの `category` と異なる場合は検証レポートで `info` 通知する。

---

## 4. システム用フォルダー（`.shinlapedia/`）の予約と退避

- 設定ルート直下の `.shinlapedia/` を中間生成物（索引キャッシュ・生成マップ等）用のシステムフォルダーとして予約し、項目走査から除外する。
- 書き込み利用時の安全性（Rust `resolve_system_cache_dir`）:
  - `.shinlapedia/` が未存在、または管理マーカー `.myshinlapedia-managed` が存在する場合は `.shinlapedia/` を使用する。
  - ユーザー作成の既存 `.shinlapedia/`（マーカー無し）が存在する場合は一切上書きせず、`app_config_dir()/cache/<project-hash>/` へ自動退避する。

---

## 5. 小説原稿の読み取り専用参照と出典付き項目作成

- 併用形態（`workspaceRoot !== settingsRoot`）では、設定ルート外にある `.md` / `.txt` ファイルを読み取り専用の小説ソース一覧（`list_novel_sources` / `read_novel_source`）として参照できる。
- UI の「小説参照（読み取り専用）」パネルから原稿を閲覧し、出典情報（`source: { path, work?, excerpt? }`）と未公開既定（`canon: { status: 'draft', pinned: false, publishable: false }`）を自動セットして設定フォルダーへ新規項目を作成できる。

---

## 6. `novelaide` 設定 md との互換・将来の内蔵境界

- **上位集合スキーマ（`.passthrough()`）**: `title`, `name`, `summary`, `tagGroups`, `series`, `books`, `chapters`, `role`, `gender`, `age` 等の `novelaide` 標準項目および未知のカスタム属性を検証時に削除・変換せず保持する。
- **互換読み込み**: `novelaide` で作成された設定 md（`lemma` 省略で `title`/`name` のみ、`generated.at` 未記載等）も正規化レイヤーで補完して読み込む（日時未記載は警告のみ）。
- **`novelaide` 互換タグの明示出力**: 新規項目作成時にカテゴリ対応タグ（`人物`→`character`、`地名`→`location`、`現象・出来事`→`plot`、`道具・アイテム`→`item`、`組織`/`技能・魔法`/`概念`→`term`）を `tags` へ併記し、`shinlapedia.yaml` を知らない `novelaide` の設定資料パネルでも分類可能にする。
- **空値キーの整理**: シリアライズ時に空文字・空配列の任意キーを整理しつつ、未知フィールドは維持する。
- **コア境界**: `schema/`（Pure TS）および `app/src/core/`（React/Tauri 非依存）を独立した境界に保ち、将来の `novelaide` 内蔵へそのまま流用できる構造を維持する。
