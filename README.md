# MyShinLapedia（世界設定作業台）

小説の舞台となる世界設定を「項目グラフ（1項目1Markdown）」として蓄積・表示・検証する、配布想定の独立デスクトップアプリです。

既存の **ShinLapedia**（1項目1Markdown・日本語ID・カテゴリ／タグ／世界観・`profile` / `relations`・スキーマ検証）と **novelaide** 関連（Tauri + React + TypeScript・フォルダ単位プロジェクト・`novelaid-markdown` による動的 Markdown 描画）の拡張として設計されています。

---

## ディレクトリ構成

```text
MyShinLapedia/
  README.md / GEMINI.md / LICENSE
  app/                  # Tauri v2 + React 19 + TypeScript アプリ本体（ビルド対象）
    src/                # コア・ストレージ・UI
    src-tauri/          # Rust 核・ファイル I/O コマンド
    package.json
  schema/               # 項目・世界・イベント・ルールセットの Zod スキーマ契約
  scripts/              # プロジェクトフォルダ検証 CLI
  templates/
    sample-world/       # サンプル世界プロジェクト（テンプレート兼動作確認）
  docs/
    dev/                # 開発仕様書（ビルド対象外）
    manual/             # 利用者マニュアル（ビルド対象外）
  making/
    logs/               # 日次作業ログ（ビルド対象外）
    notes/              # メイキング連載記事（ビルド対象外）
  .agents/              # AI エージェント用フック・スキル定義
  .github/workflows/    # CI ワークフロー
```

- ビルド対象は `app/` のみです。`docs/` と `making/` はビルド対象外として分離しています。

---

## クイックスタート（開発者向け）

### 1. スキーマ検証・単体テスト（ルート）

```powershell
npm install
npm run typecheck
npm test
npm run validate
```

任意のプロジェクトフォルダを検証する場合は引数でパスを指定します。

```powershell
npm run validate -- path/to/your-world
```

### 2. デスクトップアプリの起動（`app/`）

```powershell
cd app
npm install

# ブラウザ上でサンプル世界を使って開発プレビュー
npm run dev

# Tauri デスクトップアプリとして起動
npm run tauri dev
```

---

## ドキュメント

- [開発仕様書インデックス](./docs/dev/index.md)
  - [00_プロジェクト構想と仕様概要](./docs/dev/00_プロジェクト構想と仕様概要.md)
  - [01_データモデルと項目スキーマ仕様](./docs/dev/01_データモデルと項目スキーマ仕様.md)
  - [02_アプリ設計とM1実装仕様](./docs/dev/02_アプリ設計とM1実装仕様.md)
- [利用者マニュアル](./docs/manual/01_利用ガイド.md)
- [開発メイキング連載目次](./making/notes/index.md)

## ライセンス

ソースコードは MIT License の下で公開されます。詳細は [LICENSE](./LICENSE) を参照してください。
