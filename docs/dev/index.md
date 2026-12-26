# MyShinLapedia 開発仕様書インデックス

MyShinLapedia（世界設定作業台）の設計・仕様ドキュメント一覧です。

## 仕様書一覧

- [00_プロジェクト構想と仕様概要](./00_プロジェクト構想と仕様概要.md) — 目的、設計原則、プロジェクトフォルダ構成、ビュー・整合性チェック・AIエージェント構想（spec-v0.1 準拠）
- [01_データモデルと項目スキーマ仕様](./01_データモデルと項目スキーマ仕様.md) — ShinLapedia 互換 frontmatter と4つの拡張項目（`place` / `time` / `fields` / `canon`）、`relations[].valid`、`world.yaml`・`events/`・`rulesets/` の契約定義（schema-v0.1 準拠）
- [02_アプリ設計とM1実装仕様](./02_アプリ設計とM1実装仕様.md) — マイルストーン 1 のアーキテクチャ、Tauri Rust コマンド、コア層、UI 仕様（閲覧・Markdown 編集・保存・新規作成・検証パネル）
- [03_アプリ基本機能とワークベンチ仕様](./03_アプリ基本機能とワークベンチ仕様.md) — `novelaide` 準拠のプロジェクトランチャー、プラグイン式環境設定画面、4 テーマ、アクティビティバー・リサイズ可能サイドペイン・ステータスバー仕様
- [04_プロジェクト構造とnovelaide併用仕様](./04_プロジェクト構造とnovelaide併用仕様.md) — `shinlapedia.yaml` による管理フォルダー判定・再帰走査・フォルダー継承・`.shinlapedia/` 予約退避・小説読み取り専用併用・`novelaide` 設定 md 互換仕様（Issue #1）
- [05_項目ページ描画とfrontmatter変換仕様](./05_項目ページ描画とfrontmatter変換仕様.md) — frontmatter 分離・`schema/` 正規化・`novelaidraw` 人物相関図 DSL 生成・`<NovelaidMarkdown />` 描画委譲の 4 層パイプラインおよび将来の `novelaid-frontmatter` 切り出し設計指針
- [06_frontmatter分離とEntryツール層仕様](./06_frontmatter分離とEntryツール層仕様.md) — AI チャット主軸の編集に向けた `{ metadata, body }` 分離管理・`app/src/core/frontmatter/` Pure TS 基盤・`pinned` 保護・`EntryChangeProposal`（構造化差分）および `entry-tools.ts` 仕様

## 関連ドキュメント

- [利用者マニュアル](../manual/01_利用ガイド.md)
- [開発メイキング連載目次](../../making/notes/index.md)
