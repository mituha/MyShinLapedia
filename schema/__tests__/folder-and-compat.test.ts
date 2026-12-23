import { describe, expect, it } from 'vitest';
import {
  resolveInheritedFolderDefaults,
  resolveTargetFolderForCategory,
  type FolderConfig,
} from '../folder.js';
import { validateProjectData } from '../validate-project.js';

const rootConfig = {
  schema_version: '0.1',
  title: 'テスト世界',
  default_world: 'arcadia',
  worlds: [{ id: 'arcadia', name: 'アルカディア', default_calendar: '王国暦' }],
  calendars: [{ id: '王国暦', name: '王国暦', epoch_offset: 0 }],
  defaults: {
    world: 'arcadia',
    tags: ['共通'],
  },
};

describe('Issue #1: shinlapedia.yaml フォルダー継承・novelaide 互換', () => {
  it('最も近い祖先フォルダーの記述を継承し、項目 frontmatter で上書きできる', () => {
    const folderConfigs = new Map<string, FolderConfig>([
      ['', { defaults: { world: 'arcadia', tags: ['共通'], status: 'draft' } }],
      [
        '地名',
        {
          category: '地名',
          tagGroups: ['location'],
          defaults: { place: { within: '王国' }, tags: ['地名'] },
        },
      ],
      [
        '地名/北方',
        {
          label: '北方地方',
          defaults: { place: { within: '北方領' }, tags: ['寒冷地'] },
        },
      ],
    ]);

    const inherited = resolveInheritedFolderDefaults('地名/北方/魔法学園都市.md', folderConfigs);
    expect(inherited.category).toBe('地名');
    expect(inherited.placeWithin).toBe('北方領');
    expect(inherited.tags).toEqual(['共通', '地名', '寒冷地']);
    expect(inherited.tagGroups).toEqual(['location']);
    expect(inherited.inheritedFromDir).toBe('地名/北方');
  });

  it('novelaide 形式の設定 md（title / tags: [character] / 未知カスタム属性）を保持して読み込み、README.md はスキップする', () => {
    const result = validateProjectData({
      worldConfigRaw: rootConfig,
      folderConfigs: [
        {
          dirRelativePath: '人物',
          data: { label: '登場人物', category: '人物', tagGroups: ['character'], order: 10 },
        },
      ],
      entries: [
        {
          fileName: 'README.md',
          relativePath: 'README.md',
          frontmatter: null,
          body: '# 説明',
          parseError: 'YAML frontmatter（--- ... ---）が見つかりません',
        },
        {
          fileName: 'アリス.md',
          relativePath: '人物/アリス.md',
          frontmatter: {
            title: 'アリス',
            reading: 'ありす',
            tags: ['character', '主人公'],
            summary: '物語の主人公',
            series: '本編',
            magic_type: '風魔法',
          },
          body: '主人公の設定資料。',
        },
      ],
    });

    expect(result.errors).toHaveLength(0);
    expect(result.skippedFiles).toEqual(['README.md']);
    expect(result.validEntries).toHaveLength(1);

    const alice = result.validEntries[0];
    expect(alice.relativePath).toBe('人物/アリス.md');
    expect(alice.frontmatter.id).toBe('アリス');
    expect(alice.frontmatter.lemma).toBe('アリス');
    expect(alice.frontmatter.category).toBe('人物');
    expect(alice.frontmatter.world).toBe('arcadia');
    // 未知カスタム属性が保持されること
    expect((alice.frontmatter as Record<string, unknown>).magic_type).toBe('風魔法');
    expect(alice.frontmatter.series).toEqual(['本編']);
  });

  it('カテゴリに応じた格納フォルダーを優先順で解決する', () => {
    const folderConfigs = new Map<string, FolderConfig>([
      ['キャラクター', { category: '人物', order: 20 }],
      ['主要人物', { category: '人物', order: 5 }],
      ['場所', { category: '地名', order: 10 }],
    ]);

    expect(
      resolveTargetFolderForCategory('人物', { categoryFolders: { 人物: 'chars' } }, folderConfigs),
    ).toBe('主要人物');
    expect(
      resolveTargetFolderForCategory('組織', { categoryFolders: { 組織: 'factions' } }, folderConfigs),
    ).toBe('factions');
    expect(resolveTargetFolderForCategory('道具・アイテム', null, folderConfigs)).toBe('アイテム');
  });

  it('移動後に項目明示カテゴリとフォルダー既定カテゴリが異なる場合、維持しつつ info 通知する', () => {
    const result = validateProjectData({
      worldConfigRaw: rootConfig,
      folderConfigs: [{ dirRelativePath: '人物', data: { category: '人物' } }],
      entries: [
        {
          fileName: '魔導書.md',
          relativePath: '人物/魔導書.md',
          frontmatter: {
            id: '魔導書',
            lemma: '魔導書',
            reading: 'まどうしょ',
            category: '書物・媒体',
            generated: { by: 'tester', at: '2026-12-23T10:00:00+09:00' },
          },
          body: '古い書物。',
        },
      ],
    });

    expect(result.errors).toHaveLength(0);
    expect(result.validEntries[0].frontmatter.category).toBe('書物・媒体');
    expect(result.infos.some((i) => i.code === 'CATEGORY_FOLDER_MISMATCH')).toBe(true);
  });
});
