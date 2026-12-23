import { z } from 'zod';
import { entryCanonSchema, type EntryCanon } from './canon.js';
import { ENTRY_CATEGORIES, type EntryCategory } from './entry.js';
import { entryFieldsSchema, type EntryFields } from './fields.js';
import {
  entryWorldSchema,
  worldConfigBaseObjectSchema,
  type EntryWorld,
} from './world.js';

/** 管理フォルダー判定に用いる固定設定ファイル名 */
export const SHINLAPEDIA_CONFIG_FILE = 'shinlapedia.yaml';

/** システム中間生成物用の固定予約フォルダー名（走査除外） */
export const SYSTEM_RESERVED_DIR = '.shinlapedia';

/** 設定ルート配下の再帰走査から除外する予約・ビルド・構造化専用フォルダー名 */
export const EXCLUDED_SCAN_DIRS = [
  'node_modules',
  'target',
  'dist',
  'events',
  'rulesets',
  'maps',
  'snapshots',
] as const;

export const MAX_SCAN_DEPTH = 16;

/**
 * カテゴリ → novelaide 互換タグ（tagGroups）の対応表
 * shinlapedia.yaml を知らない novelaide 側パネルでも分類できるよう新規作成時に併記する
 */
export const CATEGORY_TO_NOVELAID_TAGS: Partial<Record<EntryCategory, string[]>> = {
  人物: ['character'],
  地名: ['location'],
  世界観: ['location'],
  現象・出来事: ['plot'],
  '道具・アイテム': ['item'],
  組織: ['term'],
  '技能・魔法': ['term'],
  概念: ['term'],
};

/**
 * カテゴリ → 新規項目格納フォルダーの組み込み既定名
 */
export const DEFAULT_CATEGORY_FOLDERS: Record<EntryCategory, string> = {
  世界観: '世界観',
  作品: '作品',
  人物: '人物',
  組織: '組織',
  地名: '地名',
  '種族・生物': '種族・生物',
  'モンスター・魔物': 'モンスター',
  '道具・アイテム': 'アイテム',
  '技能・魔法': '魔法',
  '現象・出来事': '出来事',
  概念: '概念',
  '書物・媒体': '書物',
  '食べ物・料理': '食べ物',
  その他: '',
};

/**
 * フォルダー記述の defaults スキーマ
 */
export const folderDefaultsSchema = z
  .object({
    world: entryWorldSchema.optional(),
    tags: z.array(z.string().min(1)).optional(),
    status: z.enum(['published', 'draft']).optional(),
    canon: entryCanonSchema.partial().optional(),
    place: z
      .object({
        within: z.string().min(1).optional(),
      })
      .passthrough()
      .optional(),
    fields: entryFieldsSchema.optional(),
  })
  .passthrough();

export type FolderDefaults = z.infer<typeof folderDefaultsSchema>;

/**
 * サブフォルダー shinlapedia.yaml のスキーマ（ルートにも共用可能）
 */
export const folderConfigSchema = z
  .object({
    label: z.string().min(1).optional(),
    description: z.string().optional(),
    icon: z.string().min(1).optional(),
    order: z.number().optional(),
    category: z.enum(ENTRY_CATEGORIES).optional(),
    tagGroups: z.array(z.string().min(1)).optional(),
    exclude: z.boolean().optional(),
    defaults: folderDefaultsSchema.optional(),
    /** ルート用: カテゴリ → サブフォルダー相対パスの明示対応マップ */
    categoryFolders: z.record(z.string().min(1), z.string()).optional(),
  })
  .passthrough();

export type FolderConfig = z.infer<typeof folderConfigSchema>;

/**
 * 設定ルート（最外側）shinlapedia.yaml のスキーマ
 * プロジェクト全体設定（世界・暦等）とフォルダー設定を兼ねる
 */
export const rootShinlapediaConfigSchema = worldConfigBaseObjectSchema
  .merge(folderConfigSchema)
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

export type RootShinlapediaConfig = z.infer<typeof rootShinlapediaConfigSchema>;

export interface InheritedFolderSettings {
  category?: EntryCategory;
  tagGroups: string[];
  world?: EntryWorld;
  tags: string[];
  status?: 'published' | 'draft';
  canon?: Partial<EntryCanon>;
  placeWithin?: string;
  fields?: EntryFields;
  /** 継承に効いた最も近いフォルダー相対パス（ルートなら ""、未継承なら null） */
  inheritedFromDir: string | null;
  /** 直近フォルダーのカテゴリ（移動時の不一致チェック用） */
  nearestFolderCategory?: EntryCategory;
}

/**
 * 相対パスを `/` 区切り・先頭末尾スラッシュなしへ正規化する
 */
export function normalizeRelativePath(p: string): string {
  return p.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
}

/**
 * ファイルの相対パスから親ディレクトリ相対パスを返す（ルート直下なら ""）
 */
export function getParentDirRelativePath(relativePath: string): string {
  const norm = normalizeRelativePath(relativePath);
  const idx = norm.lastIndexOf('/');
  return idx < 0 ? '' : norm.slice(0, idx);
}

/**
 * 指定ディレクトリの祖先チェーンを外側（""）から内側へ列挙する
 */
export function getAncestorDirPaths(dirRelativePath: string): string[] {
  const norm = normalizeRelativePath(dirRelativePath);
  if (!norm) return [''];
  const parts = norm.split('/').filter(Boolean);
  const chain: string[] = [''];
  let current = '';
  for (const part of parts) {
    current = current ? `${current}/${part}` : part;
    chain.push(current);
  }
  return chain;
}

/**
 * 最も近い祖先フォルダーの shinlapedia.yaml を優先してフォルダー既定値を継承解決する
 */
export function resolveInheritedFolderDefaults(
  entryRelativePath: string,
  folderConfigsByDir: ReadonlyMap<string, FolderConfig>,
): InheritedFolderSettings {
  const parentDir = getParentDirRelativePath(entryRelativePath);
  const ancestors = getAncestorDirPaths(parentDir);

  let category: EntryCategory | undefined;
  let nearestFolderCategory: EntryCategory | undefined;
  let world: EntryWorld | undefined;
  let status: 'published' | 'draft' | undefined;
  let placeWithin: string | undefined;
  let canon: Partial<EntryCanon> | undefined;
  let fields: EntryFields | undefined;
  const tagGroupSet = new Set<string>();
  const tagSet = new Set<string>();
  let inheritedFromDir: string | null = null;

  for (const dir of ancestors) {
    const cfg = folderConfigsByDir.get(dir);
    if (!cfg) continue;

    if (cfg.category) {
      category = cfg.category;
      nearestFolderCategory = cfg.category;
      inheritedFromDir = dir;
    }
    if (cfg.tagGroups) {
      for (const tg of cfg.tagGroups) {
        tagGroupSet.add(tg);
      }
      inheritedFromDir = dir;
    }
    if (cfg.defaults) {
      if (cfg.defaults.world !== undefined) {
        world = cfg.defaults.world;
        inheritedFromDir = dir;
      }
      if (cfg.defaults.tags) {
        for (const t of cfg.defaults.tags) {
          tagSet.add(t);
        }
        inheritedFromDir = dir;
      }
      if (cfg.defaults.status !== undefined) {
        status = cfg.defaults.status;
        inheritedFromDir = dir;
      }
      if (cfg.defaults.canon) {
        canon = { ...(canon ?? {}), ...cfg.defaults.canon };
        inheritedFromDir = dir;
      }
      if (cfg.defaults.place?.within) {
        placeWithin = cfg.defaults.place.within;
        inheritedFromDir = dir;
      }
      if (cfg.defaults.fields) {
        fields = { ...(fields ?? {}), ...cfg.defaults.fields };
        inheritedFromDir = dir;
      }
    }
  }

  return {
    category,
    nearestFolderCategory,
    tagGroups: Array.from(tagGroupSet),
    world,
    tags: Array.from(tagSet),
    status,
    canon,
    placeWithin,
    fields,
    inheritedFromDir,
  };
}

/**
 * 新規項目作成時の格納先フォルダー相対パスをカテゴリから決定する
 * 優先順: 1. サブフォルダー shinlapedia.yaml の category 一致 (order 昇順)
 *         2. ルート shinlapedia.yaml の categoryFolders[category]
 *         3. 組み込み既定フォルダー名
 */
export function resolveTargetFolderForCategory(
  category: EntryCategory,
  rootConfig: Pick<RootShinlapediaConfig, 'categoryFolders'> | null | undefined,
  folderConfigsByDir: ReadonlyMap<string, FolderConfig>,
): string {
  const matchedSubfolders: Array<{ dir: string; order: number }> = [];
  for (const [dir, cfg] of folderConfigsByDir.entries()) {
    if (!dir || cfg.exclude) continue;
    if (cfg.category === category) {
      matchedSubfolders.push({ dir, order: cfg.order ?? Number.MAX_SAFE_INTEGER });
    }
  }
  if (matchedSubfolders.length > 0) {
    matchedSubfolders.sort((a, b) => a.order - b.order || a.dir.localeCompare(b.dir, 'ja'));
    return matchedSubfolders[0].dir;
  }

  const mapped = rootConfig?.categoryFolders?.[category];
  if (typeof mapped === 'string') {
    return normalizeRelativePath(mapped);
  }

  return DEFAULT_CATEGORY_FOLDERS[category] ?? '';
}

/**
 * カテゴリに対応する novelaide 互換タグ配列を返す
 */
export function getNovelaidTagsForCategory(category: EntryCategory): string[] {
  return [...(CATEGORY_TO_NOVELAID_TAGS[category] ?? [])];
}
