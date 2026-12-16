import { z } from 'zod';
import type { CalendarDef } from './world.js';

/**
 * 年代の確度
 */
export const TIME_CERTAINTIES = ['exact', 'circa', 'unknown'] as const;
export type TimeCertainty = (typeof TIME_CERTAINTIES)[number];

export const TIME_CERTAINTY_LABELS: Record<TimeCertainty, string> = {
  exact: '確定',
  circa: '約（概算）',
  unknown: '不明',
};

/**
 * 単一の時点表現（紀元前は負の year）
 */
export const timePointSchema = z
  .object({
    year: z.number().int('year は整数で指定してください'),
    month: z.number().int().min(1).optional(),
    day: z.number().int().min(1).optional(),
    /** 暦 ID（省略時は所属国家・包含場所・世界の既定暦で解決） */
    calendar: z.string().min(1).optional(),
    /** 自由表記の補足ラベル（例: 春頃、大戦直後） */
    label: z.string().min(1).optional(),
  })
  .strict();

export type TimePoint = z.infer<typeof timePointSchema>;

/**
 * 単一時点、または複数暦併記のための時点配列
 */
export const timePointValueSchema = z.union([
  timePointSchema,
  z.array(timePointSchema).min(1, '複数暦の時点配列は 1 件以上必要です'),
]);

export type TimePointValue = z.infer<typeof timePointValueSchema>;

/**
 * 項目 frontmatter 用 time スキーマ（存在期間または事件の時点）
 */
export const entryTimeSchema = z
  .object({
    from: timePointValueSchema.optional(),
    /** null は「現在も存在」を明示 */
    to: timePointValueSchema.nullable().optional(),
    certainty: z
      .enum(TIME_CERTAINTIES, {
        errorMap: () => ({
          message: `time.certainty は ${TIME_CERTAINTIES.join(' / ')} のいずれかを指定してください`,
        }),
      })
      .optional(),
    note: z.string().min(1).optional(),
  })
  .strict();

export type EntryTime = z.infer<typeof entryTimeSchema>;

/**
 * relations[].valid 用有効期間スキーマ
 */
export const relationValidSchema = z
  .object({
    from: timePointValueSchema.optional(),
    to: timePointValueSchema.nullable().optional(),
    note: z.string().min(1).optional(),
  })
  .strict();

export type RelationValid = z.infer<typeof relationValidSchema>;

/**
 * 時点（単一または配列）を配列へ正規化する
 */
export function normalizeTimePoints(value: TimePointValue | null | undefined): TimePoint[] {
  if (!value) return [];
  return Array.isArray(value) ? value : [value];
}

/**
 * 暦定義を用いて絶対時間軸の年へ換算する（換算基準 epoch_offset が無い場合は null）
 */
export function toAbsoluteYear(
  point: TimePoint,
  calendarsById: ReadonlyMap<string, CalendarDef>,
  fallbackCalendarId?: string,
): number | null {
  const calId = point.calendar ?? fallbackCalendarId;
  if (!calId) return null;
  const cal = calendarsById.get(calId);
  if (!cal || cal.epoch_offset === undefined) return null;
  return point.year + cal.epoch_offset;
}

/**
 * 単一時点を日本語表示文字列へ整形する
 */
export function formatTimePoint(
  point: TimePoint,
  calendarsById?: ReadonlyMap<string, CalendarDef>,
): string {
  const cal = point.calendar ? calendarsById?.get(point.calendar) : undefined;
  const prefix = cal?.era_label ?? point.calendar ?? '';
  const negPrefix = cal?.negative_prefix ?? '紀元前';
  const yearPart = point.year < 0 ? `${negPrefix}${Math.abs(point.year)}年` : `${point.year}年`;
  const monthPart = point.month !== undefined ? `${point.month}月` : '';
  const dayPart = point.day !== undefined ? `${point.day}日` : '';
  const base = `${prefix ? `${prefix} ` : ''}${yearPart}${monthPart}${dayPart}`;
  return point.label ? `${base}（${point.label}）` : base;
}

/**
 * 時点（単一または複数暦併記）を文字列へ整形する
 */
export function formatTimePointValue(
  value: TimePointValue | null | undefined,
  calendarsById?: ReadonlyMap<string, CalendarDef>,
): string {
  const points = normalizeTimePoints(value);
  if (points.length === 0) return '';
  return points.map((p) => formatTimePoint(p, calendarsById)).join(' ／ ');
}

/**
 * 期間（from 〜 to）を表示文字列へ整形する
 */
export function formatTimeSpan(
  span: Pick<EntryTime, 'from' | 'to' | 'certainty'>,
  calendarsById?: ReadonlyMap<string, CalendarDef>,
): string {
  const fromStr = formatTimePointValue(span.from, calendarsById);
  const toStr = span.to === null ? '現在' : formatTimePointValue(span.to, calendarsById);
  const circaPrefix = span.certainty === 'circa' ? '約 ' : '';

  if (fromStr && toStr) {
    return `${circaPrefix}${fromStr} 〜 ${toStr}`;
  }
  if (fromStr) {
    return `${circaPrefix}${fromStr}`;
  }
  if (toStr) {
    return `〜 ${toStr}`;
  }
  return span.certainty === 'unknown' ? '年代不明' : '';
}
