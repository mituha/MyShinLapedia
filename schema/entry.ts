import { z } from 'zod';
import { entryCanonSchema } from './canon.js';
import { entryFieldsSchema } from './fields.js';
import type { InheritedFolderSettings } from './folder.js';
import { entryRelationSchema, personProfileSchema, type EntryRelation } from './person.js';
import { entryPlaceSchema } from './place.js';
import { entryTimeSchema } from './time.js';
import { entryWorldSchema } from './world.js';

/**
 * 統制カテゴリ一覧（ShinLapedia 14分類をそのまま継承）
 */
export const ENTRY_CATEGORIES = [
  '世界観',
  '作品',
  '人物',
  '組織',
  '地名',
  '種族・生物',
  'モンスター・魔物',
  '道具・アイテム',
  '技能・魔法',
  '現象・出来事',
  '概念',
  '書物・媒体',
  '食べ物・料理',
  'その他',
] as const;

export type EntryCategory = (typeof ENTRY_CATEGORIES)[number];

/**
 * ファイルシステムおよび URL パスで使用禁止とする文字
 */
export const FORBIDDEN_ID_CHARS_REGEX = /[\/\\:*?"<>|\x00-\x1f]/;

/**
 * 任意の文字列を正規化された記事 ID（NFC・前後空白除去・禁止文字置換）に変換する
 */
export function normalizeEntryId(raw: string): string {
  return raw
    .normalize('NFC')
    .trim()
    .replace(new RegExp(FORBIDDEN_ID_CHARS_REGEX.source, 'g'), '-');
}

/**
 * 記事 ID スキーマ（日本語統一・NFC 正規化済・禁止文字不可）
 */
export const entryIdSchema = z
  .string()
  .min(1, 'id は空にできません')
  .refine((v) => v === v.normalize('NFC'), {
    message: 'id は Unicode NFC 形式である必要があります',
  })
  .refine((v) => v === v.trim(), {
    message: 'id の前後に空白を含めることはできません',
  })
  .refine((v) => !FORBIDDEN_ID_CHARS_REGEX.test(v), {
    message: 'id にファイル名・URL 禁止文字（/ \\ : * ? " < > | 等）は使用できません',
  });

/**
 * 自作品・小説原稿からの取り込み出典
 */
export const importSourceSchema = z
  .object({
    work: z.string().min(1).optional(),
    url: z.string().url('source.url は有効な URL を指定してください').optional(),
    repo: z.string().min(1).optional(),
    path: z.string().min(1).optional(),
    /** 小説の話数・章名など */
    chapter: z.string().min(1).optional(),
    /** 参照抜粋メモ */
    excerpt: z.string().min(1).optional(),
  })
  .passthrough()
  .refine((v) => Boolean(v.work || v.url || v.repo || v.path), {
    message: '出典には work / url / repo / path のいずれか 1 つ以上を指定してください',
  });

/**
 * AI タスクによる生成出典
 */
export const aiSourceSchema = z
  .object({
    generator: z.string().min(1, 'source.generator は必須です'),
    model: z.string().min(1, 'source.model は必須です'),
    prompt_version: z.string().min(1).optional(),
  })
  .passthrough();

export const entrySourceSchema = z.union([importSourceSchema, aiSourceSchema]);
export type EntrySource = z.infer<typeof entrySourceSchema>;

/**
 * 生成情報（MyShinLapedia では配布想定のため generated.by を自由文字列へ一般化）
 */
export const entryGeneratedSchema = z.object({
  by: z.string().min(1, 'generated.by は空にできません'),
  at: z.preprocess(
    (value) => (value instanceof Date && !Number.isNaN(value.getTime()) ? value.toISOString() : value),
    z
      .string()
      .regex(
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(\.\d+)?(Z|[+-]\d{2}:\d{2})$/,
        'generated.at はオフセット付き ISO 8601 日時で指定してください',
      ),
  ),
});

const dateStringSchema = z.preprocess(
  (value) => {
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
      return value.toISOString().slice(0, 10);
    }
    return value;
  },
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'updated_at は YYYY-MM-DD 形式で指定してください'),
);

/**
 * 推奨タグ一覧（ShinLapedia から継承。統制外タグ・novelaide 互換タグも許容）
 */
export const ENTRY_TAGS = [
  'ダンジョン', '探索者', '探索', '魔法', 'スキル', '役職', 'ステータス', '状態異常',
  '鑑定', 'モンスター', '動物', '植物', '種族', '生物', '施設', '学校',
  '自然', '街', '商店', '地名', '世界観', '信仰', '職業', '身分',
  '政治', '軍事', '商業', '組織', '武器', '防具', '衣服', '装備',
  'アイテム', '魔道具', '薬', '回復', '素材', '貨幣', '財宝', '乗り物',
  '食事', '書物', '記録', '配信', 'ゲーム', '芸術', '図表', '天気',
  '行事', '異世界', '移動', '創作', '時間', '心', '方向', '暮らし',
  '人名', '姓', '名', '現象', '言語', '戦闘', 'ファンタジー', '精霊',
] as const;

export type EntryTag = (typeof ENTRY_TAGS)[number];

/**
 * 既知の表記ゆれ → 推奨タグ（validate が警告で置き換えを提案）
 */
export const ENTRY_TAG_ALIASES: Record<string, string> = {
  魔物: 'モンスター',
  迷宮: 'ダンジョン',
  魔導具: '魔道具',
  学園: '学校',
  生活用品: 'アイテム',
  食料: '食事',
};

export const entryTagSchema = z
  .string()
  .min(1, 'tag は空にできません')
  .regex(/^[^/\\:*?"<>|#\s]+$/, 'tag に禁止文字（/ \\ : * ? " < > | # 空白）は使えません');

/**
 * 文字列または文字列配列を string[] に正規化する（novelaide 互換用）
 */
const stringOrArrayToStringArray = z.preprocess((value) => {
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return value;
}, z.array(z.string().min(1)));

/**
 * MyShinLapedia 項目 frontmatter スキーマ（schema-v0.1 + Issue #1 novelaide 互換上位集合）
 * - .passthrough() により novelaide のカスタム属性や未知フィールドを削除・変換せずそのまま保持する
 */
export const entryFrontmatterSchema = z
  .object({
    id: entryIdSchema,
    lemma: z.string().min(1, 'lemma（見出し語）は必須です'),
    reading: z.string().optional().default(''),
    category: z.enum(ENTRY_CATEGORIES, {
      errorMap: () => ({
        message: `category は統制語彙（${ENTRY_CATEGORIES.join(' / ')}）のいずれかを指定してください`,
      }),
    }),
    tags: z.preprocess((value) => {
      if (typeof value === 'string') {
        return value
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
      }
      return value;
    }, z.array(entryTagSchema).optional().default([])),
    synonyms: z.array(z.string().min(1)).optional().default([]),
    antonyms: z.array(z.string().min(1)).optional().default([]),
    status: z.enum(['published', 'draft']).default('draft'),
    author: z.string().min(1).optional(),
    world: entryWorldSchema.optional(),
    profile: personProfileSchema.optional(),
    relations: z.array(entryRelationSchema).optional(),
    place: entryPlaceSchema.optional(),
    time: entryTimeSchema.optional(),
    fields: entryFieldsSchema.optional(),
    canon: entryCanonSchema.optional(),
    source: entrySourceSchema.optional(),
    sources: z.array(entrySourceSchema).optional().default([]),
    generated: entryGeneratedSchema.optional(),
    updated_at: dateStringSchema.optional(),
    // novelaide 設定 md 互換フィールド群
    title: z.string().min(1).optional(),
    name: z.string().min(1).optional(),
    summary: z.string().optional(),
    tagGroups: stringOrArrayToStringArray.optional(),
    series: stringOrArrayToStringArray.optional(),
    books: stringOrArrayToStringArray.optional(),
    chapters: stringOrArrayToStringArray.optional(),
    role: z.string().optional(),
    gender: z.string().optional(),
    age: z.union([z.string(), z.number()]).optional(),
  })
  .passthrough();

export type EntryFrontmatter = z.infer<typeof entryFrontmatterSchema>;

/** 項目判定に用いる frontmatter キー群 */
const ENTRY_DETECTION_KEYS = [
  'id',
  'lemma',
  'title',
  'name',
  'category',
  'tags',
  'tag',
  'tagGroups',
] as const;

/**
 * Markdown の frontmatter が MyShinLapedia / novelaide の項目候補かを判定する
 * - frontmatter が無いファイル（README.md 等）は false を返しエラーにせずスキップする
 */
export function isEntryFrontmatterCandidate(
  rawFrontmatter: unknown,
  hasInheritedFolderRole = false,
): rawFrontmatter is Record<string, unknown> {
  if (!rawFrontmatter || typeof rawFrontmatter !== 'object' || Array.isArray(rawFrontmatter)) {
    return false;
  }
  const obj = rawFrontmatter as Record<string, unknown>;
  if (ENTRY_DETECTION_KEYS.some((k) => obj[k] !== undefined && obj[k] !== null && obj[k] !== '')) {
    return true;
  }
  return hasInheritedFolderRole && Object.keys(obj).length > 0;
}

/**
 * novelaide 互換のタグ／tagGroups から ShinLapedia カテゴリを推定する
 */
export function inferCategoryFromTags(tags: string[]): EntryCategory | undefined {
  for (const raw of tags) {
    const t = raw.trim().toLowerCase();
    if (['character', '登場人物', '人物', 'chara', '人名'].includes(t)) return '人物';
    if (['location', 'places', '地名', '場所', '施設', 'place', 'geo', 'geography', '拠点', '都市', '街'].includes(t)) {
      return '地名';
    }
    if (['世界観', 'world'].includes(t)) return '世界観';
    if (['plot', 'プロット', '年表', 'timeline', '出来事', '事件'].includes(t)) return '現象・出来事';
    if (['item', 'アイテム', '道具', '武器', '防具', '魔道具'].includes(t)) return '道具・アイテム';
    if (['組織', 'organization', 'faction'].includes(t)) return '組織';
    if (['魔法', 'magic', 'skill', 'スキル'].includes(t)) return '技能・魔法';
    if (['term', '用語', '設定', '概念'].includes(t)) return '概念';
  }
  return undefined;
}

function toStringList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter((v): v is string => typeof v === 'string' && v.trim().length > 0);
  }
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

/**
 * 生 frontmatter に対してフォルダー継承値と novelaide 互換補完を適用し、
 * 未知フィールドを保持したままスキーマ検証可能なオブジェクトを構築する
 */
export function applyFolderDefaultsAndNormalize(
  rawFrontmatter: Record<string, unknown>,
  fileName: string,
  inherited?: InheritedFolderSettings,
): Record<string, unknown> {
  const baseName = normalizeEntryId(fileName.replace(/\.md$/i, ''));
  const merged: Record<string, unknown> = { ...rawFrontmatter };

  // 1. id / lemma の novelaide 互換補完（title / name / ファイル名）
  const rawTitle = typeof merged.title === 'string' && merged.title.trim() ? merged.title.trim() : undefined;
  const rawName = typeof merged.name === 'string' && merged.name.trim() ? merged.name.trim() : undefined;

  if (!merged.id) {
    merged.id = baseName;
  }
  if (!merged.lemma) {
    merged.lemma = rawName ?? rawTitle ?? (typeof merged.id === 'string' ? merged.id : baseName);
  }

  // 2. tags / tag / tagGroups の統合（フォルダー既定タグもマージ）
  const ownTags = [
    ...toStringList(merged.tags),
    ...toStringList(merged.tag),
  ];
  const ownTagGroups = toStringList(merged.tagGroups);
  const combinedTags = Array.from(
    new Set([...(inherited?.tags ?? []), ...ownTags]),
  );
  if (combinedTags.length > 0) {
    merged.tags = combinedTags;
  }
  const combinedTagGroups = Array.from(
    new Set([...(inherited?.tagGroups ?? []), ...ownTagGroups]),
  );
  if (combinedTagGroups.length > 0 && merged.tagGroups === undefined) {
    merged.tagGroups = combinedTagGroups;
  }

  // 3. category の解決（項目明示 > フォルダー継承 > タグ/tagGroups 推定 > その他）
  if (!merged.category) {
    merged.category =
      inherited?.category ??
      inferCategoryFromTags([...combinedTagGroups, ...combinedTags]) ??
      'その他';
  }

  // 4. フォルダー既定値の継承（項目側が未指定のフィールドのみ補完）
  if (merged.world === undefined && inherited?.world !== undefined) {
    merged.world = inherited.world;
  }
  if (merged.status === undefined && inherited?.status !== undefined) {
    merged.status = inherited.status;
  }
  if (inherited?.canon) {
    const ownCanon =
      merged.canon && typeof merged.canon === 'object' && !Array.isArray(merged.canon)
        ? (merged.canon as Record<string, unknown>)
        : {};
    merged.canon = { ...inherited.canon, ...ownCanon };
  }
  if (inherited?.placeWithin) {
    const ownPlace =
      merged.place && typeof merged.place === 'object' && !Array.isArray(merged.place)
        ? (merged.place as Record<string, unknown>)
        : {};
    if (!ownPlace.within) {
      merged.place = { ...ownPlace, within: inherited.placeWithin };
    }
  }
  if (inherited?.fields) {
    const ownFields =
      merged.fields && typeof merged.fields === 'object' && !Array.isArray(merged.fields)
        ? (merged.fields as Record<string, unknown>)
        : {};
    merged.fields = { ...inherited.fields, ...ownFields };
  }

  return merged;
}

/**
 * 出典が AI 生成かどうかを判定する型ガード
 */
export function isAiSource(
  source: EntrySource | undefined,
): source is z.infer<typeof aiSourceSchema> {
  return source !== undefined && 'generator' in source;
}

/**
 * 単一 source と複数 sources を統一配列として取得する
 */
export function getEntrySources(
  frontmatter: Pick<EntryFrontmatter, 'source' | 'sources'>,
): EntrySource[] {
  const list: EntrySource[] = [];
  if (frontmatter.source) {
    list.push(frontmatter.source);
  }
  if (frontmatter.sources && frontmatter.sources.length > 0) {
    list.push(...frontmatter.sources);
  }
  return list;
}

/** 著者を取得する（generated.by 優先、旧 author フォールバック） */
export function getEntryAuthor(
  frontmatter: Pick<EntryFrontmatter, 'generated' | 'author'>,
): string | undefined {
  return frontmatter.generated?.by ?? frontmatter.author;
}

/** 更新日時文字列を取得する */
export function getEntryUpdatedAt(
  frontmatter: Pick<EntryFrontmatter, 'generated' | 'updated_at'>,
): string {
  return frontmatter.generated?.at ?? frontmatter.updated_at ?? '';
}

/** 更新日時の表示用文字列（日付部分のみ） */
export function getEntryUpdatedDate(
  frontmatter: Pick<EntryFrontmatter, 'generated' | 'updated_at'>,
): string {
  return getEntryUpdatedAt(frontmatter).slice(0, 10);
}

export type StrippedShinLapediaFrontmatter = Record<string, unknown> & {
  id: string;
  lemma: string;
  category: EntryCategory;
  relations?: Array<Omit<EntryRelation, 'valid'>>;
};

/**
 * ShinLapedia 公開形式への書き出し用に、MyShinLapedia 拡張項目
 * （place / time / fields / canon および relations[].valid）を除去する
 */
export function stripExtensionsForShinLapedia(
  frontmatter: EntryFrontmatter,
): StrippedShinLapediaFrontmatter {
  const { place: _p, time: _t, fields: _f, canon: _c, relations, ...rest } = frontmatter;
  if (!relations) {
    return rest as StrippedShinLapediaFrontmatter;
  }
  const strippedRelations = relations.map(({ valid: _v, ...relRest }) => relRest);
  return {
    ...rest,
    relations: strippedRelations,
  } as StrippedShinLapediaFrontmatter;
}
