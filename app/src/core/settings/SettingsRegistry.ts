import type { SettingTabPlugin } from './types';

/**
 * 設定タブプラグイン管理レジストリ（novelaide の SettingsRegistry 準拠）
 */
export class SettingsRegistry {
  private plugins = new Map<string, SettingTabPlugin>();

  register(plugin: SettingTabPlugin): void {
    this.plugins.set(plugin.id, plugin);
  }

  unregister(id: string): void {
    this.plugins.delete(id);
  }

  get(id: string): SettingTabPlugin | undefined {
    return this.plugins.get(id);
  }

  getAll(): SettingTabPlugin[] {
    return Array.from(this.plugins.values()).sort((a, b) => a.order - b.order);
  }

  /**
   * 登録されたすべての設定タブプラグインの defaultValues をマージして返す
   */
  getAllDefaultValues(): Record<string, unknown> {
    const merged: Record<string, unknown> = {};
    for (const plugin of this.getAll()) {
      Object.assign(merged, plugin.defaultValues);
    }
    return merged;
  }

  /**
   * キーワード検索でタブ一覧を絞り込む
   */
  search(query: string): SettingTabPlugin[] {
    const trimmed = query.trim().toLowerCase();
    const all = this.getAll();
    if (!trimmed) return all;
    return all.filter((tab) => {
      if (tab.title.toLowerCase().includes(trimmed)) return true;
      return tab.keywords?.some((k) => k.toLowerCase().includes(trimmed)) ?? false;
    });
  }
}

export const settingsRegistry = new SettingsRegistry();
