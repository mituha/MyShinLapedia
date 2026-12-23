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
  it('frontmatter のシリアライズとパースが未知フィールドを保持して往復できる', () => {
    const md = serializeMarkdownDocument(
      {
        id: 'テスト都市',
        lemma: 'テスト都市',
        reading: 'てすととし',
        category: '地名',
        custom_note: '保持されるべき未知属性',
        empty_optional: '',
        generated: { by: 'tester', at: '2026-12-23T12:00:00+09:00' },
      },
      '## 概要\n\n本文テキスト。',
    );
    const parsed = parseMarkdownDocument(md);
    expect(parsed.parseError).toBeUndefined();
    expect(parsed.frontmatter?.id).toBe('テスト都市');
    expect(parsed.frontmatter?.custom_note).toBe('保持されるべき未知属性');
    expect('empty_optional' in (parsed.frontmatter ?? {})).toBe(false);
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

  it('createNewEntryTemplate が格納フォルダー・novelaide互換タグ・小説出典を自動生成する', () => {
    const created = createNewEntryTemplate({
      id: 'アリス',
      reading: 'ありす',
      category: '人物',
      world: 'arcadia',
      folderConfigs: new Map([['キャラ', { category: '人物', order: 1 }]]),
      novelSource: {
        path: 'chapters/01_第一話.md',
        excerpt: '銀髪の少女が門をくぐった。',
      },
    });
    expect(created.relativePath).toBe('キャラ/アリス.md');
    expect(created.content).toContain('character');
    expect(created.content).toContain('chapters/01_第一話.md');

    const validation = validateSingleEntryMarkdown(created.content, {
      relativePath: created.relativePath,
      fileName: created.fileName,
    });
    expect(validation.valid).toBe(true);
    expect(validation.targetId).toBe('アリス');
    expect(validation.frontmatter?.canon?.publishable).toBe(false);
  });

  it('buildLoadedProject が階層フォルダー・継承・READMEスキップ・被リンクを正しく構築する', () => {
    const rootConfigYaml = `
schema_version: "0.1"
title: テスト世界
default_world: w1
worlds:
  - id: w1
    name: 世界1
`;
    const folderYaml = `
label: 地名・舞台
category: 地名
tagGroups: [location]
defaults:
  world: w1
`;
    const kingdom = createNewEntryTemplate({
      id: '王国',
      reading: 'おうこく',
      category: '地名',
      world: 'w1',
      folderDir: '地名',
    });
    // category と world を省略して親フォルダーから継承する項目
    const cityMd = `---
id: 魔法学園都市
lemma: 魔法学園都市
reading: まほうがくえんとし
tags: [location, 街, 魔法]
place:
  within: 王国
canon:
  status: canon
generated:
  by: tester
  at: "2026-12-23T12:00:00+09:00"
---

[[王国]]の北にある都市。
`;

    const project = buildLoadedProject({
      workspacePath: 'mem://test',
      settingsRootPath: 'mem://test',
      operationMode: 'standalone',
      sourceKind: 'bundled-sample',
      rootConfigYaml,
      folderConfigs: [{ dirRelativePath: '地名', content: folderYaml }],
      entries: [
        { relativePath: 'README.md', fileName: 'README.md', content: '# メモ' },
        { relativePath: kingdom.relativePath, fileName: kingdom.fileName, content: kingdom.content },
        { relativePath: '地名/魔法学園都市.md', fileName: '魔法学園都市.md', content: cityMd },
      ],
      events: [],
      rulesets: [],
    });

    expect(project.validation.errors).toHaveLength(0);
    expect(project.entries).toHaveLength(2);

    const city = project.entries.find((e) => e.id === '魔法学園都市');
    expect(city?.relativePath).toBe('地名/魔法学園都市.md');
    expect(city?.frontmatter?.category).toBe('地名');
    expect(city?.frontmatter?.world).toBe('w1');
    expect(city?.inheritedFromDir).toBe('地名');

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
