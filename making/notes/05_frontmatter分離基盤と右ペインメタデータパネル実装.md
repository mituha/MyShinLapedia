# 第5回：本文を触らずにメタデータを守る —— `{ metadata, body }` 分離・Entry ツール層・右ペイン「メタデータパネル」実装

こんにちは！ 小説のための世界設定作業台 **MyShinLapedia** の開発メイキング連載第5回です。

第4回では、項目ページ表示の 4 層構造と「将来的には AI チャット経由での編集を主軸とする」方針、そして受け皿となる右ペイン基盤（`v0.4.0`）の実装をお届けしました。今回はその続編として、将来の地図ビュー・歴史ビュー・内蔵 AI チャットが共通で使う **Pure TypeScript の frontmatter 分離基盤＆Entry ツール層** を実装し、右ペインへ **ハイブリッド構成の「メタデータパネル」** を載せた `v0.5.0` の開発記録をまとめます。

---

## 1. 今回の課題と入力したプロンプト

前回の時点で [06_frontmatter分離とEntryツール層仕様](../../docs/dev/06_frontmatter分離とEntryツール層仕様.md) を策定し、次の開発予定から「`06_` 基盤＋右ペインのメタデータパネル」を最優先で進めることが決まりました。その際、開発者から次のような現実的で柔軟な設計方針が示されました。

> 現段階でメタデータのUIが複雑で難しい場合は、プレーンなyaml編集部を持たせて、スキーマが固まってから調整するようにしても良いです。また、そのハイブリッドも可

MyShinLapedia の frontmatter は `place`・`time`・`fields`・`canon`・`relations`・`profile` などネストの深い項目が多く、早い段階で全フィールドを個別のフォーム部品へ固定してしまうとスキーマ進化の足かせになりがちです。そこで今回は **「よく使う保護・公開スイッチ＋構造化サマリー」と「frontmatter 専用のプレーン YAML 編集部」を組み合わせたハイブリッド構成** を採用しました。

---

## 2. AI による設計・実装プロセス

今回も `GEMINI.md` の原則に従い、「仕様書更新 → Pure TS Frontmatter 層 → ProjectStorage 互換＆Entry ツール層 → ハイブリッド MetadataPanel ＆実機検証」の 4 段階で細粒度にテストとコミットを積み上げました。

### ポイント1：React・Tauri 非依存の `app/src/core/frontmatter/`（将来の `novelaid-frontmatter` 候補）

従来の単一ファイル `frontmatter.ts` と `markdown-bridge.ts` の相関図生成を整理し、Pure TypeScript の 4 モジュールへ分割しました。

- `parse.ts`: YAML frontmatter と本文の分離・書き戻し（`novelaide` 互換の未知キー保持・空キー整理、およびプレーン YAML テキスト用パーサー）
- `patch.ts`: ネスト項目（`place` / `time` / `fields` / `canon` / `profile`）の安全な部分マージと、**`canon.pinned` / `place.geo.pinned` 保護ガード**
- `diff.ts`: 提案・承認 UI で使う **メタデータ構造化差分（`diffMetadata`）** と **本文行差分（`diffBodyLines`）**
- `relation-dsl.ts`: `LoadedEntry` に依存しない汎用 **`buildRelationDsl(current, { resolveTarget? })`**（将来 `novelaide` へそのまま切り出せる契約）

### ポイント2：すべての更新を一本化する `entry-tools.ts` と `{ metadata, body }` 境界

将来の内蔵 AI チャット・MCP・地図ビュー・歴史ビューが共通で呼ぶツール層 `app/src/core/entry-tools.ts` を新設しました。

```mermaid
flowchart LR
    Panel["右ペイン MetadataPanel\n保護トグル / YAML 編集"] --> Tools["entry-tools.ts\nproposeUpdateMetadata\nproposeReplaceFrontmatter"]
    Future["将来の地図・歴史・AI チャット"] -.-> Tools
    Tools --> Guard["pinned 保護ガード\n+ Zod スキーマ検証"]
    Guard --> Proposal["EntryChangeProposal\n(metadataDiffs + bodyDiffs)"]
    Proposal --> Apply["applyEntryProposal()"]
    Apply --> Storage["ProjectStorage\nwriteEntryDocument({ metadata, body })"]
```

これにより、「メタデータ部分更新では本文が 1 文字も変わらず、未知キーも保持されること」「`canon.pinned` / `place.geo.pinned` が有効な項目は明示オーバーライドなしでは変更できないこと」「Zod スキーマ違反の提案は適用段階で確実にブロックされること」を単体テストで保証しています。

### ポイント3：ハイブリッド構成の右ペイン「メタデータパネル」

右アクティビティバーの先頭に「メタデータ」アイコンを追加し、右ペインへ `MetadataPanel` を配置しました。

- **上段（構造化サマリー＋クイック保護トグル）**: フォルダー継承元の表示、`canon.pinned`（正史固定）・`canon.publishable`（公開設定）・`place.geo.pinned`（座標ピン固定）のワンクリック切替、場所／時間／場／関係サマリー、および `novelaide` 互換カスタム属性の可視化。
- **下段（プレーン YAML 編集部）**: 現在の `rawFrontmatter` をそのまま編集でき、リアルタイムに YAML パース・Zod 検証・差分件数を表示したうえで、ツール層経由で **本文には一切触れず frontmatter のみ安全適用** できます。

---

## 3. 実際に動かしてみた結果

ルートテスト 9 件・アプリ単体テスト 14 件（新規の `frontmatter.test.ts` 5 件・`entry-tools.test.ts` 3 件を含む）・サンプル世界検証・本番ビルド・Rust `cargo check` をすべてパスさせたうえで、ダークテーマで実機確認を行いました。

![右ペインのハイブリッドメタデータパネル（ダークテーマ）](./images/05_右ペインメタデータパネル_ダーク.png)

右ペインの「公開設定 (publishable) 非公開」ボタンをクリックすると、`entry-tools.ts` 経由で `canon.publishable: true` が即座に適用され、本文には一切触れずに中央の項目ページのバッジが「正史・非公開」から「正史・公開可」へ連動更新されることもライブで確認できました。

---

## 4. まとめと次回予告

`v0.5.0` として、AI チャット主軸の編集や多ビュー連携を支える `{ metadata, body }` 分離基盤と Entry ツール層、そしてその最初の UI となるハイブリッド「メタデータパネル」が完成しました。

次回からは、このツール層の上に **マイルストーン 2（MapLibre 専用地図ビュー・複数暦対応の歴史ビュー）** や **マイルストーン 3（右ペイン内蔵 AI チャット＆差分承認レビュー UI）** を乗せていくフェーズへ進みます。

* [開発仕様書：03_アプリ基本機能とワークベンチ仕様](../../docs/dev/03_アプリ基本機能とワークベンチ仕様.md)
* [開発仕様書：06_frontmatter分離とEntryツール層仕様](../../docs/dev/06_frontmatter分離とEntryツール層仕様.md)
* [利用者マニュアル](../../docs/manual/01_利用ガイド.md)
* [日次作業ログ（2026-12-27）](../logs/2026-12-27.md)
* [連載目次へ戻る](./index.md)

---

**AI の使用について**
本記事および関連するシステム構築の一部は、開発者の指示・設計方針をもとに生成 AI（Antigravity / Gemini 等）を活用して作成・編集しています。記載内容・動作確認は開発者が確認したうえで公開しています。
