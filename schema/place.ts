import { z } from 'zod';

/**
 * 場所の相対関係 推奨語彙（統制外も警告付きで許容）
 */
export const PLACE_RELATIONS = [
  'north_of',
  'south_of',
  'east_of',
  'west_of',
  'near',
  'far_from',
  'across_from',
  'upstream_of',
  'downstream_of',
  'on_route',
] as const;

export type PlaceRelation = (typeof PLACE_RELATIONS)[number];

export const PLACE_RELATION_LABELS: Record<PlaceRelation, string> = {
  north_of: '北',
  south_of: '南',
  east_of: '東',
  west_of: '西',
  near: '近郊',
  far_from: '遠方',
  across_from: '向こう側',
  upstream_of: '上流',
  downstream_of: '下流',
  on_route: '街道沿い',
};

const PLACE_RELATION_SET = new Set<string>(PLACE_RELATIONS);

/**
 * 既知の相対関係語彙かどうかを判定する
 */
export function isKnownPlaceRelation(relation: string): relation is PlaceRelation {
  return PLACE_RELATION_SET.has(relation);
}

/**
 * 相対関係語彙の表示ラベルを取得する（統制外はそのまま返す）
 */
export function getPlaceRelationLabel(relation: string): string {
  return isKnownPlaceRelation(relation) ? PLACE_RELATION_LABELS[relation] : relation;
}

/**
 * 相対距離表現（unit は 日 / 里 / km 等の自由文字列）
 */
export const placeDistanceSchema = z
  .object({
    value: z.number().nonnegative('distance.value は 0 以上の数値で指定してください'),
    unit: z.string().min(1, 'distance.unit は必須です'),
  })
  .strict();

export type PlaceDistance = z.infer<typeof placeDistanceSchema>;

/**
 * 他場所との相対関係（統制外 relation も許容し、validate で警告を出す）
 */
export const placeRelativeSchema = z
  .object({
    relation: z.string().min(1, 'place.relative[].relation は必須です'),
    target: z.string().min(1, 'place.relative[].target は必須です'),
    distance: placeDistanceSchema.optional(),
    note: z.string().min(1).optional(),
  })
  .strict();

export type PlaceRelative = z.infer<typeof placeRelativeSchema>;

/**
 * 任意の地図座標（架空世界では疑似座標、pinned で再生成時の移動を保護）
 */
export const placeGeoSchema = z
  .object({
    lat: z.number().finite(),
    lng: z.number().finite(),
    pinned: z.boolean().optional().default(false),
  })
  .strict();

export type PlaceGeo = z.infer<typeof placeGeoSchema>;

/**
 * 項目 frontmatter 用 place スキーマ
 */
export const entryPlaceSchema = z
  .object({
    /** 包含する親場所項目 ID（包含チェックおよび fields 継承に使用） */
    within: z.string().min(1).optional(),
    /** 他項目との相対位置関係 */
    relative: z.array(placeRelativeSchema).optional().default([]),
    /** 任意の地図配置座標 */
    geo: placeGeoSchema.optional(),
  })
  .strict();

export type EntryPlace = z.infer<typeof entryPlaceSchema>;
