import { z } from 'zod';

/**
 * 世界設定内での正史・確度ステータス
 */
export const CANON_STATUSES = ['canon', 'draft', 'rumor', 'mystery'] as const;
export type CanonStatus = (typeof CANON_STATUSES)[number];

export const CANON_STATUS_LABELS: Record<CanonStatus, string> = {
  canon: '正史',
  draft: '下書き',
  rumor: '伝承・噂',
  mystery: '例外・謎',
};

/**
 * 項目 frontmatter 用 canon スキーマ
 */
export const entryCanonSchema = z
  .object({
    status: z
      .enum(CANON_STATUSES, {
        errorMap: () => ({
          message: `canon.status は ${CANON_STATUSES.join(' / ')} のいずれかを指定してください`,
        }),
      })
      .optional()
      .default('draft'),
    /** 作者固定フラグ（AI 自動編集や再生成での変更対象から保護） */
    pinned: z.boolean().optional().default(false),
    /** ShinLapedia 等への公開書き出しを許可するか */
    publishable: z.boolean().optional().default(false),
    note: z.string().min(1).optional(),
  })
  .strict();

export type EntryCanon = z.infer<typeof entryCanonSchema>;
