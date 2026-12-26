# 第4回：frontmatter から人物相関図を描く仕組み —— 項目ページ描画の 4 層構造とライブラリ切り出しの考え方

こんにちは！ 小説のための世界設定作業台 **MyShinLapedia** の開発メイキング連載第4回です。

これまでの連載（第1回〜第3回）では、MyShinLapedia の項目ページ上で YAML frontmatter の情報から **人物相関図・プロフィール表・場所／時間／場（Fields）のメタカード** が自動表示される様子を紹介してきました。今回は少し立ち止まって、「この表示は裏側でどのような仕組みで動いているのか？」「姉妹アプリの **novelaide** へこの機能だけを移植・共有するなら、ライブラリをどう切り出すべきか？」という設計面の解説をお届けします。

---

## 1. 今回のテーマと入力したプロンプト

MyShinLapedia と `novelaide` はどちらも Markdown 描画に共通ライブラリ **`novelaid-markdown`** を採用しています。そのため「MyShinLapedia で動いている frontmatter からの相関図表示を、`novelaide` 側にも取り込みたい場合どう設計すべきか？」という問いが自然に出てきます。今回は次のプロンプトを起点に、現行実装の仕組みと切り出し方針を整理しました。

> /plan 現在、項目表示部分では、frontmatter部分の内容から
> 人物相関図などを追加で表示しています。
> この部分はどのような仕組みで実装されていますか？
>
> 例えば、novelaideにこの部分の機能だけを実装する場合にどのようにするべきかなどの検討用の質問です。
>
> * novelaid-markdownに機能を追加するか？
> * novelaid-frontmatterとして、解析、変換部分などを抜き出すか？
>
> など、ライブラリへの切り出し方も検討します。

> 現状は現行仕様の確認のみです。現在の仕様のドキュメントへの記載がない場合は追記してください。また、現在のこの項目ページの表示の仕組みを未記載の場合はメイキング記事として追記、解説を行ってください。

---

## 2. 現行 MyShinLapedia の項目ページ表示の仕組み（4 層パイプライン）

結論から言うと、人物相関図やプロフィール表の生成は **`novelaid-markdown` の内部機能ではなく、MyShinLapedia アプリ側の 4 層パイプライン** で実現されています。`novelaid-markdown` が担当しているのは、あくまで「本文の描画」と「アプリ側が生成した `novelaidraw` DSL の図表描画」だけです。

```mermaid
flowchart LR
    Raw["1項目 Markdown 原文"] --> L1["Layer 1: frontmatter.ts\nYAML frontmatter と本文を分離"]
    L1 --> FM["frontmatter オブジェクト"]
    L1 --> Body["Markdown 本文"]
    FM --> L2["Layer 2: schema/\nプロフィール整形・場(fields)継承\n暦フォーマット"]
    FM --> L3["Layer 3: markdown-bridge.ts\nbuildEntryRelationDsl()"]
    Index["プロジェクト全項目 Map\n(entryById)"] -. "相手 role・2ホップ関係" .-> L3
    L3 --> DSL["novelaidraw relation DSL"]
    Body --> Pre["preprocessWikiLinks()\n内部リンク前処理"]
    Pre --> NM1["NovelaidMarkdown\n(本文描画)"]
    DSL --> NM2["NovelaidMarkdown\n(```novelaid 描画)"]
    L2 --> Viewer["Layer 4: EntryViewer.tsx\n項目ページ組み立て"]
    NM1 --> Viewer
    NM2 --> Viewer
```

### Layer 1：frontmatter と本文の分離（`app/src/core/frontmatter.ts`）

まず `parseMarkdownDocument()` が、先頭の `--- ... ---` で囲まれた YAML ブロックと本文を分離します。保存時は `cleanFrontmatterObject()` により、**未知の frontmatter キーを壊さず保持したまま** 空文字や空配列の任意キーだけを整理して書き戻します（`novelaide` 側のメタデータ仕様と足並みを揃えています）。

### Layer 2：スキーマ正規化と継承解決（`schema/`）

分離した frontmatter は Pure TypeScript の `schema/` に渡され、表示用データへ変換されます。

- **プロフィール表**: `personProfileRows()` が性別・年齢・種族・役割などを一覧テーブル用の配列へ整形。
- **場（`fields`）の継承解決**: `resolveEntryFields()` が自項目に無い魔力などの場を `place.within` の親場所から辿って解決（例: `首都` が `王国` の `mana: medium` を継承）。
- **暦と存在期間**: `formatTimeSpan()` が `shinlapedia.yaml` の暦定義を使って「王国暦 412年 〜 現在」のような表記を生成。

### Layer 3：人物相関図 DSL の自動生成（`app/src/core/markdown-bridge.ts`）

ここが人物相関図の心臓部です。`buildEntryRelationDsl(entry, entryById)` が、`frontmatter.relations` から `novelaidraw` の `relation` ダイアグラム用 DSL テキストを動的に組み立てます。

```text
---
title: セレス 関係図
---
relation

p0 "セレス" [role: "特任講師", color: "#38bdf8"]
p1 "魔法学園都市"

p0 --> p1 : "所属・教鞭をとる" [type: trust]
```

ポイントは **「1 ファイル単体」と「プロジェクト横断」の二段構え** になっている点です。

- **1 ファイル単体でできること**: 中心ノード（現在開いている項目を水色 `#38bdf8` で強調）と、自分の `relations` に書かれた直接の相手への矢印（ラベル・関係タイプ `trust` / `rival` 等）を生成。
- **プロジェクト全項目マップ（`entryById`）があるとできること**: 相手側項目の `profile.role` をノードへ表示したり、**関連相手同士を結ぶ 2 ホップ目の相互エッジ** まで自動で図に追加。

### Layer 4：項目ページの組み立てと `NovelaidMarkdown` への委譲（`app/src/components/EntryViewer.tsx`）

最後に `EntryViewer.tsx` が、パンくず・見出しヘッダー・世界設定メタカード・プロフィール表を React コンポーネントとして並べ、本文を `<NovelaidMarkdown />` で描画します。

そして関係セクションでは、Layer 3 で生成した DSL 文字列をフェンスドコードブロック（```` ```novelaid ... ``` ````）に包んで **もう 1 回 `<NovelaidMarkdown />` へ渡す** だけで描画を完結させています。これにより、`novelaid-markdown` 内蔵の `novelaidraw` プラグインが持つズーム操作・レイアウト切替・PNG/SVG エクスポート・テーマ追従をそのまま丸ごと再利用できる仕組みです。

![魔法学園都市の項目ページ閲覧画面（ダークテーマ）](./images/01_m1_項目ページ閲覧_ダーク.png)

上の実際の画面（第1回より再掲）でも、上部のヘッダー・メタカードは Layer 2＋Layer 4 の React UI、本文中のルビや Mermaid 図は 1 つ目の `<NovelaidMarkdown />`、下部の関係図は Layer 3 の自動生成 DSL を渡した 2 つ目の `<NovelaidMarkdown />` がそれぞれ分担して描いています。

---

## 3. `novelaide` へ機能移植するなら、どう切り出すべきか？

この仕組みを踏まえて、「`novelaide` 側に人物相関図などの機能だけを導入する場合、どこへ置くのが筋が良いか」を 3 つの案で比較しました。

| 構成案 | 特徴・メリット | 課題・注意点 |
| :--- | :--- | :--- |
| **案 A：`novelaid-markdown` に直接追加** | `novelaide` 側はコンポーネント呼び出しだけで済む | チャット欄など frontmatter を持たない描画にも使われるため責務が肥大化。プロジェクト横断の 2 ホップ解決を持ち込むと汎用性が崩れる |
| **案 B：`novelaid-frontmatter` を切り出す（推奨）** | Pure TypeScript（React / Node 非依存）で解析・正規化・DSL 生成を独立化。任意の `resolveTarget` 関数で単体動作にも横断解決にも対応でき、CLI や AI ツールからも共用可能 | パッケージを 1 つ管理する手間は増えるが、責務境界が最もクリーン |
| **案 C：React UI ごとパッケージ化** | `MyShinLapedia` と `novelaide` の見た目を完全統一できる | CSS 変数・テーマ・リンク遷移（ファイルを開く vs 項目 ID 遷移）の結合が重く、最初の導入には過剰になりやすい |

特に案 B の **`novelaid-frontmatter`** であれば、`novelaide` の `MarkdownPreview.tsx` 側では「frontmatter を分離し、生成された ```` ```novelaid ... ``` ```` ブロックを本文末尾へ結合して既存の `<NovelaidMarkdown />` に渡す」という最小コストで導入でき、将来 `novelaide` 側のメタデータキャッシュを `resolveTarget` へ繋げば 2 ホップ関係まで自然に拡張できます。

---

## 4. まとめ

今回はコード変更を行わず、現行 MyShinLapedia の項目ページ描画の仕組みを [05_項目ページ描画とfrontmatter変換仕様](../../docs/dev/05_項目ページ描画とfrontmatter変換仕様.md) として仕様書へ明文化し、将来の `novelaide` 連携・ライブラリ切り出しに向けた設計の地図を整理しました。

解析・変換ロジックを Pure TypeScript 層に留め、描画を `novelaid-markdown` へ委譲する現在の境界設計は、独立アプリとしての保守性だけでなく、将来の `novelaide` 統合にもそのまま活きる土台になっています。

* [開発仕様書：05_項目ページ描画とfrontmatter変換仕様](../../docs/dev/05_項目ページ描画とfrontmatter変換仕様.md)
* [開発仕様書インデックス](../../docs/dev/index.md)
* [日次作業ログ（2026-12-27）](../logs/2026-12-27.md)
* [連載目次へ戻る](./index.md)

---

**AI の使用について**
本記事および関連するシステム構築の一部は、開発者の指示・設計方針をもとに生成 AI（Antigravity / Gemini 等）を活用して作成・編集しています。記載内容・動作確認は開発者が確認したうえで公開しています。
