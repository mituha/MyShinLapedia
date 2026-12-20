import { describe, expect, it } from 'vitest';
import {
  extractProjectFolderName,
  isSameProjectPath,
  removeRecentProjectItem,
  upsertRecentProject,
} from '../recent-projects';
import { SettingsRegistry } from '../settings/SettingsRegistry';

describe('SettingsRegistry & recent-projects', () => {
  it('設定タブを order 順で返し、defaultValues をマージしてキーワード検索できる', () => {
    const registry = new SettingsRegistry();
    registry.register({
      id: 'editor',
      title: 'エディター',
      order: 30,
      keywords: ['フォント', '折り返し'],
      defaultValues: { editorFontSize: 15, editorWordWrap: 'on' },
      render: () => null,
    });
    registry.register({
      id: 'general',
      title: '全般',
      order: 10,
      keywords: ['起動', 'ランチャー'],
      defaultValues: { startupBehavior: 'restore-last' },
      render: () => null,
    });
    registry.register({
      id: 'appearance',
      title: '外観・テーマ',
      order: 20,
      keywords: ['ダーク', 'セピア'],
      defaultValues: { theme: 'system' },
      render: () => null,
    });

    expect(registry.getAll().map((t) => t.id)).toEqual(['general', 'appearance', 'editor']);
    expect(registry.getAllDefaultValues()).toEqual({
      startupBehavior: 'restore-last',
      theme: 'system',
      editorFontSize: 15,
      editorWordWrap: 'on',
    });

    expect(registry.search('セピア').map((t) => t.id)).toEqual(['appearance']);
    expect(registry.search('フォント').map((t) => t.id)).toEqual(['editor']);
    expect(registry.search('存在しない').length).toBe(0);
  });

  it('最近使ったプロジェクト履歴の重複排除・上限管理・削除が正しく動作する', () => {
    expect(isSameProjectPath('D:\\Worlds\\Arcadia\\', 'd:/worlds/arcadia')).toBe(true);
    expect(extractProjectFolderName('D:\\Worlds\\Arcadia')).toBe('Arcadia');

    let list = upsertRecentProject([], { name: 'A', path: 'D:\\Worlds\\A' }, 3);
    list = upsertRecentProject(list, { name: 'B', path: 'D:\\Worlds\\B' }, 3);
    list = upsertRecentProject(list, { name: 'C', path: 'D:\\Worlds\\C' }, 3);
    // 同じパスを大文字小文字・スラッシュ違いで再登録すると先頭へ昇格
    list = upsertRecentProject(list, { name: 'A改', path: 'd:/worlds/a/' }, 3);
    expect(list.map((i) => i.name)).toEqual(['A改', 'C', 'B']);

    // 上限 3 件を超えると末尾が落ちる
    list = upsertRecentProject(list, { name: 'D', path: 'D:\\Worlds\\D' }, 3);
    expect(list.map((i) => i.name)).toEqual(['D', 'A改', 'C']);

    // 削除
    list = removeRecentProjectItem(list, 'd:/worlds/a');
    expect(list.map((i) => i.name)).toEqual(['D', 'C']);
  });
});
