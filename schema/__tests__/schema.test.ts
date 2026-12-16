import { describe, expect, it } from 'vitest';
import {
  entryFrontmatterSchema,
  stripExtensionsForShinLapedia,
} from '../entry.js';
import { normalizeFieldLevel, resolveEntryFields, type EntryFields } from '../fields.js';
import { formatTimeSpan } from '../time.js';
import { validateProjectData } from '../validate-project.js';

const baseWorldConfig = {
  schema_version: '0.1',
  title: 'テスト世界',
  default_world: 'arcadia',
  worlds: [{ id: 'arcadia', name: 'アルカディア', default_calendar: '王国暦' }],
  calendars: [
    { id: '王国暦', name: '王国暦', owner: '王国', epoch_offset: 0 },
    { id: '旧帝国暦', name: '旧帝国暦', owner: '帝国', epoch_offset: -200 },
  ],
};

describe('MyShinLapedia schema v0.1', () => {
  it('拡張4項目がない従来の ShinLapedia 記事をそのまま受理する', () => {
    const parsed = entryFrontmatterSchema.safeParse({
      id: '魔導書',
      lemma: '魔導書',
      reading: 'まどうしょ',
      category: '書物・媒体',
      tags: ['魔法', '書物'],
      status: 'published',
      generated: { by: '水城みつは', at: '2026-12-16T18:53:00+09:00' },
    });
    expect(parsed.success).toBe(true);
  });

  it('schema-v0.1 の具体例（魔法学園都市）を受理し、ShinLapedia 書き出し時に拡張を除去できる', () => {
    const parsed = entryFrontmatterSchema.parse({
      id: '魔法学園都市',
      lemma: '魔法学園都市',
      reading: 'まほうがくえんとし',
      category: '地名',
      tags: ['街', '学校', '魔法'],
      status: 'draft',
      place: {
        within: '王国',
        relative: [
          { relation: 'north_of', target: '首都', distance: { value: 3, unit: '日' } },
        ],
      },
      time: {
        from: { year: 412, calendar: '王国暦' },
        to: null,
        certainty: 'exact',
      },
      fields: {
        mana: { level: 'high' },
      },
      canon: {
        status: 'canon',
        pinned: true,
        publishable: false,
      },
      relations: [
        {
          target: '王国',
          label: '所属',
          valid: { from: { year: 412 }, to: null },
        },
      ],
      generated: { by: 'genja', at: '2026-12-16T18:53:00+09:00' },
    });

    expect(parsed.place?.within).toBe('王国');
    expect(parsed.canon?.pinned).toBe(true);

    const stripped = stripExtensionsForShinLapedia(parsed);
    expect('place' in stripped).toBe(false);
    expect('time' in stripped).toBe(false);
    expect('fields' in stripped).toBe(false);
    expect('canon' in stripped).toBe(false);
    expect(stripped.relations?.[0]).toEqual({ target: '王国', label: '所属' });
  });

  it('fields の数値レベル丸めと place.within 継承を正しく解決する', () => {
    expect(normalizeFieldLevel(0.02)).toBe('none');
    expect(normalizeFieldLevel(0.2)).toBe('low');
    expect(normalizeFieldLevel(0.5)).toBe('medium');
    expect(normalizeFieldLevel(0.8)).toBe('high');
    expect(normalizeFieldLevel(0.95)).toBe('extreme');

    const map = new Map<string, { id: string; fields?: EntryFields; place?: { within?: string } }>([
      [
        '王国',
        {
          id: '王国',
          fields: {
            mana: { level: 'medium' as const },
            order: { level: 0.8 },
          },
        },
      ],
      [
        '魔法学園都市',
        {
          id: '魔法学園都市',
          place: { within: '王国' },
          fields: {
            mana: { level: 'high' as const },
          },
        },
      ],
    ]);

    const resolved = resolveEntryFields('魔法学園都市', map);
    const mana = resolved.find((f) => f.key === 'mana');
    const order = resolved.find((f) => f.key === 'order');

    expect(mana?.normalizedLevel).toBe('high');
    expect(mana?.inheritedFrom).toBeNull();
    expect(order?.normalizedLevel).toBe('high');
    expect(order?.inheritedFrom).toBe('王国');
  });

  it('formatTimeSpan が複数暦・紀元前・現在継続を整形する', () => {
    expect(
      formatTimeSpan({
        from: { year: -120, calendar: '王国暦' },
        to: { year: 380, calendar: '王国暦' },
        certainty: 'circa',
      }),
    ).toBe('約 王国暦 紀元前120年 〜 王国暦 380年');

    expect(
      formatTimeSpan({
        from: { year: 412, calendar: '王国暦' },
        to: null,
      }),
    ).toBe('王国暦 412年 〜 現在');
  });

  it('place.within の循環参照をエラーとして検出し、ルールセット条件不足を警告／mystery で情報扱いする', () => {
    const result = validateProjectData({
      worldConfigRaw: baseWorldConfig,
      rulesetFiles: [
        {
          fileName: 'magic.yaml',
          data: {
            id: 'magic',
            name: '魔力ルール',
            fields: { mana: { label: '魔力' } },
            constraints: [
              {
                id: 'academy-mana',
                description: '魔法学校は魔力 medium 以上',
                categories: ['地名'],
                required_tags: ['学校', '魔法'],
                field: 'mana',
                min_level: 'medium',
              },
            ],
          },
        },
      ],
      entries: [
        {
          fileName: '循環A.md',
          frontmatter: {
            id: '循環A',
            lemma: '循環A',
            reading: 'じゅんかんえー',
            category: '地名',
            place: { within: '循環B' },
            generated: { by: 'tester', at: '2026-12-16T12:00:00+09:00' },
          },
          body: 'テスト',
        },
        {
          fileName: '循環B.md',
          frontmatter: {
            id: '循環B',
            lemma: '循環B',
            reading: 'じゅんかんびー',
            category: '地名',
            place: { within: '循環A' },
            generated: { by: 'tester', at: '2026-12-16T12:00:00+09:00' },
          },
          body: 'テスト',
        },
        {
          fileName: '低魔力学園.md',
          frontmatter: {
            id: '低魔力学園',
            lemma: '低魔力学園',
            reading: 'ていまりょくがくえん',
            category: '地名',
            tags: ['学校', '魔法'],
            fields: { mana: { level: 'low' } },
            generated: { by: 'tester', at: '2026-12-16T12:00:00+09:00' },
          },
          body: 'テスト',
        },
        {
          fileName: '謎の学園.md',
          frontmatter: {
            id: '謎の学園',
            lemma: '謎の学園',
            reading: 'なぞのがくえん',
            category: '地名',
            tags: ['学校', '魔法'],
            fields: { mana: { level: 'none' } },
            canon: { status: 'mystery' },
            generated: { by: 'tester', at: '2026-12-16T12:00:00+09:00' },
          },
          body: 'テスト',
        },
      ],
    });

    expect(result.errors.some((e) => e.code === 'CIRCULAR_PLACE_WITHIN')).toBe(true);
    expect(
      result.warnings.some((w) => w.code === 'FIELD_CONSTRAINT_VIOLATION' && w.entryId === '低魔力学園'),
    ).toBe(true);
    expect(
      result.infos.some((i) => i.code === 'FIELD_CONSTRAINT_MYSTERY' && i.entryId === '謎の学園'),
    ).toBe(true);
  });
});
