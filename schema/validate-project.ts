import {
  applyFolderDefaultsAndNormalize,
  ENTRY_TAG_ALIASES,
  entryFrontmatterSchema,
  isEntryFrontmatterCandidate,
  normalizeEntryId,
  validateRubyNotationBaseTexts,
  type EntryFrontmatter,
} from './entry.js';
import { eventFileSchema, type EventFile } from './event.js';
import {
  FIELD_LEVEL_RANK,
  fieldLevelToRank,
  resolveEntryFields,
} from './fields.js';
import {
  folderConfigSchema,
  normalizeRelativePath,
  resolveInheritedFolderDefaults,
  rootShinlapediaConfigSchema,
  SHINLAPEDIA_CONFIG_FILE,
  type FolderConfig,
  type RootShinlapediaConfig,
} from './folder.js';
import { extractReferences } from './links.js';
import { isKnownPlaceRelation } from './place.js';
import { rulesetSchema, type Ruleset } from './ruleset.js';
import { normalizeTimePoints, toAbsoluteYear } from './time.js';
import { normalizeEntryWorlds, type CalendarDef } from './world.js';

export type ValidationSeverity = 'error' | 'warning' | 'info';

export interface ValidationIssue {
  severity: ValidationSeverity;
  code: string;
  file?: string;
  entryId?: string;
  message: string;
}

export interface ProjectEntryInput {
  fileName: string;
  /** 設定ルートからの相対パス（省略時は fileName を使用） */
  relativePath?: string;
  frontmatter: unknown;
  body: string;
  parseError?: string;
}

export interface ProjectFolderConfigInput {
  /** 設定ルートからのフォルダー相対パス（ルート自身は ""） */
  dirRelativePath: string;
  data: unknown;
  parseError?: string;
}

export interface ProjectYamlFileInput {
  fileName: string;
  data: unknown;
  parseError?: string;
}

export interface ProjectValidationInput {
  worldConfigRaw: unknown;
  worldConfigError?: string;
  folderConfigs?: ProjectFolderConfigInput[];
  entries: ProjectEntryInput[];
  eventFiles?: ProjectYamlFileInput[];
  rulesetFiles?: ProjectYamlFileInput[];
}

export interface ValidatedEntryRecord {
  fileName: string;
  relativePath: string;
  frontmatter: EntryFrontmatter;
  body: string;
  inheritedFromDir: string | null;
}

export interface ProjectValidationResult {
  worldConfig: RootShinlapediaConfig | null;
  folderConfigs: Map<string, FolderConfig>;
  validEntries: ValidatedEntryRecord[];
  skippedFiles: string[];
  eventFiles: Array<{ fileName: string; data: EventFile }>;
  rulesets: Array<{ fileName: string; data: Ruleset }>;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  infos: ValidationIssue[];
  missingLinks: string[];
  stats: {
    entryCount: number;
    skippedCount: number;
    folderConfigCount: number;
    eventCount: number;
    rulesetCount: number;
    totalLinks: number;
    missingLinkCount: number;
  };
}

function formatZodIssues(
  issues: ReadonlyArray<{ path: readonly PropertyKey[]; message: string }>,
): string[] {
  return issues.map((i) => {
    const p = i.path.length > 0 ? `${i.path.map(String).join('.')}: ` : '';
    return `${p}${i.message}`;
  });
}

/**
 * プロジェクト全体データを Node 非依存で検証する（CLI とデスクトップアプリで共有）
 * - shinlapedia.yaml（ルート＋サブフォルダー継承）・再帰走査・novelaide 設定 md 互換に対応
 */
export function validateProjectData(input: ProjectValidationInput): ProjectValidationResult {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];
  const infos: ValidationIssue[] = [];
  const folderConfigs = new Map<string, FolderConfig>();

  // 1. ルート shinlapedia.yaml 検証
  let worldConfig: RootShinlapediaConfig | null = null;
  if (input.worldConfigError) {
    errors.push({
      severity: 'error',
      code: 'ROOT_CONFIG_PARSE',
      file: SHINLAPEDIA_CONFIG_FILE,
      message: input.worldConfigError,
    });
  } else {
    const parsed = rootShinlapediaConfigSchema.safeParse(input.worldConfigRaw);
    if (!parsed.success) {
      for (const msg of formatZodIssues(parsed.error.issues)) {
        errors.push({
          severity: 'error',
          code: 'ROOT_CONFIG_SCHEMA',
          file: SHINLAPEDIA_CONFIG_FILE,
          message: msg,
        });
      }
    } else {
      worldConfig = parsed.data;
      folderConfigs.set('', parsed.data);
    }
  }

  // 1.5. サブフォルダー shinlapedia.yaml 検証
  for (const fc of input.folderConfigs ?? []) {
    const dirNorm = normalizeRelativePath(fc.dirRelativePath);
    const fileLabel = dirNorm
      ? `${dirNorm}/${SHINLAPEDIA_CONFIG_FILE}`
      : SHINLAPEDIA_CONFIG_FILE;
    if (!dirNorm) continue; // ルートは上で検証済み

    if (fc.parseError) {
      errors.push({
        severity: 'error',
        code: 'FOLDER_CONFIG_PARSE',
        file: fileLabel,
        message: fc.parseError,
      });
      continue;
    }
    const parsed = folderConfigSchema.safeParse(fc.data);
    if (!parsed.success) {
      for (const msg of formatZodIssues(parsed.error.issues)) {
        errors.push({
          severity: 'error',
          code: 'FOLDER_CONFIG_SCHEMA',
          file: fileLabel,
          message: msg,
        });
      }
    } else {
      folderConfigs.set(dirNorm, parsed.data);
    }
  }

  const definedWorldIds = new Set((worldConfig?.worlds ?? []).map((w) => w.id));
  const calendarsById = new Map<string, CalendarDef>(
    (worldConfig?.calendars ?? []).map((c) => [c.id, c]),
  );

  if (worldConfig) {
    for (const w of worldConfig.worlds) {
      if (w.default_calendar && !calendarsById.has(w.default_calendar)) {
        warnings.push({
          severity: 'warning',
          code: 'UNKNOWN_DEFAULT_CALENDAR',
          file: SHINLAPEDIA_CONFIG_FILE,
          message: `世界 "${w.id}" の default_calendar "${w.default_calendar}" が calendars に定義されていません`,
        });
      }
    }
  }

  // 2. rulesets/*.yaml 検証
  const rulesets: Array<{ fileName: string; data: Ruleset }> = [];
  const rulesetIds = new Set<string>();
  for (const rf of input.rulesetFiles ?? []) {
    if (rf.parseError) {
      errors.push({
        severity: 'error',
        code: 'RULESET_PARSE',
        file: `rulesets/${rf.fileName}`,
        message: rf.parseError,
      });
      continue;
    }
    const parsed = rulesetSchema.safeParse(rf.data);
    if (!parsed.success) {
      for (const msg of formatZodIssues(parsed.error.issues)) {
        errors.push({
          severity: 'error',
          code: 'RULESET_SCHEMA',
          file: `rulesets/${rf.fileName}`,
          message: msg,
        });
      }
    } else {
      if (rulesetIds.has(parsed.data.id)) {
        errors.push({
          severity: 'error',
          code: 'RULESET_DUPLICATE_ID',
          file: `rulesets/${rf.fileName}`,
          message: `ルールセット id "${parsed.data.id}" が重複しています`,
        });
      }
      rulesetIds.add(parsed.data.id);
      rulesets.push({ fileName: rf.fileName, data: parsed.data });
    }
  }

  // 3. events/*.yaml 検証
  const eventFiles: Array<{ fileName: string; data: EventFile }> = [];
  const eventIds = new Set<string>();
  let eventCount = 0;
  for (const ef of input.eventFiles ?? []) {
    if (ef.parseError) {
      errors.push({
        severity: 'error',
        code: 'EVENT_PARSE',
        file: `events/${ef.fileName}`,
        message: ef.parseError,
      });
      continue;
    }
    const parsed = eventFileSchema.safeParse(ef.data);
    if (!parsed.success) {
      for (const msg of formatZodIssues(parsed.error.issues)) {
        errors.push({
          severity: 'error',
          code: 'EVENT_SCHEMA',
          file: `events/${ef.fileName}`,
          message: msg,
        });
      }
    } else {
      for (const ev of parsed.data.events) {
        eventCount++;
        if (eventIds.has(ev.id)) {
          errors.push({
            severity: 'error',
            code: 'EVENT_DUPLICATE_ID',
            file: `events/${ef.fileName}`,
            message: `イベント id "${ev.id}" が重複しています`,
          });
        }
        eventIds.add(ev.id);
      }
      eventFiles.push({ fileName: ef.fileName, data: parsed.data });
    }
  }

  // 4. 再帰走査した Markdown の項目判定・継承マージ・Zod スキーマ検証
  const validEntries: ValidatedEntryRecord[] = [];
  const skippedFiles: string[] = [];

  for (const entry of input.entries) {
    const relPath = normalizeRelativePath(entry.relativePath ?? entry.fileName);

    // YAML 構文エラーがある場合は明確にエラー（frontmatter 自体が無い README.md 等はスキップ）
    if (entry.parseError) {
      if (entry.frontmatter === null && entry.parseError.includes('見つかりません')) {
        skippedFiles.push(relPath);
        continue;
      }
      errors.push({
        severity: 'error',
        code: 'ENTRY_FRONTMATTER_PARSE',
        file: relPath,
        message: entry.parseError,
      });
      continue;
    }

    const inherited = resolveInheritedFolderDefaults(relPath, folderConfigs);
    const hasInheritedRole = Boolean(inherited.category || inherited.tagGroups.length > 0);
    if (!isEntryFrontmatterCandidate(entry.frontmatter, hasInheritedRole)) {
      skippedFiles.push(relPath);
      continue;
    }

    const rawCategory =
      typeof entry.frontmatter.category === 'string' ? entry.frontmatter.category : undefined;
    const normalizedObj = applyFolderDefaultsAndNormalize(
      entry.frontmatter,
      entry.fileName,
      inherited,
    );

    const parsed = entryFrontmatterSchema.safeParse(normalizedObj);
    if (!parsed.success) {
      for (const msg of formatZodIssues(parsed.error.issues)) {
        errors.push({
          severity: 'error',
          code: 'ENTRY_SCHEMA',
          file: relPath,
          message: msg,
        });
      }
    } else {
      validEntries.push({
        fileName: entry.fileName,
        relativePath: relPath,
        frontmatter: parsed.data,
        body: entry.body,
        inheritedFromDir: inherited.inheritedFromDir,
      });

      // ルビ記法の親文字一致検証（Issue #2 / ShinLapedia#419 準拠）
      for (const msg of validateRubyNotationBaseTexts(parsed.data, entry.body)) {
        errors.push({
          severity: 'error',
          code: 'RUBY_BASE_MISMATCH',
          file: relPath,
          entryId: parsed.data.id,
          message: msg,
        });
      }

      // 移動時のカテゴリ不一致通知（項目明示カテゴリは自動改変せず info 通知）
      if (
        rawCategory &&
        inherited.nearestFolderCategory &&
        rawCategory !== inherited.nearestFolderCategory
      ) {
        infos.push({
          severity: 'info',
          code: 'CATEGORY_FOLDER_MISMATCH',
          file: relPath,
          entryId: parsed.data.id,
          message: `項目のカテゴリ「${rawCategory}」が配置先フォルダーの既定カテゴリ「${inherited.nearestFolderCategory}」と異なります`,
        });
      }
    }
  }

  // 5. ID 一致・重複・NFC・個別整合チェック
  const idToPath = new Map<string, string>();
  const lemmaToPath = new Map<string, string>();
  const entryById = new Map<string, EntryFrontmatter>();

  for (const entry of validEntries) {
    const fm = entry.frontmatter;
    const relPath = entry.relativePath;
    const normalizedFileName = entry.fileName.normalize('NFC');
    const expectedFileName = `${fm.id}.md`;

    if (entry.fileName !== normalizedFileName) {
      errors.push({
        severity: 'error',
        code: 'FILENAME_NOT_NFC',
        file: relPath,
        entryId: fm.id,
        message: 'ファイル名が Unicode NFC 形式ではありません',
      });
    }

    if (normalizedFileName !== expectedFileName) {
      warnings.push({
        severity: 'warning',
        code: 'FILENAME_ID_MISMATCH',
        file: relPath,
        entryId: fm.id,
        message: `frontmatter.id ("${fm.id}") とファイル名 ("${entry.fileName}") が異なります`,
      });
    }

    if (idToPath.has(fm.id)) {
      errors.push({
        severity: 'error',
        code: 'DUPLICATE_ID',
        file: relPath,
        entryId: fm.id,
        message: `id "${fm.id}" が ${idToPath.get(fm.id)} と重複しています`,
      });
    } else {
      idToPath.set(fm.id, relPath);
      entryById.set(fm.id, fm);
    }

    const normLemma = normalizeEntryId(fm.lemma);
    if (lemmaToPath.has(normLemma)) {
      errors.push({
        severity: 'error',
        code: 'DUPLICATE_LEMMA',
        file: relPath,
        entryId: fm.id,
        message: `lemma "${fm.lemma}" が ${lemmaToPath.get(normLemma)} と重複しています`,
      });
    } else {
      lemmaToPath.set(normLemma, relPath);
    }

    if (!fm.reading) {
      warnings.push({
        severity: 'warning',
        code: 'MISSING_READING',
        file: relPath,
        entryId: fm.id,
        message: 'reading（読み）が未設定です',
      });
    }

    if (!fm.generated?.at && !fm.updated_at) {
      warnings.push({
        severity: 'warning',
        code: 'MISSING_UPDATED_AT',
        file: relPath,
        entryId: fm.id,
        message: 'generated.at または updated_at が未設定です',
      });
    }

    for (const tag of fm.tags) {
      const canonical = ENTRY_TAG_ALIASES[tag];
      if (canonical) {
        warnings.push({
          severity: 'warning',
          code: 'TAG_ALIAS',
          file: relPath,
          entryId: fm.id,
          message: `タグ「${tag}」は表記ゆれの可能性があります。「${canonical}」への置き換えを検討してください`,
        });
      }
    }

    if (worldConfig) {
      const worlds = normalizeEntryWorlds(fm.world);
      for (const wId of worlds) {
        if (!definedWorldIds.has(wId)) {
          warnings.push({
            severity: 'warning',
            code: 'UNKNOWN_WORLD',
            file: relPath,
            entryId: fm.id,
            message: `world "${wId}" は ${SHINLAPEDIA_CONFIG_FILE} に定義されていません`,
          });
        }
      }
    }

    if (fm.relations) {
      const seenTargets = new Set<string>();
      for (const rel of fm.relations) {
        const targetId = normalizeEntryId(rel.target);
        if (targetId === fm.id) {
          errors.push({
            severity: 'error',
            code: 'SELF_RELATION',
            file: relPath,
            entryId: fm.id,
            message: `relations[].target に自分自身（${rel.target}）は指定できません`,
          });
        }
        if (!rel.valid) {
          if (seenTargets.has(targetId)) {
            warnings.push({
              severity: 'warning',
              code: 'DUPLICATE_RELATION_TARGET',
              file: relPath,
              entryId: fm.id,
              message: `relations[].target "${rel.target}" が有効期間なしで重複しています`,
            });
          }
          seenTargets.add(targetId);
        }
      }
    }

    if (fm.time) {
      const defaultCal = worldConfig?.worlds.find(
        (w) => w.id === (normalizeEntryWorlds(fm.world, worldConfig.default_world)[0] ?? ''),
      )?.default_calendar;

      const fromPoints = normalizeTimePoints(fm.time.from);
      const toPoints = normalizeTimePoints(fm.time.to);

      for (const pt of [...fromPoints, ...toPoints]) {
        if (pt.calendar && calendarsById.size > 0 && !calendarsById.has(pt.calendar)) {
          warnings.push({
            severity: 'warning',
            code: 'UNKNOWN_CALENDAR',
            file: relPath,
            entryId: fm.id,
            message: `time の暦 "${pt.calendar}" は ${SHINLAPEDIA_CONFIG_FILE} に定義されていません`,
          });
        }
      }

      if (fromPoints.length > 0 && toPoints.length > 0) {
        const fromPt = fromPoints[0];
        const toPt = toPoints[0];
        const absFrom = toAbsoluteYear(fromPt, calendarsById, defaultCal);
        const absTo = toAbsoluteYear(toPt, calendarsById, defaultCal);
        const comparable =
          absFrom !== null && absTo !== null
            ? { a: absFrom, b: absTo }
            : (fromPt.calendar ?? defaultCal) === (toPt.calendar ?? defaultCal)
              ? { a: fromPt.year, b: toPt.year }
              : null;

        if (comparable && comparable.a > comparable.b) {
          warnings.push({
            severity: 'warning',
            code: 'TIME_RANGE_INVERTED',
            file: relPath,
            entryId: fm.id,
            message: `time.from (${fromPt.year}) が time.to (${toPt.year}) より後の年になっています`,
          });
        }
      }
    }
  }

  // 6. 項目間グラフ検証
  const missingLinkSet = new Set<string>();
  let totalLinks = 0;

  for (const entry of validEntries) {
    const fm = entry.frontmatter;
    const relPath = entry.relativePath;

    if (fm.place?.within) {
      const withinId = normalizeEntryId(fm.place.within);
      if (!entryById.has(withinId)) {
        warnings.push({
          severity: 'warning',
          code: 'MISSING_PLACE_WITHIN',
          file: relPath,
          entryId: fm.id,
          message: `place.within "${fm.place.within}" の項目が見つかりません`,
        });
      } else {
        const visited = new Set<string>([fm.id]);
        let curr: string | undefined = withinId;
        while (curr) {
          if (visited.has(curr)) {
            errors.push({
              severity: 'error',
              code: 'CIRCULAR_PLACE_WITHIN',
              file: relPath,
              entryId: fm.id,
              message: `place.within に循環参照が検出されました（${fm.id} → ... → ${curr}）`,
            });
            break;
          }
          visited.add(curr);
          const parent = entryById.get(curr);
          curr = parent?.place?.within ? normalizeEntryId(parent.place.within) : undefined;
        }
      }
    }

    for (const rel of fm.place?.relative ?? []) {
      if (!isKnownPlaceRelation(rel.relation)) {
        warnings.push({
          severity: 'warning',
          code: 'UNKNOWN_PLACE_RELATION',
          file: relPath,
          entryId: fm.id,
          message: `place.relative[].relation "${rel.relation}" は推奨語彙外です`,
        });
      }
      const targetId = normalizeEntryId(rel.target);
      if (targetId === fm.id) {
        errors.push({
          severity: 'error',
          code: 'SELF_PLACE_RELATIVE',
          file: relPath,
          entryId: fm.id,
          message: `place.relative[].target に自分自身（${rel.target}）は指定できません`,
        });
      } else if (!entryById.has(targetId)) {
        warnings.push({
          severity: 'warning',
          code: 'MISSING_PLACE_TARGET',
          file: relPath,
          entryId: fm.id,
          message: `place.relative[].target "${rel.target}" の項目が見つかりません`,
        });
      }
    }

    const refs = extractReferences(entry.body);
    const linkTargets = [
      ...refs.links.map((l) => l.target),
      ...fm.synonyms.map((s) => normalizeEntryId(s)),
      ...fm.antonyms.map((a) => normalizeEntryId(a)),
      ...(fm.relations ?? []).map((r) => normalizeEntryId(r.target)),
    ];
    for (const target of linkTargets) {
      totalLinks++;
      if (!idToPath.has(target) && !lemmaToPath.has(target)) {
        missingLinkSet.add(target);
      }
    }

    if (rulesets.length > 0) {
      const resolvedFields = resolveEntryFields(fm.id, entryById);
      const fieldRankMap = new Map(
        resolvedFields.map((f) => [f.key, fieldLevelToRank(f.value.level)]),
      );

      for (const rs of rulesets) {
        for (const constraint of rs.data.constraints) {
          if (constraint.categories && !constraint.categories.includes(fm.category)) {
            continue;
          }
          if (
            constraint.required_tags.length > 0 &&
            !constraint.required_tags.every((t) => fm.tags.includes(t))
          ) {
            continue;
          }

          const currentRank = fieldRankMap.get(constraint.field);
          let violated = false;
          if (constraint.min_level !== undefined) {
            const requiredRank = FIELD_LEVEL_RANK[constraint.min_level];
            if (currentRank === undefined || currentRank < requiredRank) {
              violated = true;
            }
          }
          if (constraint.max_level !== undefined) {
            const allowedRank = FIELD_LEVEL_RANK[constraint.max_level];
            if (currentRank !== undefined && currentRank > allowedRank) {
              violated = true;
            }
          }

          if (violated) {
            const baseMsg =
              constraint.message ??
              `ルール "${constraint.id}"（${constraint.description}）の場条件（${constraint.field}）を満たしていません`;
            if (fm.canon?.status === 'mystery') {
              infos.push({
                severity: 'info',
                code: 'FIELD_CONSTRAINT_MYSTERY',
                file: relPath,
                entryId: fm.id,
                message: `例外・謎 (mystery) として記録済み: ${baseMsg}`,
              });
            } else {
              warnings.push({
                severity: 'warning',
                code: 'FIELD_CONSTRAINT_VIOLATION',
                file: relPath,
                entryId: fm.id,
                message: baseMsg,
              });
            }
          }
        }
      }
    }
  }

  const missingLinks = Array.from(missingLinkSet).sort((a, b) => a.localeCompare(b, 'ja'));

  return {
    worldConfig,
    folderConfigs,
    validEntries,
    skippedFiles,
    eventFiles,
    rulesets,
    errors,
    warnings,
    infos,
    missingLinks,
    stats: {
      entryCount: validEntries.length,
      skippedCount: skippedFiles.length,
      folderConfigCount: folderConfigs.size,
      eventCount,
      rulesetCount: rulesets.length,
      totalLinks,
      missingLinkCount: missingLinks.length,
    },
  };
}
