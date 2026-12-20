import React, { useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import packageJson from '../../../package.json';
import type { SettingTabPlugin, SettingTabProps, StartupBehavior } from '../../core/settings/types';
import { getNativeSettingsPath } from '../../storage/tauri-storage';

const GeneralSettingsTab: React.FC<SettingTabProps> = ({
  settings,
  updateSetting,
  resetAllSettings,
}) => {
  const [settingsPath, setSettingsPath] = useState<string | null>(null);
  const startupBehavior = (settings.startupBehavior as StartupBehavior) || 'restore-last';
  const defaultAuthor = typeof settings.defaultAuthor === 'string' ? settings.defaultAuthor : '';

  useEffect(() => {
    getNativeSettingsPath().then(setSettingsPath).catch(() => {});
  }, []);

  const handleResetAll = () => {
    if (window.confirm('すべての環境設定を初期値に戻しますか？')) {
      resetAllSettings();
    }
  };

  return (
    <div className="settings-section">
      <div className="setting-row">
        <div className="setting-info">
          <label className="setting-label">アプリケーション情報</label>
          <div className="setting-desc">現在の MyShinLapedia のバージョンおよび構成です。</div>
        </div>
        <div className="setting-control" style={{ textAlign: 'right' }}>
          <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>
            MyShinLapedia{' '}
            <span style={{ color: 'var(--accent-link)', fontWeight: 600 }}>
              v{packageJson.version}
            </span>
          </div>
          <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
            Tauri v2 / React 19 / TypeScript / novelaid-markdown
          </div>
        </div>
      </div>

      <div className="setting-row">
        <div className="setting-info">
          <label className="setting-label" htmlFor="setting-startup-behavior">
            起動時の動作
          </label>
          <div className="setting-desc">
            アプリを起動したときの初期画面を選択します。
          </div>
        </div>
        <div className="setting-control">
          <select
            id="setting-startup-behavior"
            className="setting-select"
            value={startupBehavior}
            onChange={(e) => updateSetting('startupBehavior', e.target.value as StartupBehavior)}
          >
            <option value="restore-last">前回開いたプロジェクトを自動復元</option>
            <option value="show-launcher">常にプロジェクトランチャーを表示</option>
          </select>
        </div>
      </div>

      <div className="setting-row">
        <div className="setting-info">
          <label className="setting-label" htmlFor="setting-default-author">
            既定の記録者名（generated.by）
          </label>
          <div className="setting-desc">
            新規項目作成時に frontmatter の generated.by へ自動入力される名前です（空欄時はプロジェクトの author または author）。
          </div>
        </div>
        <div className="setting-control">
          <input
            id="setting-default-author"
            type="text"
            className="setting-text-input"
            placeholder="例: 水城みつは"
            value={defaultAuthor}
            onChange={(e) => updateSetting('defaultAuthor', e.target.value)}
          />
        </div>
      </div>

      {settingsPath && (
        <div className="setting-row">
          <div className="setting-info">
            <label className="setting-label">設定ファイルの保存先</label>
            <div className="setting-desc" style={{ wordBreak: 'break-all', fontFamily: 'var(--font-mono)' }}>
              {settingsPath}
            </div>
          </div>
        </div>
      )}

      <div className="setting-row">
        <div className="setting-info">
          <label className="setting-label">設定のリセット</label>
          <div className="setting-desc">すべての環境設定を初期値へ戻します。</div>
        </div>
        <div className="setting-control">
          <button type="button" className="btn" onClick={handleResetAll}>
            <RotateCcw size={14} />
            初期値に戻す
          </button>
        </div>
      </div>
    </div>
  );
};

export const generalSettingsPlugin: SettingTabPlugin = {
  id: 'general',
  title: '全般',
  icon: 'Settings',
  order: 10,
  keywords: ['全般', '起動', 'ランチャー', 'バージョン', '情報', '記録者', '著者', 'リセット'],
  defaultValues: {
    startupBehavior: 'restore-last',
    defaultAuthor: '',
  },
  render: (props) => <GeneralSettingsTab {...props} />,
};
