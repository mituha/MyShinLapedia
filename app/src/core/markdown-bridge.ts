import { normalizeEntryId } from '@schema';
import { buildRelationDsl } from './frontmatter';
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

  return buildRelationDsl(
    {
      id: fm.id,
      label: fm.lemma,
      role: fm.profile?.role,
      relations: fm.relations,
    },
    {
      resolveTarget: (targetKey) => {
        const targetEntry = entryById.get(targetKey);
        if (!targetEntry) return undefined;
        return {
          id: targetEntry.id,
          label: targetEntry.lemma,
          role: targetEntry.frontmatter?.profile?.role,
          relations: targetEntry.frontmatter?.relations,
        };
      },
    },
  );
}
