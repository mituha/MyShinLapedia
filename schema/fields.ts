import { z } from 'zod';

/**
 * 場（魔力・迷宮濃度等）の段階レベル
 */
export const FIELD_LEVELS = ['none', 'low', 'medium', 'high', 'extreme'] as const;
export type FieldLevel = (typeof FIELD_LEVELS)[number];

export const FIELD_LEVEL_LABELS: Record<FieldLevel, string> = {
  none: 'なし (none)',
  low: '低 (low)',
  medium: '中 (medium)',
  high: '高 (high)',
  extreme: '極高 (extreme)',
};

export const FIELD_LEVEL_RANK: Record<FieldLevel, number> = {
  none: 0,
  low: 1,
  medium: 2,
  high: 3,
  extreme: 4,
};

/**
 * 段階文字列または 0.0〜1.0 の数値を許容するレベルスキーマ
 */
export const fieldLevelValueSchema = z.union([
  z.enum(FIELD_LEVELS, {
    errorMap: () => ({
      message: `fields.*.level は ${FIELD_LEVELS.join(' / ')} または 0.0〜1.0 の数値で指定してください`,
    }),
  }),
  z.number().min(0, 'fields.*.level の数値は 0.0 以上で指定してください').max(1, 'fields.*.level の数値は 1.0 以下で指定してください'),
]);

export type FieldLevelValue = z.infer<typeof fieldLevelValueSchema>;

export const fieldValueSchema = z
  .object({
    level: fieldLevelValueSchema,
    note: z.string().min(1).optional(),
  })
  .strict();

export type FieldValue = z.infer<typeof fieldValueSchema>;

/**
 * 項目 frontmatter 用 fields スキーマ
 */
export const entryFieldsSchema = z.record(z.string().min(1), fieldValueSchema);

export type EntryFields = z.infer<typeof entryFieldsSchema>;

/**
 * 0.0〜1.0 の数値を5段階レベルへ丸める（段階文字列はそのまま返す）
 */
export function normalizeFieldLevel(value: FieldLevelValue): FieldLevel {
  if (typeof value === 'string') return value;
  if (value <= 0.05) return 'none';
  if (value < 0.35) return 'low';
  if (value < 0.65) return 'medium';
  if (value < 0.9) return 'high';
  return 'extreme';
}

/**
 * レベルを比較可能な 0〜4 のランク数値に変換する
 */
export function fieldLevelToRank(value: FieldLevelValue): number {
  return FIELD_LEVEL_RANK[normalizeFieldLevel(value)];
}

export interface ResolvedFieldValue {
  key: string;
  value: FieldValue;
  normalizedLevel: FieldLevel;
  /** 継承元の項目 ID（自項目で定義されている場合は null） */
  inheritedFrom: string | null;
}

/**
 * 自項目の fields と place.within の親チェーンから、継承を含む有効な fields を解決する
 * 循環参照がある場合は安全に打ち切る
 */
export function resolveEntryFields<
  T extends { id: string; fields?: EntryFields; place?: { within?: string } },
>(entryId: string, entriesById: ReadonlyMap<string, T>): ResolvedFieldValue[] {
  const resolved = new Map<string, ResolvedFieldValue>();
  const visited = new Set<string>();

  let currentId: string | undefined = entryId;
  let depth = 0;

  while (currentId && !visited.has(currentId)) {
    visited.add(currentId);
    const current = entriesById.get(currentId);
    if (!current) break;

    if (current.fields) {
      for (const [key, val] of Object.entries(current.fields)) {
        if (!resolved.has(key)) {
          resolved.set(key, {
            key,
            value: val,
            normalizedLevel: normalizeFieldLevel(val.level),
            inheritedFrom: depth === 0 ? null : current.id,
          });
        }
      }
    }

    currentId = current.place?.within;
    depth++;
  }

  return Array.from(resolved.values());
}
