import YAML from 'yaml';
import {
  entryFrontmatterSchema,
  extractReferences,
  normalizeEntryId,
  normalizeEntryWorlds,
  validateProjectData,
  type CanonStatus,
  type EntryCategory,
  type ProjectEntryInput,
  type ProjectYamlFileInput,
} from '@schema';
import { parseMarkdownDocument, serializeMarkdownDocument } from './frontmatter';
import type { LoadedEntry, LoadedProject, ProjectSnapshotData } from './types';

function parseYamlFiles(files: Array<{ fileName: string; content: string }>): ProjectYamlFileInput[] {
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

/**
 * 生ファイルスナップショットから検証済みの LoadedProject を構築する
 */
export function buildLoadedProject(snapshot: ProjectSnapshotData): LoadedProject {
  let worldConfigRaw: unknown = null;
  let worldConfigError: string | undefined;

  if (!snapshot.worldYaml) {
    worldConfigError = 'world.yaml が見つかりません';
  } else {
    try {
      worldConfigRaw = YAML.parse(snapshot.worldYaml);
    } catch (err) {
      worldConfigError = `world.yaml パースエラー: ${err instanceof Error ? err.message : String(err)}`;
    }
  }

  const entryInputs: ProjectEntryInput[] = [];
  const loadedEntries: LoadedEntry[] = [];

  for (const file of snapshot.entries) {
    const parsed = parseMarkdownDocument(file.content);
    entryInputs.push({
      fileName: file.fileName,
      frontmatter: parsed.frontmatter,
      body: parsed.body,
      parseError: parsed.parseError,
    });

    const fallbackId = file.fileName.replace(/\.md$/i, '').normalize('NFC');
    if (parsed.parseError || !parsed.frontmatter) {
      loadedEntries.push({
        fileName: file.fileName,
        id: fallbackId,
        lemma: fallbackId,
        raw: file.content,
        body: parsed.body,
        frontmatter: null,
        errors: [parsed.parseError ?? 'frontmatter が不正です'],
      });
      continue;
    }

    const zodRes = entryFrontmatterSchema.safeParse(parsed.frontmatter);
    if (!zodRes.success) {
      const rawId = typeof parsed.frontmatter.id === 'string' ? parsed.frontmatter.id : fallbackId;
      const rawLemma =
        typeof parsed.frontmatter.lemma === 'string' ? parsed.frontmatter.lemma : rawId;
      loadedEntries.push({
        fileName: file.fileName,
        id: rawId,
        lemma: rawLemma,
        raw: file.content,
        body: parsed.body,
        frontmatter: null,
        errors: zodRes.error.issues.map(
          (i) => `${i.path.length > 0 ? `${i.path.join('.')}: ` : ''}${i.message}`,
        ),
      });
    } else {
      loadedEntries.push({
        fileName: file.fileName,
        id: zodRes.data.id,
        lemma: zodRes.data.lemma,
        raw: file.content,
        body: parsed.body,
        frontmatter: zodRes.data,
        errors: [],
      });
    }
  }

  loadedEntries.sort((a, b) => a.lemma.localeCompare(b.lemma, 'ja'));

  const validation = validateProjectData({
    worldConfigRaw,
    worldConfigError,
    entries: entryInputs,
    eventFiles: parseYamlFiles(snapshot.events),
    rulesetFiles: parseYamlFiles(snapshot.rulesets),
  });

  return {
    rootPath: snapshot.rootPath,
    sourceKind: snapshot.sourceKind,
    worldConfig: validation.worldConfig,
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
        fm?.reading ?? '',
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
}

/**
 * 新規項目の初期 Markdown（frontmatter + 見出し骨子）を生成する
 */
export function createNewEntryTemplate(params: NewEntryTemplateParams): {
  id: string;
  fileName: string;
  content: string;
} {
  const normalizedId = normalizeEntryId(params.id);
  const nowIso = new Date().toISOString();

  const fm: Record<string, unknown> = {
    id: normalizedId,
    lemma: normalizedId,
    reading: params.reading?.trim() ?? '',
    category: params.category,
    tags: [],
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

  fm.canon = {
    status: 'draft',
    pinned: false,
    publishable: false,
  };

  fm.generated = {
    by: params.author?.trim() || 'author',
    at: nowIso,
  };

  const body = `## 概要\n\n${normalizedId}の設定メモをここに記述します。\n`;
  return {
    id: normalizedId,
    fileName: `${normalizedId}.md`,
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
 * 編集中の単一 Markdown 文字列をリアルタイム検証する
 */
export function validateSingleEntryMarkdown(raw: string): SingleEntryValidationResult {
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

  const zodRes = entryFrontmatterSchema.safeParse(parsed.frontmatter);
  if (!zodRes.success) {
    return {
      valid: false,
      frontmatter: null,
      body: parsed.body,
      errors: zodRes.error.issues.map(
        (i) => `${i.path.length > 0 ? `${i.path.join('.')}: ` : ''}${i.message}`,
      ),
      targetId: typeof parsed.frontmatter.id === 'string' ? parsed.frontmatter.id : null,
      targetFileName: null,
    };
  }

  return {
    valid: true,
    frontmatter: zodRes.data,
    body: parsed.body,
    errors: [],
    targetId: zodRes.data.id,
    targetFileName: `${zodRes.data.id}.md`,
  };
}
