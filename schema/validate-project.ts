import {
  ENTRY_TAG_ALIASES,
  entryFrontmatterSchema,
  normalizeEntryId,
  type EntryFrontmatter,
} from './entry.js';
import { eventFileSchema, type EventFile } from './event.js';
import {
  FIELD_LEVEL_RANK,
  fieldLevelToRank,
  resolveEntryFields,
} from './fields.js';
import { extractReferences } from './links.js';
import { isKnownPlaceRelation } from './place.js';
import { rulesetSchema, type Ruleset } from './ruleset.js';
import { normalizeTimePoints, toAbsoluteYear } from './time.js';
import {
  normalizeEntryWorlds,
  worldConfigSchema,
  type CalendarDef,
  type WorldConfig,
} from './world.js';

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
  frontmatter: unknown;
  body: string;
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
  entries: ProjectEntryInput[];
  eventFiles?: ProjectYamlFileInput[];
  rulesetFiles?: ProjectYamlFileInput[];
}

export interface ProjectValidationResult {
  worldConfig: WorldConfig | null;
  validEntries: Array<{ fileName: string; frontmatter: EntryFrontmatter; body: string }>;
  eventFiles: Array<{ fileName: string; data: EventFile }>;
  rulesets: Array<{ fileName: string; data: Ruleset }>;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  infos: ValidationIssue[];
  missingLinks: string[];
  stats: {
    entryCount: number;
    eventCount: number;
    rulesetCount: number;
    totalLinks: number;
    missingLinkCount: number;
  };
}

function formatZodIssues(issues: ReadonlyArray<{ path: (string | number)[]; message: string }>): string[] {
  return issues.map((i) => {
    const p = i.path.length > 0 ? `${i.path.join('.')}: ` : '';
    return `${p}${i.message}`;
  });
}

/**
 * プロジェクト全体データを Node 非依存で検証する（CLI とデスクトップアプリで共有）
 */
export function validateProjectData(input: ProjectValidationInput): ProjectValidationResult {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];
  const infos: ValidationIssue[] = [];

  // 1. world.yaml 検証
  let worldConfig: WorldConfig | null = null;
  if (input.worldConfigError) {
    errors.push({
      severity: 'error',
      code: 'WORLD_YAML_PARSE',
      file: 'world.yaml',
      message: input.worldConfigError,
    });
  } else {
    const parsed = worldConfigSchema.safeParse(input.worldConfigRaw);
    if (!parsed.success) {
      for (const msg of formatZodIssues(parsed.error.issues)) {
        errors.push({
          severity: 'error',
          code: 'WORLD_YAML_SCHEMA',
          file: 'world.yaml',
          message: msg,
        });
      }
    } else {
      worldConfig = parsed.data;
    }
  }

  const definedWorldIds = new Set((worldConfig?.worlds ?? []).map((w) => w.id));
  const calendarsById = new Map<string, CalendarDef>(
    (worldConfig?.calendars ?? []).map((c) => [c.id, c]),
  );

  // 世界の default_calendar が定義済みか確認
  if (worldConfig) {
    for (const w of worldConfig.worlds) {
      if (w.default_calendar && !calendarsById.has(w.default_calendar)) {
        warnings.push({
          severity: 'warning',
          code: 'UNKNOWN_DEFAULT_CALENDAR',
          file: 'world.yaml',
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

  // 4. entries/*.md の Zod スキーマ検証
  const validEntries: Array<{ fileName: string; frontmatter: EntryFrontmatter; body: string }> = [];
  for (const entry of input.entries) {
    if (entry.parseError) {
      errors.push({
        severity: 'error',
        code: 'ENTRY_FRONTMATTER_PARSE',
        file: `entries/${entry.fileName}`,
        message: entry.parseError,
      });
      continue;
    }
    const parsed = entryFrontmatterSchema.safeParse(entry.frontmatter);
    if (!parsed.success) {
      for (const msg of formatZodIssues(parsed.error.issues)) {
        errors.push({
          severity: 'error',
          code: 'ENTRY_SCHEMA',
          file: `entries/${entry.fileName}`,
          message: msg,
        });
      }
    } else {
      validEntries.push({
        fileName: entry.fileName,
        frontmatter: parsed.data,
        body: entry.body,
      });
    }
  }

  // 5. ID 一致・重複・NFC・個別整合チェック
  const idToFile = new Map<string, string>();
  const lemmaToFile = new Map<string, string>();
  const entryById = new Map<string, EntryFrontmatter>();

  for (const entry of validEntries) {
    const fm = entry.frontmatter;
    const relPath = `entries/${entry.fileName}`;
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
      errors.push({
        severity: 'error',
        code: 'FILENAME_ID_MISMATCH',
        file: relPath,
        entryId: fm.id,
        message: `frontmatter.id ("${fm.id}") とファイル名 ("${entry.fileName}") が一致しません`,
      });
    }

    if (idToFile.has(fm.id)) {
      errors.push({
        severity: 'error',
        code: 'DUPLICATE_ID',
        file: relPath,
        entryId: fm.id,
        message: `id "${fm.id}" が ${idToFile.get(fm.id)} と重複しています`,
      });
    } else {
      idToFile.set(fm.id, entry.fileName);
      entryById.set(fm.id, fm);
    }

    const normLemma = normalizeEntryId(fm.lemma);
    if (lemmaToFile.has(normLemma)) {
      errors.push({
        severity: 'error',
        code: 'DUPLICATE_LEMMA',
        file: relPath,
        entryId: fm.id,
        message: `lemma "${fm.lemma}" が ${lemmaToFile.get(normLemma)} と重複しています`,
      });
    } else {
      lemmaToFile.set(normLemma, entry.fileName);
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

    // タグ表記ゆれ警告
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

    // world 参照チェック
    if (worldConfig) {
      const worlds = normalizeEntryWorlds(fm.world);
      for (const wId of worlds) {
        if (!definedWorldIds.has(wId)) {
          warnings.push({
            severity: 'warning',
            code: 'UNKNOWN_WORLD',
            file: relPath,
            entryId: fm.id,
            message: `world "${wId}" は world.yaml に定義されていません`,
          });
        }
      }
    }

    // relations 自己参照・重複チェック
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
        // valid が異なる期間であれば同一ターゲットへの複数関係は許容するため、valid 無し重複のみ警告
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

    // time 暦参照・年代逆転チェック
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
            message: `time の暦 "${pt.calendar}" は world.yaml に定義されていません`,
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

  // 6. 項目間グラフ検証（place.within 循環・相対関係・リンク集計・ルールセット条件）
  const missingLinkSet = new Set<string>();
  let totalLinks = 0;

  for (const entry of validEntries) {
    const fm = entry.frontmatter;
    const relPath = `entries/${entry.fileName}`;

    // place.within 循環参照＆存在チェック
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

    // place.relative チェック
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

    // 内部リンク集計
    const refs = extractReferences(entry.body);
    const linkTargets = [
      ...refs.links.map((l) => l.target),
      ...fm.synonyms.map((s) => normalizeEntryId(s)),
      ...fm.antonyms.map((a) => normalizeEntryId(a)),
      ...(fm.relations ?? []).map((r) => normalizeEntryId(r.target)),
    ];
    for (const target of linkTargets) {
      totalLinks++;
      if (!idToFile.has(target) && !lemmaToFile.has(target)) {
        missingLinkSet.add(target);
      }
    }

    // ルールセットの場（fields）条件評価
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
    validEntries,
    eventFiles,
    rulesets,
    errors,
    warnings,
    infos,
    missingLinks,
    stats: {
      entryCount: validEntries.length,
      eventCount,
      rulesetCount: rulesets.length,
      totalLinks,
      missingLinkCount: missingLinks.length,
    },
  };
}
