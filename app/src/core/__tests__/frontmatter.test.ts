import { describe, expect, it } from 'vitest';
import {
  buildRelationDsl,
  checkPinnedProtection,
  diffBodyLines,
  diffMetadata,
  mergeMetadataPatch,
  parseMarkdownDocument,
  parseYamlFrontmatterText,
  serializeMarkdownDocument,
} from '../frontmatter';

describe('app/src/core/frontmatter (Pure TS layer)', () => {
  it('未知の novelaide キーを保持しながら部分パッチを適用・シリアライズできる', () => {
    const raw = `---
id: セレス
lemma: セレス
category: 人物
tags: [character, 講師]
custom_novelaid_note: 伏線あり
canon:
  status: canon
  pinned: false
  publishable: false
---

本文テキスト。
`;
    const parsed = parseMarkdownDocument(raw);
    expect(parsed.frontmatter).not.toBeNull();

    const merged = mergeMetadataPatch(
      parsed.frontmatter!,
      {
        canon: { publishable: true },
        profile: { role: '特任講師' },
      },
      { actor: 'tester', nowIso: '2026-12-27T10:00:00+09:00' },
    );

    expect(merged.custom_novelaid_note).toBe('伏線あり');
    expect((merged.canon as Record<string, unknown>).publishable).toBe(true);
    expect((merged.canon as Record<string, unknown>).status).toBe('canon');
    expect((merged.profile as Record<string, unknown>).role).toBe('特任講師');

    const serialized = serializeMarkdownDocument(merged, parsed.body);
    expect(serialized).toContain('custom_novelaid_note: 伏線あり');
    expect(serialized).toContain('本文テキスト。');
  });

  it('canon.pinned と place.geo.pinned の保護ガードが機能し、明示上書きでのみ解除される', () => {
    const base = {
      id: '首都',
      canon: { status: 'canon', pinned: true, publishable: true },
      place: { geo: { lat: 35.15, lng: 138.05, pinned: true } },
    };

    const blockedCanon = checkPinnedProtection(base, { lemma: '別名' });
    expect(blockedCanon.blocked).toBe(true);

    const blockedGeo = checkPinnedProtection(base, {
      place: { geo: { lat: 36.0, lng: 139.0 } },
    });
    expect(blockedGeo.blocked).toBe(true);
    expect(blockedGeo.reasons.length).toBeGreaterThanOrEqual(2);

    const allowed = checkPinnedProtection(
      base,
      { place: { geo: { lat: 36.0, lng: 139.0 } } },
      { allowPinnedOverride: true },
    );
    expect(allowed.blocked).toBe(false);
  });

  it('メタデータ構造化差分と本文行差分を正確に算出する', () => {
    const before = {
      id: '魔法学園都市',
      canon: { status: 'canon', pinned: true, publishable: false },
      tags: ['街'],
    };
    const after = {
      id: '魔法学園都市',
      canon: { status: 'canon', pinned: true, publishable: true },
      tags: ['街', '魔法'],
      summary: '学園都市',
    };

    const mDiff = diffMetadata(before, after);
    expect(mDiff.find((d) => d.path === 'canon.publishable')).toMatchObject({
      kind: 'modified',
      before: false,
      after: true,
    });
    expect(mDiff.find((d) => d.path === 'summary')).toMatchObject({
      kind: 'added',
      after: '学園都市',
    });

    expect(diffBodyLines('一行目\n二行目', '一行目\n二行目')).toHaveLength(0);
    const bDiff = diffBodyLines('一行目\n旧行', '一行目\n新行');
    expect(bDiff.some((h) => h.kind === 'removed' && h.text === '旧行')).toBe(true);
    expect(bDiff.some((h) => h.kind === 'added' && h.text === '新行')).toBe(true);
  });

  it('buildRelationDsl が単体動作および 2 ホップ横断解決の両方で動作する', () => {
    const standalone = buildRelationDsl({
      id: 'セレス',
      label: 'セレス',
      role: '特任講師',
      relations: [{ target: '魔法学園都市', label: '所属', type: 'trust' }],
    });
    expect(standalone).toContain('p0 "セレス" [role: "特任講師", color: "#38bdf8"]');
    expect(standalone).toContain('p0 --> p1 : "所属" [type: trust]');

    const withResolver = buildRelationDsl(
      {
        id: 'セレス',
        label: 'セレス',
        relations: [
          { target: '魔法学園都市', label: '所属' },
          { target: '王国', label: '出身' },
        ],
      },
      {
        resolveTarget: (id) =>
          id === '魔法学園都市'
            ? {
                id: '魔法学園都市',
                label: '魔法学園都市',
                relations: [{ target: '王国', label: '自治特区' }],
              }
            : { id: '王国', label: '王国' },
      },
    );
    expect(withResolver).toContain('p1 --> p2 : "自治特区"');
  });

  it('parseYamlFrontmatterText がプレーン YAML と区切り付き YAML の両方を受け付ける', () => {
    expect(parseYamlFrontmatterText('id: テスト\ncategory: 概念').frontmatter).toEqual({
      id: 'テスト',
      category: '概念',
    });
    expect(parseYamlFrontmatterText('---\nid: テスト\n---').frontmatter).toEqual({
      id: 'テスト',
    });
    expect(parseYamlFrontmatterText('- list_not_object').parseError).toBeTruthy();
  });
});
