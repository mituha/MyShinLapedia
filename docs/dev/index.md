# MyShinLapedia 開発仕様書インデックス

MyShinLapedia（世界設定作業台）の設計・仕様ドキュメント一覧です。

## 仕様書一覧

- [00_プロジェクト構想と仕様概要](./00_プロジェクト構想と仕様概要.md) — 目的、設計原則、プロジェクトフォルダ構成、ビュー・整合性チェック・AIエージェント構想（spec-v0.1 準拠）
- [01_データモデルと項目スキーマ仕様](./01_データモデルと項目スキーマ仕様.md) — ShinLapedia 互換 frontmatter と4つの拡張項目（`place` / `time` / `fields` / `canon`）、`relations[].valid`、`world.yaml`・`events/`・`rulesets/` の契約定義（schema-v0.1 準拠）
- [02_アプリ設計とM1実装仕様](./02_アプリ設計とM1実装仕様.md) — マイルストーン 1 のアーキテクチャ、Tauri Rust コマンド、コア層、UI 仕様（閲覧・Markdown 編集・保存・新規作成・検証パネル）

## 関連ドキュメント

- [利用者マニュアル](../manual/01_利用ガイド.md)
- [開発メイキング連載目次](../../making/notes/index.md)
