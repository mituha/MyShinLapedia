import { settingsRegistry } from '../../core/settings/SettingsRegistry';
import { appearanceSettingsPlugin } from './AppearanceSettingsPlugin';
import { editorSettingsPlugin } from './EditorSettingsPlugin';
import { generalSettingsPlugin } from './GeneralSettingsPlugin';
import { projectSettingsPlugin } from './ProjectSettingsPlugin';

/**
 * 組み込み設定タブプラグインを一括登録する
 */
export function registerBuiltinSettingsPlugins(): void {
  settingsRegistry.register(generalSettingsPlugin);
  settingsRegistry.register(appearanceSettingsPlugin);
  settingsRegistry.register(editorSettingsPlugin);
  settingsRegistry.register(projectSettingsPlugin);
}

registerBuiltinSettingsPlugins();
