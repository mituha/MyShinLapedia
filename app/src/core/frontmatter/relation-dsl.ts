import { normalizeEntryId, RELATION_TYPE_LABELS, type RelationType } from '@schema';

export interface RelationEdgeInput {
  target: string;
  type?: RelationType;
  label?: string;
}

export interface RelationTargetInfo {
  id: string;
  label?: string;
  role?: string;
  relations?: RelationEdgeInput[];
}

export interface BuildRelationDslOptions {
  /** 省略時は 1 ファイル単体で直接関係のみ描画。指定時は相手 role と 2 ホップ相互関係も描画 */
  resolveTarget?: (targetId: string) => RelationTargetInfo | undefined;
  centerColor?: string;
  title?: string;
}

function escapeDslString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ').trim();
}

/**
 * relations から novelaidraw の relation DSL 文字列を生成する（Pure TS / LoadedEntry 非依存）
 */
export function buildRelationDsl(
  current: {
    id: string;
    label: string;
    role?: string;
    relations: RelationEdgeInput[];
  },
  options: BuildRelationDslOptions = {},
): string | null {
  if (!current.relations || current.relations.length === 0) {
    return null;
  }

  const centerColor = options.centerColor ?? '#38bdf8';
  const nodeIdByEntryId = new Map<string, string>();
  const nodeLines: string[] = [];

  const registerNode = (
    rawId: string,
    displayLabel: string,
    role?: string,
    isCenter = false,
  ): string => {
    const key = normalizeEntryId(rawId);
    const existing = nodeIdByEntryId.get(key);
    if (existing) return existing;
    const nodeId = `p${nodeIdByEntryId.size}`;
    nodeIdByEntryId.set(key, nodeId);

    const attrs: string[] = [];
    if (role) attrs.push(`role: "${escapeDslString(role)}"`);
    if (isCenter) attrs.push(`color: "${escapeDslString(centerColor)}"`);
    const attrStr = attrs.length > 0 ? ` [${attrs.join(', ')}]` : '';
    nodeLines.push(`${nodeId} "${escapeDslString(displayLabel)}"${attrStr}`);
    return nodeId;
  };

  const centerNodeId = registerNode(current.id, current.label, current.role, true);

  const edgeLines: string[] = [];
  const seenEdges = new Set<string>();

  const addEdge = (fromNodeId: string, toNodeId: string, label?: string, type?: string): void => {
    if (fromNodeId === toNodeId) return;
    const edgeKey = `${fromNodeId}->${toNodeId}:${label ?? ''}:${type ?? ''}`;
    if (seenEdges.has(edgeKey)) return;
    seenEdges.add(edgeKey);

    const safeLabel = label ? escapeDslString(label) : '';
    const labelPart = safeLabel ? ` : "${safeLabel}"` : '';
    const typePart = type ? ` [type: ${type}]` : '';
    edgeLines.push(`${fromNodeId} --> ${toNodeId}${labelPart}${typePart}`);
  };

  const resolvedTargets: Array<{ key: string; info?: RelationTargetInfo }> = [];
  for (const rel of current.relations) {
    const targetKey = normalizeEntryId(rel.target);
    const targetInfo = options.resolveTarget?.(targetKey);
    const targetNodeId = registerNode(
      targetKey,
      targetInfo?.label ?? rel.target,
      targetInfo?.role,
      false,
    );
    resolvedTargets.push({ key: targetKey, info: targetInfo });

    const edgeLabel = rel.label ?? (rel.type ? RELATION_TYPE_LABELS[rel.type] : undefined);
    addEdge(centerNodeId, targetNodeId, edgeLabel, rel.type);
  }

  for (const { key: tId, info: targetInfo } of resolvedTargets) {
    if (!targetInfo?.relations) continue;
    const fromNodeId = nodeIdByEntryId.get(tId);
    if (!fromNodeId) continue;

    for (const subRel of targetInfo.relations) {
      const subTargetKey = normalizeEntryId(subRel.target);
      const toNodeId = nodeIdByEntryId.get(subTargetKey);
      if (!toNodeId) continue;
      const edgeLabel =
        subRel.label ?? (subRel.type ? RELATION_TYPE_LABELS[subRel.type] : undefined);
      addEdge(fromNodeId, toNodeId, edgeLabel, subRel.type);
    }
  }

  if (edgeLines.length === 0) return null;

  const title = options.title ?? `${current.label} 関係図`;
  return [
    '---',
    `title: ${escapeDslString(title)}`,
    '---',
    'relation',
    '',
    ...nodeLines,
    '',
    ...edgeLines,
  ].join('\n');
}
