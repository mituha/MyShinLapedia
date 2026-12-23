import { z } from 'zod';

/**
 * 暦の月定義（任意）
 */
export const calendarMonthSchema = z.object({
  name: z.string().min(1, '暦の月名は必須です'),
  days: z.number().int().positive('日数は正の整数で指定してください').optional(),
});

export type CalendarMonth = z.infer<typeof calendarMonthSchema>;

/**
 * 暦定義（世界ごと・国家ごと・宗教ごとに定義可能）
 */
export const calendarDefSchema = z.object({
  /** 暦 ID（例: 王国暦、旧帝国暦、西暦） */
  id: z.string().min(1, '暦 id は必須です'),
  /** 暦の表示名 */
  name: z.string().min(1, '暦 name は必須です'),
  /** 暦の所有者（世界・国家・宗教などの項目 ID または名称） */
  owner: z.string().min(1).optional(),
  /** プロジェクト共通の絶対時間軸への換算オフセット（未定なら省略可） */
  epoch_offset: z.number().optional(),
  /** 年表記の接頭辞・年号ラベル（例: 王国暦） */
  era_label: z.string().min(1).optional(),
  /** 紀元前（負の年）の表記ラベル（例: 紀元前 / 建国前） */
  negative_prefix: z.string().min(1).optional(),
  /** 月の構成（任意） */
  months: z.array(calendarMonthSchema).optional(),
  description: z.string().optional(),
});

export type CalendarDef = z.infer<typeof calendarDefSchema>;

/**
 * 世界ごとの地図初期設定（任意）
 */
export const worldMapConfigSchema = z.object({
  mode: z.enum(['fictional', 'osm', 'image']).default('fictional'),
  unit: z.string().min(1).default('km'),
  scale: z.number().positive().default(1),
  tiles: z.string().min(1).optional(),
});

export type WorldMapConfig = z.infer<typeof worldMapConfigSchema>;

/**
 * 世界定義（1プロジェクトに複数世界を定義可能）
 */
export const worldDefSchema = z.object({
  /** 世界 ID（例: arcadia, modern） */
  id: z.string().min(1, '世界 id は必須です'),
  /** 世界の表示名 */
  name: z.string().min(1, '世界 name は必須です'),
  description: z.string().optional().default(''),
  /** この世界の既定暦 ID */
  default_calendar: z.string().min(1).optional(),
  /** 適用するルールセット ID 一覧 */
  rulesets: z.array(z.string().min(1)).optional().default([]),
  /** 地図基盤設定（任意） */
  map: worldMapConfigSchema.optional(),
});

export type WorldDef = z.infer<typeof worldDefSchema>;

/**
 * プロジェクト設定（shinlapedia.yaml ルート）の基本オブジェクトスキーマ
 */
export const worldConfigBaseObjectSchema = z.object({
  schema_version: z.string().min(1).default('0.1'),
  title: z.string().min(1, 'title は必須です'),
  subtitle: z.string().optional().default(''),
  description: z.string().optional().default(''),
  author: z
    .object({
      name: z.string().min(1, 'author.name は必須です'),
      description: z.string().optional().default(''),
    })
    .optional(),
  /** プロジェクトの既定世界 ID（項目の world 省略時に採用） */
  default_world: z.string().min(1, 'default_world は必須です'),
  /** プロジェクトに含まれる世界定義（1件以上） */
  worlds: z.array(worldDefSchema).min(1, 'worlds は 1 件以上定義してください'),
  /** プロジェクトで利用する暦定義（世界・国家・宗教ごと） */
  calendars: z.array(calendarDefSchema).optional().default([]),
  /** 将来の生成機能用シード値（任意） */
  seed: z.union([z.string().min(1), z.number()]).optional(),
});

/**
 * プロジェクトルート設定スキーマ（世界・暦定義の整合検証付き）
 */
export const worldConfigSchema = worldConfigBaseObjectSchema
  .passthrough()
  .refine((cfg) => cfg.worlds.some((w) => w.id === cfg.default_world), {
    message: 'default_world は worlds 内に定義されている世界 ID を指定してください',
    path: ['default_world'],
  })
  .refine((cfg) => new Set(cfg.worlds.map((w) => w.id)).size === cfg.worlds.length, {
    message: 'worlds 内に重複した世界 id があります',
    path: ['worlds'],
  })
  .refine((cfg) => new Set(cfg.calendars.map((c) => c.id)).size === cfg.calendars.length, {
    message: 'calendars 内に重複した暦 id があります',
    path: ['calendars'],
  });

export type WorldConfig = z.infer<typeof worldConfigSchema>;

/**
 * 項目 frontmatter 用 world ID スキーマ（配布想定で自由文字列を許容）
 */
export const entryWorldIdSchema = z
  .string()
  .min(1, 'world ID は空にできません')
  .refine((v) => v === v.trim(), {
    message: 'world ID の前後に空白を含めることはできません',
  });

/**
 * 項目 frontmatter 用 world 配列スキーマ（1 件以上・重複なし）
 */
export const entryWorldArraySchema = z
  .array(entryWorldIdSchema)
  .min(1, 'world を配列で指定する場合は 1 件以上必要です')
  .refine((arr) => new Set(arr).size === arr.length, {
    message: 'world 配列に重複した世界観 ID を指定することはできません',
  });

/**
 * 項目 frontmatter 用 world スキーマ（単一文字列または配列）
 */
export const entryWorldSchema = z.union([entryWorldIdSchema, entryWorldArraySchema]);

export type EntryWorld = z.infer<typeof entryWorldSchema>;

/**
 * 項目の world（未指定・単一文字列・配列）を常に string[] へ正規化する
 * defaultWorld を渡した場合、未指定時は [defaultWorld] を返す
 */
export function normalizeEntryWorlds(
  world: EntryWorld | undefined,
  defaultWorld?: string,
): string[] {
  if (!world) {
    return defaultWorld ? [defaultWorld] : [];
  }
  return Array.isArray(world) ? world : [world];
}
