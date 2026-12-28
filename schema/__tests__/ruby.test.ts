import { describe, expect, it } from 'vitest';
import {
  analyzeEntryRubyTs,
  extractHeadingRuby,
  extractPlainReading,
  getAltReadings,
  getEntryRubies,
  getPrimaryEntryRuby,
  getPrimaryReading,
  renderRubyNotationHtml,
  resolveEntryRubies,
  stripDuplicateHeading,
  validateProjectData,
  validateRubyNotationBaseTexts,
} from '../index.js';

describe('schema/entry ruby resolution and validation (Issue #2)', () => {
  it('本文先頭 H1 のルビ記法を最優先とし、重複除去と別読み保持を行う', () => {
    const body = '\n# |藤野《ふじの》|京《きょう》\n\n## 概要\n本文中の|漢字《かんじ》。\n';
    const fm = {
      lemma: '藤野京',
      reading: 'ふじのきょう',
      ruby: ['ふじの・きょう', 'とうのけい'],
    };

    const rubies = resolveEntryRubies(fm, body);
    expect(rubies).toHaveLength(3);
    expect(rubies[0]).toMatchObject({
      source: 'heading',
      reading: 'ふじのきょう',
      isRubyNotation: true,
      baseText: '藤野京',
    });
    expect(renderRubyNotationHtml(rubies[0].raw)).toBe(
      '<ruby>藤野<rt>ふじの</rt></ruby><ruby>京<rt>きょう</rt></ruby>',
    );
    expect(getPrimaryReading(fm, body)).toBe('ふじのきょう');
    expect(getAltReadings(fm, body)).toEqual(['ふじの・きょう', 'とうのけい']);
    expect(getEntryRubies(fm, body)).toEqual(['ふじのきょう', 'ふじの・きょう', 'とうのけい']);
  });

  it('本文途中の H2 や段落内のルビ記法は抽出せず、部分ルビでもカナを保持する', () => {
    expect(extractHeadingRuby('## |見出し2《みだし》\n本文。')).toBeNull();
    expect(extractHeadingRuby('本文の|漢字《かんじ》のみ。')).toBeNull();

    const partial = '|王立《おうりつ》エルディア|魔導学園《まどうがくえん》';
    expect(extractPlainReading(partial)).toBe('おうりつエルディアまどうがくえん');

    const primary = getPrimaryEntryRuby({ reading: '', ruby: partial }, '');
    expect(primary?.isRubyNotation).toBe(true);
    expect(primary?.reading).toBe('おうりつエルディアまどうがくえん');
    expect(primary?.baseText).toBe('王立エルディア魔導学園');
  });

  it('ルビ記法の親文字が lemma と一致しない場合は検証エラーを返す（素の読みは対象外）', () => {
    const mismatch = validateRubyNotationBaseTexts(
      { lemma: '藤野京', reading: '', ruby: '|藤原《ふじわら》|京《きょう》' },
      '',
    );
    expect(mismatch).toHaveLength(1);
    expect(mismatch[0]).toContain('一致しません');

    const plainOk = validateRubyNotationBaseTexts(
      { lemma: '藤野京', reading: 'ふじのきょう', ruby: undefined },
      '',
    );
    expect(plainOk).toHaveLength(0);

    const bracketsOk = validateRubyNotationBaseTexts(
      { lemma: '|境界《きょうかい》の書', reading: '', ruby: '|境界《きょうかい》の書' },
      '',
    );
    expect(bracketsOk).toHaveLength(0);
  });

  it('stripDuplicateHeading は題名と一致する先頭 H1（ルビ記法含む）のみ除去する', () => {
    const body = '\n# |魔法《まほう》|学園《がくえん》|都市《とし》\n\n## 概要\n本文です。\n';
    expect(stripDuplicateHeading(body, '魔法学園都市')).toBe('## 概要\n本文です。\n');
    expect(stripDuplicateHeading('# 別タイトル\n\n本文です。', '魔法学園都市')).toBe(
      '# 別タイトル\n\n本文です。',
    );
  });

  it('validateProjectData が RUBY_BASE_MISMATCH エラーを検出する', () => {
    const result = validateProjectData({
      worldConfigRaw: {
        schema_version: '0.1',
        title: 'テスト世界',
        default_world: 'main',
        worlds: [{ id: 'main', name: 'メイン世界' }],
        calendars: [{ id: '標準暦', name: '標準暦', owner: 'main', epoch_offset: 0 }],
      },
      entries: [
        {
          fileName: '藤野京.md',
          relativePath: '人物/藤野京.md',
          frontmatter: {
            id: '藤野京',
            lemma: '藤野京',
            category: '人物',
            status: 'draft',
            updated_at: '2026-12-29',
          },
          body: '# |藤原《ふじわら》|京《きょう》\n\n本文。',
        },
      ],
    });

    expect(result.errors.some((e) => e.code === 'RUBY_BASE_MISMATCH')).toBe(true);
    const analysis = analyzeEntryRubyTs(
      '藤野京',
      { lemma: '藤野京', reading: '', ruby: '|藤野《ふじの》|京《きょう》' },
      '',
    );
    expect(analysis.primaryRubyHtml).toBe(
      '<ruby>藤野<rt>ふじの</rt></ruby><ruby>京<rt>きょう</rt></ruby>',
    );
  });
});
