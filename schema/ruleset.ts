import { z } from 'zod';
import { ENTRY_CATEGORIES } from './entry.js';
import { FIELD_LEVELS } from './fields.js';

/**
 * ルールセット内で定義する「場」のメタ情報
 */
export const rulesetFieldDefSchema = z.object({
  label: z.string().min(1, 'field.label は必須です'),
  description: z.string().optional().default(''),
  default_level: z.enum(FIELD_LEVELS).optional(),
});

export type RulesetFieldDef = z.infer<typeof rulesetFieldDefSchema>;

/**
 * 場の整合性条件ルール
 * 例: 「category: 地名 かつ tags: [学校, 魔法] の項目は mana >= medium が必要」
 */
export const rulesetConstraintSchema = z.object({
  id: z.string().min(1, 'constraint.id は必須です'),
  description: z.string().min(1, 'constraint.description は必須です'),
  /** 対象カテゴリ（省略時は全カテゴリ対象） */
  categories: z.array(z.enum(ENTRY_CATEGORIES)).optional(),
  /** すべて一致する必要があるタグ条件 */
  required_tags: z.array(z.string().min(1)).optional().default([]),
  /** 評価する fields キー */
  field: z.string().min(1, 'constraint.field は必須です'),
  /** 要求される最小レベル（これ未満なら警告） */
  min_level: z.enum(FIELD_LEVELS).optional(),
  /** 許容される最大レベル（これ超過なら警告） */
  max_level: z.enum(FIELD_LEVELS).optional(),
  /** 条件未達時に表示するメッセージ */
  message: z.string().min(1).optional(),
});

export type RulesetConstraint = z.infer<typeof rulesetConstraintSchema>;

/**
 * rulesets/*.yaml のスキーマ
 */
export const rulesetSchema = z.object({
  id: z.string().min(1, 'ruleset.id は必須です'),
  name: z.string().min(1, 'ruleset.name は必須です'),
  description: z.string().optional().default(''),
  fields: z.record(z.string().min(1), rulesetFieldDefSchema).optional().default({}),
  constraints: z.array(rulesetConstraintSchema).optional().default([]),
});

export type Ruleset = z.infer<typeof rulesetSchema>;
