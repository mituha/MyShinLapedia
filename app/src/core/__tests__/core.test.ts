import { describe, expect, it } from 'vitest';
import {
  buildLoadedProject,
  collectBacklinks,
  createNewEntryTemplate,
  filterEntries,
  validateSingleEntryMarkdown,
} from '../entry-service';
import { parseMarkdownDocument, serializeMarkdownDocument } from '../frontmatter';
import {
  ENTRY_LINK_PREFIX,
  MISSING_ENTRY_LINK_PREFIX,
  parseInternalLinkUrl,
  preprocessWikiLinks,
} from '../markdown-bridge';

describe('app/src/core', () => {
  it('frontmatter のシリアライズとパースが往復できる', () => {
    const md = serializeMarkdownDocument(
      {
        id: 'テスト都市',
        lemma: 'テスト都市',
        reading: 'てすととし',
        category: '地名',
        generated: { by: 'tester', at: '2026-12-16T12:00:00+09:00' },
      },
      '## 概要\n\n本文テキスト。',
    );
    const parsed = parseMarkdownDocument(md);
    expect(parsed.parseError).toBeUndefined();
    expect(parsed.frontmatter?.id).toBe('テスト都市');
    expect(parsed.body).toContain('本文テキスト。');
  });

  it('preprocessWikiLinks がコードブロックを保護しつつ既存・未作成リンクを変換する', () => {
    const existing = new Set(['首都', '王国']);
    const src = [
      '[[首都]]から北へ。[[魔導評議会|評議会]]と[王国](王国.md)。',
      'インライン `[[首都]]` は変換しない。',
      '```mermaid',
      'A["[[首都]]"] --> B',
      '```',
    ].join('\n');

    const converted = preprocessWikiLinks(src, existing);
    expect(converted).toContain(`[首都](${ENTRY_LINK_PREFIX}${encodeURIComponent('首都')})`);
    expect(converted).toContain(
      `[評議会](${MISSING_ENTRY_LINK_PREFIX}${encodeURIComponent('魔導評議会')})`,
    );
    expect(converted).toContain(`[王国](${ENTRY_LINK_PREFIX}${encodeURIComponent('王国')})`);
    expect(converted).toContain('インライン `[[首都]]` は変換しない。');
    expect(converted).toContain('A["[[首都]]"] --> B');

    const parsedUrl = parseInternalLinkUrl(`${ENTRY_LINK_PREFIX}${encodeURIComponent('首都')}`);
    expect(parsedUrl).toEqual({ kind: 'entry', targetId: '首都' });
  });

  it('createNewEntryTemplate と validateSingleEntryMarkdown が整合して動作する', () => {
    const created = createNewEntryTemplate({
      id: '魔導評議会',
      reading: 'まどうひょうぎかい',
      category: '組織',
      world: 'arcadia',
    });
    expect(created.fileName).toBe('魔導評議会.md');

    const validation = validateSingleEntryMarkdown(created.content);
    expect(validation.valid).toBe(true);
    expect(validation.targetId).toBe('魔導評議会');
    expect(validation.targetFileName).toBe('魔導評議会.md');
  });

  it('buildLoadedProject / filterEntries / collectBacklinks が連携して動作する', () => {
    const worldYaml = `
schema_version: "0.1"
title: テスト世界
default_world: w1
worlds:
  - id: w1
    name: 世界1
`;
    const kingdom = createNewEntryTemplate({
      id: '王国',
      reading: 'おうこく',
      category: '地名',
      world: 'w1',
    });
    const cityMd = `---
id: 魔法学園都市
lemma: 魔法学園都市
reading: まほうがくえんとし
category: 地名
tags: [街, 魔法]
world: w1
place:
  within: 王国
canon:
  status: canon
generated:
  by: tester
  at: "2026-12-16T12:00:00+09:00"
---

[[王国]]の北にある都市。
`;

    const project = buildLoadedProject({
      rootPath: 'mem://test',
      sourceKind: 'bundled-sample',
      worldYaml,
      entries: [
        { fileName: kingdom.fileName, content: kingdom.content },
        { fileName: '魔法学園都市.md', content: cityMd },
      ],
      events: [],
      rulesets: [],
    });

    expect(project.validation.errors).toHaveLength(0);
    expect(project.entries).toHaveLength(2);

    const filtered = filterEntries(
      project.entries,
      { query: '学園', category: '地名', world: 'w1', canonStatus: 'canon' },
      'w1',
    );
    expect(filtered.map((e) => e.id)).toEqual(['魔法学園都市']);

    const backlinks = collectBacklinks('王国', project.entries);
    expect(backlinks.some((b) => b.entryId === '魔法学園都市' && b.reason === 'within')).toBe(true);
    expect(backlinks.some((b) => b.entryId === '魔法学園都市' && b.reason === 'link')).toBe(true);
  });
});
