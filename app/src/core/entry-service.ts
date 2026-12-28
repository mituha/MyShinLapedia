import YAML from 'yaml';
import {
  analyzeEntryRubyTs,
  applyFolderDefaultsAndNormalize,
  entryFrontmatterSchema,
  extractReferences,
  folderConfigSchema,
  getNovelaidTagsForCategory,
  getParentDirRelativePath,
  isEntryFrontmatterCandidate,
  normalizeEntryId,
  normalizeEntryWorlds,
  normalizeRelativePath,
  resolveInheritedFolderDefaults,
  resolveTargetFolderForCategory,
  SHINLAPEDIA_CONFIG_FILE,
  validateProjectData,
  validateRubyNotationBaseTexts,
  type CanonStatus,
  type EntryCategory,
  type FolderConfig,
  type ProjectEntryInput,
  type ProjectFolderConfigInput,
  type ProjectYamlFileInput,
  type RootShinlapediaConfig,
} from '@schema';
import { parseMarkdownDocument, serializeMarkdownDocument } from './frontmatter';
import type { LoadedEntry, LoadedProject, ProjectSnapshotData } from './types';

function parseYamlFiles(
  files: Array<{ fileName: string; content: string }>,
): ProjectYamlFileInput[] {
  return files.map((f) => {
    try {
      return { fileName: f.fileName, data: YAML.parse(f.content) };
    } catch (err) {
      return {
        fileName: f.fileName,
        data: null,
        parseError: `YAML パースエラー: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  });
}

function parseFolderConfigFiles(
  files: Array<{ dirRelativePath: string; content: string }>,
): ProjectFolderConfigInput[] {
  return files.map((f) => {
    try {
      return { dirRelativePath: f.dirRelativePath, data: YAML.parse(f.content) };
    } catch (err) {
      return {
        dirRelativePath: f.dirRelativePath,
        data: null,
        parseError: `YAML パースエラー: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  });
}

/**
 * 生ファイルスナップショットから、再帰走査・フォルダー継承・検証済みの LoadedProject を構築する
 */
export function buildLoadedProject(snapshot: ProjectSnapshotData): LoadedProject {
  let worldConfigRaw: unknown = null;
  let worldConfigError: string | undefined;

  if (!snapshot.rootConfigYaml) {
    worldConfigError = `${SHINLAPEDIA_CONFIG_FILE} が見つかりません`;
  } else {
    try {
      worldConfigRaw = YAML.parse(snapshot.rootConfigYaml);
    } catch (err) {
      worldConfigError = `${SHINLAPEDIA_CONFIG_FILE} パースエラー: ${
        err instanceof Error ? err.message : String(err)
      }`;
    }
  }

  const parsedFolderInputs = parseFolderConfigFiles(snapshot.folderConfigs);
  const folderMapForEntries = new Map<string, FolderConfig>();
  if (worldConfigRaw && typeof worldConfigRaw === 'object') {
    const rootFolderParsed = folderConfigSchema.safeParse(worldConfigRaw);
    if (rootFolderParsed.success) {
      folderMapForEntries.set('', rootFolderParsed.data);
    }
  }
  for (const fc of parsedFolderInputs) {
    if (fc.parseError || !fc.data) continue;
    const parsed = folderConfigSchema.safeParse(fc.data);
    if (parsed.success) {
      folderMapForEntries.set(normalizeRelativePath(fc.dirRelativePath), parsed.data);
    }
  }

  const entryInputs: ProjectEntryInput[] = [];
  const loadedEntries: LoadedEntry[] = [];

  for (const file of snapshot.entries) {
    const relPath = normalizeRelativePath(file.relativePath || file.fileName);
    const folderPath = getParentDirRelativePath(relPath);
    const parsed = parseMarkdownDocument(file.content);

    entryInputs.push({
      fileName: file.fileName,
      relativePath: relPath,
      frontmatter: parsed.frontmatter,
      body: parsed.body,
      parseError: parsed.parseError,
    });

    // frontmatter 自体が無い非項目ファイル（README.md 等）はエラーにせずスキップ
    if (parsed.parseError && parsed.frontmatter === null && parsed.parseError.includes('見つかりません')) {
      continue;
    }

    const fallbackId = normalizeEntryId(file.fileName.replace(/\.md$/i, ''));
    if (parsed.parseError || !parsed.frontmatter) {
      loadedEntries.push({
        relativePath: relPath,
        folderPath,
        fileName: file.fileName,
        id: fallbackId,
        lemma: fallbackId,
        raw: file.content,
        rawFrontmatter: null,
        body: parsed.body,
        frontmatter: null,
        rubyAnalysis: analyzeEntryRubyTs(fallbackId, null, parsed.body),
        inheritedFromDir: null,
        errors: [parsed.parseError ?? 'frontmatter が不正です'],
      });
      continue;
    }

    const inherited = resolveInheritedFolderDefaults(relPath, folderMapForEntries);
    const hasInheritedRole = Boolean(inherited.category || inherited.tagGroups.length > 0);
    if (!isEntryFrontmatterCandidate(parsed.frontmatter, hasInheritedRole)) {
      continue;
    }

    const normalizedObj = applyFolderDefaultsAndNormalize(
      parsed.frontmatter,
      file.fileName,
      inherited,
    );
    const zodRes = entryFrontmatterSchema.safeParse(normalizedObj);
    if (!zodRes.success) {
      const rawId = typeof normalizedObj.id === 'string' ? normalizedObj.id : fallbackId;
      const rawLemma = typeof normalizedObj.lemma === 'string' ? normalizedObj.lemma : rawId;
      loadedEntries.push({
        relativePath: relPath,
        folderPath,
        fileName: file.fileName,
        id: rawId,
        lemma: rawLemma,
        raw: file.content,
        rawFrontmatter: parsed.frontmatter,
        body: parsed.body,
        frontmatter: null,
        rubyAnalysis: analyzeEntryRubyTs(rawId, null, parsed.body),
        inheritedFromDir: inherited.inheritedFromDir,
        errors: zodRes.error.issues.map(
          (i) => `${i.path.length > 0 ? `${i.path.join('.')}: ` : ''}${i.message}`,
        ),
      });
    } else {
      loadedEntries.push({
        relativePath: relPath,
        folderPath,
        fileName: file.fileName,
        id: zodRes.data.id,
        lemma: zodRes.data.lemma,
        raw: file.content,
        rawFrontmatter: parsed.frontmatter,
        body: parsed.body,
        frontmatter: zodRes.data,
        rubyAnalysis: analyzeEntryRubyTs(zodRes.data.id, zodRes.data, parsed.body),
        inheritedFromDir: inherited.inheritedFromDir,
        errors: validateRubyNotationBaseTexts(zodRes.data, parsed.body),
      });
    }
  }

  loadedEntries.sort((a, b) => a.lemma.localeCompare(b.lemma, 'ja'));

  const validation = validateProjectData({
    worldConfigRaw,
    worldConfigError,
    folderConfigs: parsedFolderInputs,
    entries: entryInputs,
    eventFiles: parseYamlFiles(snapshot.events),
    rulesetFiles: parseYamlFiles(snapshot.rulesets),
  });

  return {
    rootPath: snapshot.settingsRootPath,
    workspaceRoot: snapshot.workspacePath,
    settingsRoot: snapshot.settingsRootPath,
    operationMode: snapshot.operationMode,
    sourceKind: snapshot.sourceKind,
    worldConfig: validation.worldConfig,
    folderConfigs: validation.folderConfigs,
    entries: loadedEntries,
    validation,
  };
}

export interface EntryFilterOptions {
  query: string;
  category: EntryCategory | 'ALL';
  world: string | 'ALL';
  canonStatus: CanonStatus | 'ALL';
}

/**
 * 項目一覧を検索・フィルタする
 */
export function filterEntries(
  entries: LoadedEntry[],
  options: EntryFilterOptions,
  defaultWorld?: string,
): LoadedEntry[] {
  const q = options.query.trim().toLowerCase();

  return entries.filter((entry) => {
    const fm = entry.frontmatter;
    if (options.category !== 'ALL' && fm?.category !== options.category) {
      return false;
    }
    if (options.world !== 'ALL') {
      const worlds = normalizeEntryWorlds(fm?.world, defaultWorld);
      if (!worlds.includes(options.world)) {
        return false;
      }
    }
    if (options.canonStatus !== 'ALL') {
      const status = fm?.canon?.status ?? 'draft';
      if (status !== options.canonStatus) {
        return false;
      }
    }
    if (q) {
      const haystack = [
        entry.id,
        entry.lemma,
        entry.relativePath,
        ...entry.rubyAnalysis.plainReadings,
        fm?.summary ?? '',
        ...(fm?.tags ?? []),
        ...(fm?.synonyms ?? []),
        entry.body,
      ]
        .join('\n')
        .toLowerCase();
      if (!haystack.includes(q)) {
        return false;
      }
    }
    return true;
  });
}

export interface EntryBacklink {
  entryId: string;
  lemma: string;
  category?: EntryCategory;
  reason: 'link' | 'relation' | 'within' | 'relative';
}

/**
 * 指定項目を参照している他項目（被リンク・子場所・関係）を集計する
 */
export function collectBacklinks(targetId: string, entries: LoadedEntry[]): EntryBacklink[] {
  const normTarget = normalizeEntryId(targetId);
  const results: EntryBacklink[] = [];
  const seen = new Set<string>();

  const pushUnique = (item: EntryBacklink) => {
    const key = `${item.entryId}:${item.reason}`;
    if (seen.has(key)) return;
    seen.add(key);
    results.push(item);
  };

  for (const entry of entries) {
    if (entry.id === normTarget) continue;
    const fm = entry.frontmatter;

    if (fm?.place?.within && normalizeEntryId(fm.place.within) === normTarget) {
      pushUnique({
        entryId: entry.id,
        lemma: entry.lemma,
        category: fm.category,
        reason: 'within',
      });
    }

    if (fm?.place?.relative?.some((r) => normalizeEntryId(r.target) === normTarget)) {
      pushUnique({
        entryId: entry.id,
        lemma: entry.lemma,
        category: fm.category,
        reason: 'relative',
      });
    }

    if (fm?.relations?.some((r) => normalizeEntryId(r.target) === normTarget)) {
      pushUnique({
        entryId: entry.id,
        lemma: entry.lemma,
        category: fm.category,
        reason: 'relation',
      });
    }

    const refs = extractReferences(entry.body);
    if (refs.links.some((l) => l.target === normTarget)) {
      pushUnique({
        entryId: entry.id,
        lemma: entry.lemma,
        category: fm?.category,
        reason: 'link',
      });
    }
  }

  return results;
}

export interface NewEntryTemplateParams {
  id: string;
  reading?: string;
  category: EntryCategory;
  world?: string;
  author?: string;
  /** 格納先フォルダー相対パス（未指定時はカテゴリ・フォルダー設定から自動解決） */
  folderDir?: string;
  rootConfig?: RootShinlapediaConfig | null;
  folderConfigs?: ReadonlyMap<string, FolderConfig>;
  /** 小説原稿から作成する場合の出典情報 */
  novelSource?: {
    path: string;
    work?: string;
    chapter?: string;
    excerpt?: string;
  };
}

/**
 * 新規項目の初期 Markdown（novelaide 互換タグ・格納先相対パス・出典付き）を生成する
 */
export function createNewEntryTemplate(params: NewEntryTemplateParams): {
  id: string;
  fileName: string;
  folderDir: string;
  relativePath: string;
  content: string;
} {
  const normalizedId = normalizeEntryId(params.id);
  const nowIso = new Date().toISOString();

  const resolvedFolder =
    params.folderDir !== undefined
      ? normalizeRelativePath(params.folderDir)
      : resolveTargetFolderForCategory(
          params.category,
          params.rootConfig ?? null,
          params.folderConfigs ?? new Map(),
        );

  const fileName = `${normalizedId}.md`;
  const relativePath = resolvedFolder ? `${resolvedFolder}/${fileName}` : fileName;

  // shinlapedia.yaml を知らない novelaide パネルでも分類できるよう互換タグを付与
  const compatTags = getNovelaidTagsForCategory(params.category);

  const fm: Record<string, unknown> = {
    id: normalizedId,
    lemma: normalizedId,
    title: normalizedId,
    reading: params.reading?.trim() ?? '',
    category: params.category,
    tags: compatTags,
    status: 'draft',
  };

  if (params.world) {
    fm.world = params.world;
  }

  if (params.category === '人物') {
    fm.profile = {
      role: '未設定',
    };
  }

  if (params.category === '地名') {
    fm.place = {
      relative: [],
    };
  }

  if (params.novelSource?.path) {
    const src: Record<string, string> = { path: params.novelSource.path };
    if (params.novelSource.work) src.work = params.novelSource.work;
    if (params.novelSource.chapter) src.chapter = params.novelSource.chapter;
    if (params.novelSource.excerpt) src.excerpt = params.novelSource.excerpt;
    fm.source = src;
  }

  fm.canon = {
    status: 'draft',
    pinned: false,
    publishable: false,
  };

  fm.generated = {
    by: params.author?.trim() || 'author',
    at: nowIso,
  };

  const excerptSection = params.novelSource?.excerpt
    ? `\n## 参照抜粋\n\n> ${params.novelSource.excerpt.replace(/\r?\n/g, '\n> ')}\n`
    : '';
  const body = `## 概要\n\n${normalizedId}の設定メモをここに記述します。\n${excerptSection}`;

  return {
    id: normalizedId,
    fileName,
    folderDir: resolvedFolder,
    relativePath,
    content: serializeMarkdownDocument(fm, body),
  };
}

export interface SingleEntryValidationResult {
  valid: boolean;
  frontmatter: LoadedEntry['frontmatter'];
  body: string;
  errors: string[];
  targetId: string | null;
  targetFileName: string | null;
}

/**
 * 編集中の単一 Markdown 文字列をリアルタイム検証する（フォルダー継承考慮）
 */
export function validateSingleEntryMarkdown(
  raw: string,
  options?: {
    relativePath?: string;
    fileName?: string;
    folderConfigs?: ReadonlyMap<string, FolderConfig>;
  },
): SingleEntryValidationResult {
  const parsed = parseMarkdownDocument(raw);
  if (parsed.parseError || !parsed.frontmatter) {
    return {
      valid: false,
      frontmatter: null,
      body: parsed.body,
      errors: [parsed.parseError ?? 'frontmatter を読み込めません'],
      targetId: null,
      targetFileName: null,
    };
  }

  const relPath = options?.relativePath ?? options?.fileName ?? '';
  const fileName = options?.fileName ?? relPath.split('/').pop() ?? 'untitled.md';
  const inherited =
    relPath && options?.folderConfigs
      ? resolveInheritedFolderDefaults(relPath, options.folderConfigs)
      : undefined;

  const normalized = applyFolderDefaultsAndNormalize(parsed.frontmatter, fileName, inherited);
  const zodRes = entryFrontmatterSchema.safeParse(normalized);
  if (!zodRes.success) {
    return {
      valid: false,
      frontmatter: null,
      body: parsed.body,
      errors: zodRes.error.issues.map(
        (i) => `${i.path.length > 0 ? `${i.path.join('.')}: ` : ''}${i.message}`,
      ),
      targetId: typeof normalized.id === 'string' ? normalized.id : null,
      targetFileName: null,
    };
  }

  const rubyErrors = validateRubyNotationBaseTexts(zodRes.data, parsed.body);
  return {
    valid: rubyErrors.length === 0,
    frontmatter: zodRes.data,
    body: parsed.body,
    errors: rubyErrors,
    targetId: zodRes.data.id,
    targetFileName: `${zodRes.data.id}.md`,
  };
}
