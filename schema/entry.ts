import { z } from 'zod';
import { entryCanonSchema } from './canon.js';
import { entryFieldsSchema } from './fields.js';
import { entryRelationSchema, personProfileSchema } from './person.js';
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
 * 自作品からの取り込み出典
 */
export const importSourceSchema = z
  .object({
    work: z.string().min(1).optional(),
    url: z.string().url('source.url は有効な URL を指定してください').optional(),
    repo: z.string().min(1).optional(),
    path: z.string().min(1).optional(),
  })
  .refine((v) => Boolean(v.work || v.url || v.repo), {
    message: '出典には work / url / repo のいずれか 1 つ以上を指定してください',
  });

/**
 * AI タスクによる生成出典
 */
export const aiSourceSchema = z.object({
  generator: z.string().min(1, 'source.generator は必須です'),
  model: z.string().min(1, 'source.model は必須です'),
  prompt_version: z.string().min(1).optional(),
});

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
 * 推奨タグ一覧（ShinLapedia から継承。統制外タグも許容）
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
 * MyShinLapedia 項目 frontmatter スキーマ（schema-v0.1 準拠）
 * - ShinLapedia 互換項目をそのまま土台とし、place / time / fields / canon と relations[].valid を任意拡張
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
    tags: z.array(entryTagSchema).optional().default([]),
    synonyms: z.array(z.string().min(1)).optional().default([]),
    antonyms: z.array(z.string().min(1)).optional().default([]),
    status: z.enum(['published', 'draft']).default('draft'),
    /** 旧著者表記（自由文字列へ一般化） */
    author: z.string().min(1).optional(),
    /** 世界 ID（省略時は world.yaml の default_world、単一または複数指定可） */
    world: entryWorldSchema.optional(),
    /** 人物記事フォーマット: プロフィール表データ */
    profile: personProfileSchema.optional(),
    /** 関係リスト（有効期間 valid を任意拡張） */
    relations: z.array(entryRelationSchema).optional(),
    /** MyShinLapedia 拡張 1: 場所（包含・相対関係・任意座標） */
    place: entryPlaceSchema.optional(),
    /** MyShinLapedia 拡張 2: 時間（存在期間・複数暦） */
    time: entryTimeSchema.optional(),
    /** MyShinLapedia 拡張 3: 場（魔力・迷宮濃度等） */
    fields: entryFieldsSchema.optional(),
    /** MyShinLapedia 拡張 4: 正史・確度・保護・公開可否 */
    canon: entryCanonSchema.optional(),
    source: entrySourceSchema.optional(),
    sources: z.array(entrySourceSchema).optional().default([]),
    generated: entryGeneratedSchema.optional(),
    updated_at: dateStringSchema.optional(),
  })
  .refine((v) => Boolean(v.generated?.at || v.updated_at), {
    message: 'generated.at か updated_at のいずれかが必要です',
  });

export type EntryFrontmatter = z.infer<typeof entryFrontmatterSchema>;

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

/**
 * ShinLapedia 公開形式への書き出し用に、MyShinLapedia 拡張項目
 * （place / time / fields / canon および relations[].valid）を除去する
 */
export function stripExtensionsForShinLapedia(
  frontmatter: EntryFrontmatter,
): Omit<EntryFrontmatter, 'place' | 'time' | 'fields' | 'canon'> {
  const { place: _p, time: _t, fields: _f, canon: _c, relations, ...rest } = frontmatter;
  if (!relations) {
    return rest;
  }
  const strippedRelations = relations.map(({ valid: _v, ...relRest }) => relRest);
  return {
    ...rest,
    relations: strippedRelations,
  };
}
