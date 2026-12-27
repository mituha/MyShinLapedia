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

## 4. もう一つの設計論点：frontmatter の「分離管理」と AI チャット編集主軸の方針

今回の確認では、あわせて **`novelaide` と MyShinLapedia の frontmatter 管理方式の違い** についても比較検討を行いました。

- **`novelaide` 方式（Rust バックエンドで分離管理）**: ファイル I/O の境界で `content`（本文）と `metadata`（frontmatter）を分離し、エディタからはメタデータを直接触らず専用パネル経由でのみ更新する。
- **現行 MyShinLapedia（未分離・一括編集）**: Rust は生テキストを読み書きし、エディタ上で frontmatter ごと一括編集する。

この比較に対し、開発者から MyShinLapedia の将来像について重要な方針が示されました。

> 将来的にはMyShinLapediaとしては内容自体も直接編集を行わない方針です。AIチャット経由での編集を想定しています

この方針を前提とすると、設計の結論は明確になります。

1. **AI チャット編集と `{ metadata, body }` 分離管理は相性が抜群**
   - 関係線の追加や地図座標のピン固定といったメタデータ操作を専用の構造化ツールへ分けることで、**AI が本文を丸ごと書き換えて意図せず一部を省略・改変してしまう事故を構造的に防げる**。
   - 逆に本文の追記・推敲ツールからは `canon.pinned` や `place.geo.pinned` などの保護済みメタデータを触れないようにできる。
   - 初期権限である「提案・承認」モードでも、メタデータの構造化差分と本文のテキスト差分を分けて見やすくレビューできる。
2. **分離処理は Pure TypeScript コア層を正本とし、境界を `{ metadata, body }` に揃える**
   - 現行の `EntryEditor` は内蔵エージェント実装までの過渡期（または緊急フォールバック）と位置づけ、中長期的には内部モデルとツール層を `{ metadata, body }` 分離へ寄せていく。
   - 分離・シリアライズ自体は Zod 検証や CLI と単一ソースにできる Pure TypeScript 側（将来の `novelaid-frontmatter`）に置きつつ、`ProjectStorage` 境界を `{ metadata, body }` で統一しておけば、将来 `novelaide` へ内蔵する際も Rust 側（`tauri-plugin-novelaid-fs`）の分離モデルとそのまま接続できる。

---

## 5. 次への布石：右ペイン・右アクティビティバーの導入と検証パネルの移設（`v0.4.0`）

frontmatter の分離管理と将来のメタデータパネル・AI チャットを見据えて、ワークベンチの画面構造も `novelaide` と同じ **左右 2 ペイン構成** へ拡張しました。

> /plan 現在、左ペインに項目一覧、プロジェクト検証などのパネルがあります。
> 今後、frontmatterのメタデータパネルを実装するにあたって、novelaide同様、右側にも右ペインが必要です。
> 基本的に、左ペインに格納されるパネルはプロジェクトに含まれるすべての内容に関係する一覧など。
> 右ペインはドキュメント領域の項目に関連する内容や、ドキュメント領域などからの結果に関連する内容を表示する。
> のような区分で、左から右への導線に沿ったものとなります。
> そこで、まず、プロジェクト検証のパネルは右ペインに格納してください。

- **左ペイン（プロジェクト全体の一覧・入力）**: 項目一覧、小説参照（読み取り専用）、将来の地図／歴史ビュー
- **右ペイン（項目関連・結果・AI 支援）**: **プロジェクト検証レポート**、将来の frontmatter メタデータパネル、将来の内蔵 AI チャット／変更提案レビュー

`SidePane` を左右両対応（リサイズ方向反転・幅記憶の左右独立化・狭い画面での `max-width: 38vw` 保護）とし、最右端に `RightActivityBar`、ステータスバー右側に右ペイン開閉トグルを追加して、`ValidationPanel` を右ペインへ移設しています（`v0.4.0`）。

![右ペインのプロジェクト検証パネルと項目ページ（ダークテーマ）](./images/04_右ペイン検証パネル_ダーク.png)

中央に項目ページ、右側にプロジェクト検証パネルと右アクティビティバーが収まり、左から右へ「選ぶ → 読む → 検証・AI 支援する」という自然な導線が整いました。

---

## 6. まとめ

今回は、現行 MyShinLapedia の項目ページ描画の仕組みを [05_項目ページ描画とfrontmatter変換仕様](../../docs/dev/05_項目ページ描画とfrontmatter変換仕様.md) に、AI チャット主軸の `{ metadata, body }` 分離管理とツール層設計を [06_frontmatter分離とEntryツール層仕様](../../docs/dev/06_frontmatter分離とEntryツール層仕様.md) にそれぞれ仕様化し、さらに受け皿となる右ペイン基盤を `v0.4.0` として実装しました。

* [開発仕様書：03_アプリ基本機能とワークベンチ仕様](../../docs/dev/03_アプリ基本機能とワークベンチ仕様.md)
* [開発仕様書：05_項目ページ描画とfrontmatter変換仕様](../../docs/dev/05_項目ページ描画とfrontmatter変換仕様.md)
* [開発仕様書：06_frontmatter分離とEntryツール層仕様](../../docs/dev/06_frontmatter分離とEntryツール層仕様.md)
* [開発仕様書インデックス](../../docs/dev/index.md)
* [日次作業ログ（2026-12-27）](../logs/2026-12-27.md)
* [連載目次へ戻る](./index.md)

---

**AI の使用について**
本記事および関連するシステム構築の一部は、開発者の指示・設計方針をもとに生成 AI（Antigravity / Gemini 等）を活用して作成・編集しています。記載内容・動作確認は開発者が確認したうえで公開しています。
