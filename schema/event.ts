import { z } from 'zod';
import { entryCanonSchema } from './canon.js';
import { entryTimeSchema } from './time.js';
import { entryWorldSchema } from './world.js';

/**
 * 年表・事件ログの単一イベントスキーマ（events/*.yaml）
 */
export const worldEventSchema = z.object({
  id: z.string().min(1, 'event.id は必須です'),
  title: z.string().min(1, 'event.title は必須です'),
  time: entryTimeSchema,
  world: entryWorldSchema.optional(),
  /** 関連する場所項目 ID 一覧 */
  places: z.array(z.string().min(1)).optional().default([]),
  /** 関係する人物・組織項目 ID 一覧 */
  participants: z.array(z.string().min(1)).optional().default([]),
  /** 関連項目 ID 一覧 */
  related_entries: z.array(z.string().min(1)).optional().default([]),
  summary: z.string().optional().default(''),
  canon: entryCanonSchema.optional(),
});

export type WorldEvent = z.infer<typeof worldEventSchema>;

/**
 * events/*.yaml ファイル単位のスキーマ（複数イベント配列を保持）
 */
export const eventFileSchema = z.object({
  title: z.string().min(1).optional(),
  events: z.array(worldEventSchema).default([]),
});

export type EventFile = z.infer<typeof eventFileSchema>;
