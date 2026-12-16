import { normalizeEntryId, RELATION_TYPE_LABELS } from '@schema';
import type { LoadedEntry } from './types';

export const ENTRY_LINK_PREFIX = 'shinlapedia-entry:';
export const MISSING_ENTRY_LINK_PREFIX = 'shinlapedia-missing:';

function safeDecodeURIComponent(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * テキスト内のフェンスドコードブロックとインラインコードを保護しながら変換関数を適用する
 */
function transformOutsideCode(markdown: string, transform: (segment: string) => string): string {
  // フェンスドコードブロックを先に分割
  const fenceRegex = /(^|\r?\n)((?:```|~~~)[^\r\n]*\r?\n[\s\S]*?\r?\n(?:```|~~~)(?=\r?\n|$))/g;
  let result = '';
  let lastIndex = 0;

  const transformInlineSafe = (chunk: string): string => {
    const inlineRegex = /(`[^`\r\n]+`)/g;
    let out = '';
    let idx = 0;
    for (const m of chunk.matchAll(inlineRegex)) {
      const pos = m.index ?? 0;
      if (pos > idx) {
        out += transform(chunk.slice(idx, pos));
      }
      out += m[0];
      idx = pos + m[0].length;
    }
    if (idx < chunk.length) {
      out += transform(chunk.slice(idx));
    }
    return out;
  };

  for (const match of markdown.matchAll(fenceRegex)) {
    const pos = match.index ?? 0;
    const prefix = match[1] ?? '';
    const block = match[2] ?? '';
    if (pos > lastIndex) {
      result += transformInlineSafe(markdown.slice(lastIndex, pos));
    }
    result += prefix + block;
    lastIndex = pos + match[0].length;
  }

  if (lastIndex < markdown.length) {
    result += transformInlineSafe(markdown.slice(lastIndex));
  }

  return result;
}

/**
 * 本文中の [[見出し語]] / [[見出し語|表示名]] / [表示名](記事名.md) を
 * NovelaidMarkdown の onLinkClick でハンドリングできる内部リンクへ前処理変換する
 */
export function preprocessWikiLinks(
  markdown: string,
  existingIds: ReadonlySet<string>,
): string {
  return transformOutsideCode(markdown, (segment) => {
    // 1. WikiLink: [[見出し語]] / [[見出し語|表示名]] / [[見出し語#節]]
    let out = segment.replace(
      /(?<!!)\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/g,
      (_full, rawTarget: string, rawLabel?: string) => {
        const targetId = normalizeEntryId(rawTarget);
        const label = (rawLabel ?? rawTarget).trim();
        const exists = existingIds.has(targetId);
        const scheme = exists ? ENTRY_LINK_PREFIX : MISSING_ENTRY_LINK_PREFIX;
        const encoded = encodeURIComponent(targetId);
        return `[${label}](${scheme}${encoded})`;
      },
    );

    // 2. 相対 Markdown リンク: [表示名](記事名.md)
    out = out.replace(
      /(?<!!)\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g,
      (full, label: string, href: string) => {
        if (
          /^(https?:\/\/|mailto:|#|shinlapedia-entry:|shinlapedia-missing:)/i.test(href)
        ) {
          return full;
        }
        const withoutHash = href.split('#')[0];
        if (!withoutHash.toLowerCase().endsWith('.md')) {
          return full;
        }
        const decoded = safeDecodeURIComponent(withoutHash)
          .replace(/^\.\//, '')
          .replace(/\.md$/i, '');
        const baseName = decoded.split('/').pop() ?? decoded;
        const targetId = normalizeEntryId(baseName);
        if (!targetId) return full;

        const exists = existingIds.has(targetId);
        const scheme = exists ? ENTRY_LINK_PREFIX : MISSING_ENTRY_LINK_PREFIX;
        return `[${label}](${scheme}${encodeURIComponent(targetId)})`;
      },
    );

    return out;
  });
}

/**
 * onLinkClick で受け取った URL が内部項目リンクかどうかを解析する
 */
export function parseInternalLinkUrl(
  url: string,
): { kind: 'entry'; targetId: string } | { kind: 'missing'; targetId: string } | null {
  if (url.startsWith(ENTRY_LINK_PREFIX)) {
    return {
      kind: 'entry',
      targetId: safeDecodeURIComponent(url.slice(ENTRY_LINK_PREFIX.length)),
    };
  }
  if (url.startsWith(MISSING_ENTRY_LINK_PREFIX)) {
    return {
      kind: 'missing',
      targetId: safeDecodeURIComponent(url.slice(MISSING_ENTRY_LINK_PREFIX.length)),
    };
  }
  return null;
}

function escapeDslString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ').trim();
}

/**
 * frontmatter.relations から novelaidraw relation DSL を自動生成する（ShinLapedia 継承）
 */
export function buildEntryRelationDsl(
  entry: LoadedEntry,
  entryById: ReadonlyMap<string, LoadedEntry>,
): string | null {
  const fm = entry.frontmatter;
  if (!fm || !fm.relations || fm.relations.length === 0) {
    return null;
  }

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
    if (isCenter) attrs.push('color: "#38bdf8"');
    const attrStr = attrs.length > 0 ? ` [${attrs.join(', ')}]` : '';
    nodeLines.push(`${nodeId} "${escapeDslString(displayLabel)}"${attrStr}`);
    return nodeId;
  };

  const centerNodeId = registerNode(fm.id, fm.lemma, fm.profile?.role, true);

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

  const targetEntryIds: string[] = [];
  for (const rel of fm.relations) {
    const targetKey = normalizeEntryId(rel.target);
    const targetEntry = entryById.get(targetKey);
    const targetNodeId = registerNode(
      targetKey,
      targetEntry?.lemma ?? rel.target,
      targetEntry?.frontmatter?.profile?.role,
      false,
    );
    targetEntryIds.push(targetKey);

    const edgeLabel = rel.label ?? (rel.type ? RELATION_TYPE_LABELS[rel.type] : undefined);
    addEdge(centerNodeId, targetNodeId, edgeLabel, rel.type);
  }

  for (const tId of targetEntryIds) {
    const targetEntry = entryById.get(tId);
    if (!targetEntry?.frontmatter?.relations) continue;
    const fromNodeId = nodeIdByEntryId.get(tId);
    if (!fromNodeId) continue;

    for (const subRel of targetEntry.frontmatter.relations) {
      const subTargetKey = normalizeEntryId(subRel.target);
      const toNodeId = nodeIdByEntryId.get(subTargetKey);
      if (!toNodeId) continue;
      const edgeLabel = subRel.label ?? (subRel.type ? RELATION_TYPE_LABELS[subRel.type] : undefined);
      addEdge(fromNodeId, toNodeId, edgeLabel, subRel.type);
    }
  }

  if (edgeLines.length === 0) return null;

  return [
    '---',
    `title: ${escapeDslString(fm.lemma)} 関係図`,
    '---',
    'relation',
    '',
    ...nodeLines,
    '',
    ...edgeLines,
  ].join('\n');
}
