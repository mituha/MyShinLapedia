import {
  applyFolderDefaultsAndNormalize,
  entryFrontmatterSchema,
  normalizeEntryId,
  normalizeRelativePath,
  resolveInheritedFolderDefaults,
  validateRubyNotationBaseTexts,
  type EntryRelation,
  type PlaceGeo,
} from '@schema';
import { createNewEntryTemplate } from './entry-service';
import {
  checkPinnedProtection,
  diffBodyLines,
  diffMetadata,
  mergeMetadataPatch,
  parseMarkdownDocument,
  serializeMarkdownDocument,
  type BodyDiffHunk,
  type MergeMetadataOptions,
  type MetadataDiffItem,
  type MetadataPatch,
  type PinnedCheckOptions,
} from './frontmatter';
import type {
  EntryDocumentPayload,
  LoadedEntry,
  LoadedProject,
  ProjectStorage,
} from './types';

export type EntryToolOperation =
  | 'create_entry'
  | 'update_metadata'
  | 'replace_frontmatter'
  | 'update_body'
  | 'upsert_relation'
  | 'remove_relation'
  | 'update_place_geo';

export interface EntryChangeProposal {
  id: string;
  entryId: string;
  relativePath: string;
  targetRelativePath: string;
  operation: EntryToolOperation;
  summary: string;
  actor: string;
  metadataDiffs: MetadataDiffItem[];
  bodyDiffs: BodyDiffHunk[];
  validationErrors: string[];
  validationWarnings: string[];
  blockedByPin: boolean;
  pinReasons: string[];
  nextPayload: EntryDocumentPayload;
}

export interface EntryToolOptions extends MergeMetadataOptions, PinnedCheckOptions {
  summary?: string;
}

function createProposalId(operation: EntryToolOperation, entryId: string): string {
  return `${operation}:${entryId}:${Date.now()}`;
}

function findEntryOrThrow(project: LoadedProject, entryId: string): LoadedEntry {
  const normId = normalizeEntryId(entryId);
  const found = project.entries.find((e) => normalizeEntryId(e.id) === normId);
  if (!found) {
    throw new Error(`項目「${entryId}」が見つかりません`);
  }
  return found;
}

function validatePayloadForProject(
  project: LoadedProject,
  relativePath: string,
  payload: EntryDocumentPayload,
  excludeEntryId?: string,
): { errors: string[]; warnings: string[]; targetRelativePath: string; resolvedId: string } {
  const fileName = relativePath.split('/').pop() ?? relativePath;
  const inherited = resolveInheritedFolderDefaults(relativePath, project.folderConfigs);
  const normalizedObj = applyFolderDefaultsAndNormalize(payload.metadata, fileName, inherited);
  const res = entryFrontmatterSchema.safeParse(normalizedObj);

  const errors: string[] = [];
  const warnings: string[] = [];
  let resolvedId =
    typeof normalizedObj.id === 'string' && normalizedObj.id.trim()
      ? normalizeEntryId(normalizedObj.id)
      : normalizeEntryId(fileName.replace(/\.md$/i, ''));

  if (!res.success) {
    for (const issue of res.error.issues) {
      errors.push(`${issue.path.length > 0 ? `${issue.path.join('.')}: ` : ''}${issue.message}`);
    }
  } else {
    resolvedId = res.data.id;
    for (const msg of validateRubyNotationBaseTexts(res.data, payload.body)) {
      errors.push(msg);
    }
  }

  // 重複 ID チェック
  const normExclude = excludeEntryId ? normalizeEntryId(excludeEntryId) : null;
  const duplicate = project.entries.find(
    (e) => normalizeEntryId(e.id) === resolvedId && normalizeEntryId(e.id) !== normExclude,
  );
  if (duplicate) {
    errors.push(`ID「${resolvedId}」は既に ${duplicate.relativePath} で使用されています`);
  }

  // ID に応じた targetRelativePath を算出（同じフォルダー配下）
  const folder = relativePath.includes('/')
    ? relativePath.slice(0, relativePath.lastIndexOf('/'))
    : '';
  const targetRelativePath = normalizeRelativePath(
    folder ? `${folder}/${resolvedId}.md` : `${resolvedId}.md`,
  );

  return { errors, warnings, targetRelativePath, resolvedId };
}

/**
 * 新規項目作成の変更提案を生成する
 */
export function proposeCreateEntry(
  project: LoadedProject,
  input: Parameters<typeof createNewEntryTemplate>[0],
): EntryChangeProposal {
  const created = createNewEntryTemplate(input);
  const parsed = parseMarkdownDocument(created.content);
  const metadata = parsed.frontmatter ?? {};
  const payload: EntryDocumentPayload = { metadata, body: parsed.body };
  const validation = validatePayloadForProject(project, created.relativePath, payload);

  return {
    id: createProposalId('create_entry', created.id),
    entryId: created.id,
    relativePath: created.relativePath,
    targetRelativePath: validation.targetRelativePath,
    operation: 'create_entry',
    summary: `新規項目「${created.id}」を ${created.relativePath} に作成`,
    actor: input.author?.trim() || 'author',
    metadataDiffs: diffMetadata({}, metadata),
    bodyDiffs: diffBodyLines('', parsed.body),
    validationErrors: validation.errors,
    validationWarnings: validation.warnings,
    blockedByPin: false,
    pinReasons: [],
    nextPayload: payload,
  };
}

/**
 * メタデータ（frontmatter）のみを部分パッチ更新する変更提案を生成する（本文は一切変更しない）
 */
export function proposeUpdateMetadata(
  project: LoadedProject,
  entryId: string,
  patch: MetadataPatch,
  options: EntryToolOptions = {},
): EntryChangeProposal {
  const entry = findEntryOrThrow(project, entryId);
  const baseMetadata = entry.rawFrontmatter ?? {};
  const pinCheck = checkPinnedProtection(baseMetadata, patch, options);
  const nextMetadata = mergeMetadataPatch(baseMetadata, patch, options);
  const nextPayload: EntryDocumentPayload = {
    metadata: nextMetadata,
    body: entry.body,
  };

  const validation = validatePayloadForProject(
    project,
    entry.relativePath,
    nextPayload,
    entry.id,
  );

  return {
    id: createProposalId('update_metadata', entry.id),
    entryId: entry.id,
    relativePath: entry.relativePath,
    targetRelativePath: validation.targetRelativePath,
    operation: 'update_metadata',
    summary: options.summary ?? `「${entry.lemma}」のメタデータを更新`,
    actor: options.actor ?? 'author',
    metadataDiffs: diffMetadata(baseMetadata, nextMetadata),
    bodyDiffs: [],
    validationErrors: validation.errors,
    validationWarnings: validation.warnings,
    blockedByPin: pinCheck.blocked,
    pinReasons: pinCheck.reasons,
    nextPayload,
  };
}

/**
 * プレーン YAML 編集などから frontmatter オブジェクト全体を差し替える変更提案を生成する（本文は変更しない）
 */
export function proposeReplaceFrontmatter(
  project: LoadedProject,
  entryId: string,
  nextMetadata: Record<string, unknown>,
  options: EntryToolOptions = {},
): EntryChangeProposal {
  const entry = findEntryOrThrow(project, entryId);
  const baseMetadata = entry.rawFrontmatter ?? {};
  const diffs = diffMetadata(baseMetadata, nextMetadata);

  // 差分があるトップレベルキーで pinned 保護を判定
  const changedPatch: MetadataPatch = {};
  for (const d of diffs) {
    const topKey = d.path.split('.')[0];
    if (topKey) {
      changedPatch[topKey] = nextMetadata[topKey] ?? null;
    }
  }
  const pinCheck = checkPinnedProtection(baseMetadata, changedPatch, options);

  const nextPayload: EntryDocumentPayload = {
    metadata: nextMetadata,
    body: entry.body,
  };
  const validation = validatePayloadForProject(
    project,
    entry.relativePath,
    nextPayload,
    entry.id,
  );

  return {
    id: createProposalId('replace_frontmatter', entry.id),
    entryId: entry.id,
    relativePath: entry.relativePath,
    targetRelativePath: validation.targetRelativePath,
    operation: 'replace_frontmatter',
    summary: options.summary ?? `「${entry.lemma}」の frontmatter YAML を更新`,
    actor: options.actor ?? 'author',
    metadataDiffs: diffs,
    bodyDiffs: [],
    validationErrors: validation.errors,
    validationWarnings: validation.warnings,
    blockedByPin: pinCheck.blocked,
    pinReasons: pinCheck.reasons,
    nextPayload,
  };
}

/**
 * 本文（body）のみを更新する変更提案を生成する（frontmatter メタデータは一切変更しない）
 */
export function proposeUpdateBody(
  project: LoadedProject,
  entryId: string,
  nextBody: string,
  options: EntryToolOptions = {},
): EntryChangeProposal {
  const entry = findEntryOrThrow(project, entryId);
  const baseMetadata = entry.rawFrontmatter ?? {};
  const nextPayload: EntryDocumentPayload = {
    metadata: baseMetadata,
    body: nextBody,
  };

  const validation = validatePayloadForProject(
    project,
    entry.relativePath,
    nextPayload,
    entry.id,
  );

  return {
    id: createProposalId('update_body', entry.id),
    entryId: entry.id,
    relativePath: entry.relativePath,
    targetRelativePath: entry.relativePath,
    operation: 'update_body',
    summary: options.summary ?? `「${entry.lemma}」の本文を更新`,
    actor: options.actor ?? 'author',
    metadataDiffs: [],
    bodyDiffs: diffBodyLines(entry.body, nextBody),
    validationErrors: validation.errors,
    validationWarnings: validation.warnings,
    blockedByPin: false,
    pinReasons: [],
    nextPayload,
  };
}

/**
 * relations 配列へ関係を追加または更新（target 一致時）する変更提案を生成する
 */
export function proposeUpsertRelation(
  project: LoadedProject,
  entryId: string,
  relation: EntryRelation,
  options: EntryToolOptions = {},
): EntryChangeProposal {
  const entry = findEntryOrThrow(project, entryId);
  const currentRelations = Array.isArray(entry.rawFrontmatter?.relations)
    ? [...(entry.rawFrontmatter.relations as EntryRelation[])]
    : [];
  const normTarget = normalizeEntryId(relation.target);
  const existingIdx = currentRelations.findIndex(
    (r) => typeof r?.target === 'string' && normalizeEntryId(r.target) === normTarget,
  );
  if (existingIdx >= 0) {
    currentRelations[existingIdx] = relation;
  } else {
    currentRelations.push(relation);
  }

  const proposal = proposeUpdateMetadata(
    project,
    entryId,
    { relations: currentRelations },
    {
      ...options,
      summary: options.summary ?? `「${entry.lemma}」と「${relation.target}」の関係を更新`,
    },
  );
  return { ...proposal, operation: 'upsert_relation' };
}

/**
 * relations 配列から指定 target の関係を削除する変更提案を生成する
 */
export function proposeRemoveRelation(
  project: LoadedProject,
  entryId: string,
  targetId: string,
  options: EntryToolOptions = {},
): EntryChangeProposal {
  const entry = findEntryOrThrow(project, entryId);
  const currentRelations = Array.isArray(entry.rawFrontmatter?.relations)
    ? (entry.rawFrontmatter.relations as EntryRelation[])
    : [];
  const normTarget = normalizeEntryId(targetId);
  const nextRelations = currentRelations.filter(
    (r) => !(typeof r?.target === 'string' && normalizeEntryId(r.target) === normTarget),
  );

  const proposal = proposeUpdateMetadata(
    project,
    entryId,
    { relations: nextRelations.length > 0 ? nextRelations : null },
    {
      ...options,
      summary: options.summary ?? `「${entry.lemma}」から「${targetId}」の関係を削除`,
    },
  );
  return { ...proposal, operation: 'remove_relation' };
}

/**
 * 地図座標（place.geo）を更新する変更提案を生成する（地図ビューのピン移動・固定向け）
 */
export function proposeUpdatePlaceGeo(
  project: LoadedProject,
  entryId: string,
  geo: PlaceGeo | null,
  options: EntryToolOptions = {},
): EntryChangeProposal {
  const entry = findEntryOrThrow(project, entryId);
  const proposal = proposeUpdateMetadata(
    project,
    entryId,
    { place: { geo } },
    {
      ...options,
      summary:
        options.summary ??
        (geo
          ? `「${entry.lemma}」の地図座標を (${geo.lat}, ${geo.lng}) へ更新`
          : `「${entry.lemma}」の地図座標を削除`),
    },
  );
  return { ...proposal, operation: 'update_place_geo' };
}

/**
 * 承認済みの EntryChangeProposal を ProjectStorage 経由で永続化する
 */
export async function applyEntryProposal(
  storage: ProjectStorage,
  project: LoadedProject,
  proposal: EntryChangeProposal,
): Promise<{ writtenRelativePath: string; deletedRelativePath?: string }> {
  if (proposal.blockedByPin) {
    throw new Error(
      `保護ガードにより適用できません: ${proposal.pinReasons.join(' / ')}`,
    );
  }
  if (proposal.validationErrors.length > 0) {
    throw new Error(
      `スキーマ検証エラーのため適用できません: ${proposal.validationErrors.join(' / ')}`,
    );
  }

  const targetRel = normalizeRelativePath(proposal.targetRelativePath);
  if (storage.writeEntryDocument) {
    await storage.writeEntryDocument(project.settingsRoot, targetRel, proposal.nextPayload);
  } else {
    const content = serializeMarkdownDocument(
      proposal.nextPayload.metadata,
      proposal.nextPayload.body,
    );
    await storage.writeEntry(project.settingsRoot, targetRel, content);
  }

  let deletedRelativePath: string | undefined;
  if (
    proposal.operation !== 'create_entry' &&
    normalizeRelativePath(proposal.relativePath) !== targetRel
  ) {
    await storage.deleteEntry(project.settingsRoot, proposal.relativePath);
    deletedRelativePath = proposal.relativePath;
  }

  return { writtenRelativePath: targetRel, deletedRelativePath };
}
