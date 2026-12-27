import { describe, expect, it } from 'vitest';
import { BundledSampleStorage, BUNDLED_SAMPLE_ROOT } from '../../storage/memory-storage';
import { buildLoadedProject } from '../entry-service';
import {
  applyEntryProposal,
  proposeRemoveRelation,
  proposeReplaceFrontmatter,
  proposeUpdateBody,
  proposeUpdateMetadata,
  proposeUpdatePlaceGeo,
  proposeUpsertRelation,
} from '../entry-tools';

async function loadSampleProject() {
  const storage = new BundledSampleStorage();
  const snapshot = await storage.loadSnapshot(BUNDLED_SAMPLE_ROOT);
  const project = buildLoadedProject(snapshot);
  return { storage, project };
}

describe('app/src/core/entry-tools', () => {
  it('メタデータ部分更新で本文が 1 文字も変わらず、ストレージへ正しく反映される', async () => {
    const { storage, project } = await loadSampleProject();
    const before = project.entries.find((e) => e.id === '魔法学園都市')!;
    expect(before.frontmatter?.canon?.publishable).toBe(false);

    // canon.pinned: true なので通常はブロックされる
    const blocked = proposeUpdateMetadata(project, '魔法学園都市', {
      canon: { publishable: true },
    });
    expect(blocked.blockedByPin).toBe(true);
    await expect(applyEntryProposal(storage, project, blocked)).rejects.toThrow(/保護ガード/);

    // 明示的オーバーライドで適用
    const proposal = proposeUpdateMetadata(
      project,
      '魔法学園都市',
      { canon: { publishable: true }, custom_tag: 'preserved-value' },
      { allowPinnedOverride: true, actor: 'reviewer' },
    );
    expect(proposal.blockedByPin).toBe(false);
    expect(proposal.validationErrors).toHaveLength(0);
    expect(proposal.bodyDiffs).toHaveLength(0);
    expect(proposal.metadataDiffs.some((d) => d.path === 'canon.publishable')).toBe(true);

    await applyEntryProposal(storage, project, proposal);

    const reloaded = buildLoadedProject(await storage.loadSnapshot(BUNDLED_SAMPLE_ROOT));
    const after = reloaded.entries.find((e) => e.id === '魔法学園都市')!;
    expect(after.frontmatter?.canon?.publishable).toBe(true);
    expect(after.rawFrontmatter?.custom_tag).toBe('preserved-value');
    expect(after.body.trim()).toBe(before.body.trim());
  });

  it('本文のみ更新ツールはメタデータを一切変更しない', async () => {
    const { storage, project } = await loadSampleProject();
    const before = project.entries.find((e) => e.id === '旧ダンジョン')!;

    const proposal = proposeUpdateBody(
      project,
      '旧ダンジョン',
      `${before.body.trim()}\n\n## 追記セクション\n新しい調査記録。\n`,
    );
    expect(proposal.metadataDiffs).toHaveLength(0);
    expect(proposal.bodyDiffs.some((h) => h.kind === 'added' && h.text === '新しい調査記録。')).toBe(
      true,
    );

    await applyEntryProposal(storage, project, proposal);

    const reloaded = buildLoadedProject(await storage.loadSnapshot(BUNDLED_SAMPLE_ROOT));
    const after = reloaded.entries.find((e) => e.id === '旧ダンジョン')!;
    expect(after.rawFrontmatter).toEqual(before.rawFrontmatter);
    expect(after.body).toContain('新しい調査記録。');
  });

  it('place.geo.pinned 保護・関係追加/削除・frontmatter 差し替えが正しく動作する', async () => {
    const { storage, project } = await loadSampleProject();

    // 首都は place.geo.pinned: true のため通常更新はブロック
    const geoBlocked = proposeUpdatePlaceGeo(project, '首都', {
      lat: 36.0,
      lng: 139.0,
      pinned: true,
    });
    expect(geoBlocked.blockedByPin).toBe(true);

    // 関係の追加と削除
    const upsertProp = proposeUpsertRelation(
      project,
      '旧ダンジョン',
      { target: 'セレス', label: '調査対象', type: 'rival' },
      { allowPinnedOverride: true },
    );
    expect(upsertProp.validationErrors).toHaveLength(0);
    await applyEntryProposal(storage, project, upsertProp);

    const mid = buildLoadedProject(await storage.loadSnapshot(BUNDLED_SAMPLE_ROOT));
    const midEntry = mid.entries.find((e) => e.id === '旧ダンジョン')!;
    expect(midEntry.frontmatter?.relations?.some((r) => r.target === 'セレス')).toBe(true);

    const removeProp = proposeRemoveRelation(mid, '旧ダンジョン', 'セレス', {
      allowPinnedOverride: true,
    });
    await applyEntryProposal(storage, mid, removeProp);

    // プレーン YAML 差し替え（不正スキーマは適用拒否）
    const invalidProp = proposeReplaceFrontmatter(
      mid,
      '旧ダンジョン',
      { id: '旧ダンジョン', category: '存在しないカテゴリ' },
      { allowPinnedOverride: true },
    );
    expect(invalidProp.validationErrors.length).toBeGreaterThan(0);
    await expect(applyEntryProposal(storage, mid, invalidProp)).rejects.toThrow(/スキーマ検証エラー/);
  });
});
