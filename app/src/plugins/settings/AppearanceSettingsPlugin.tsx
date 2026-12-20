import React from 'react';
import { Coffee, Laptop, Moon, Sun } from 'lucide-react';
import type {
  AppThemeMode,
  SettingTabPlugin,
  SettingTabProps,
} from '../../core/settings/types';

const THEME_OPTIONS: Array<{ value: AppThemeMode; label: string; icon: React.ReactNode }> = [
  { value: 'dark', label: 'ダーク', icon: <Moon size={14} /> },
  { value: 'light', label: 'ライト', icon: <Sun size={14} /> },
  { value: 'sepia', label: 'セピア（生成り紙面）', icon: <Coffee size={14} /> },
  { value: 'system', label: 'システム追従', icon: <Laptop size={14} /> },
];

const AppearanceSettingsTab: React.FC<SettingTabProps> = ({ settings, updateSetting }) => {
  const currentTheme = (settings.theme as AppThemeMode) || 'system';
  const viewerFontFamily = (settings.viewerFontFamily as 'sans' | 'serif') || 'sans';
  const viewerFontSize = typeof settings.viewerFontSize === 'number' ? settings.viewerFontSize : 16;

  return (
    <div className="settings-section">
      <div className="setting-row column">
        <div className="setting-info">
          <label className="setting-label">カラーテーマ</label>
          <div className="setting-desc">
            アプリ全体および Markdown 図表（novelaidraw / Mermaid）の配色を切り替えます。
          </div>
        </div>
        <div className="theme-toggle-group">
          {THEME_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={`theme-option-btn ${currentTheme === opt.value ? 'active' : ''}`}
              onClick={() => updateSetting('theme', opt.value)}
            >
              {opt.icon}
              <span>{opt.label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="setting-row">
        <div className="setting-info">
          <label className="setting-label" htmlFor="setting-viewer-font">
            項目ページの本文フォント
          </label>
          <div className="setting-desc">項目閲覧ビューの本文に使用する書体を選択します。</div>
        </div>
        <div className="setting-control">
          <select
            id="setting-viewer-font"
            className="setting-select"
            value={viewerFontFamily}
            onChange={(e) => updateSetting('viewerFontFamily', e.target.value)}
          >
            <option value="sans">ゴシック体（見やすさ重視）</option>
            <option value="serif">明朝体（辞典・書籍風）</option>
          </select>
        </div>
      </div>

      <div className="setting-row">
        <div className="setting-info">
          <label className="setting-label" htmlFor="setting-viewer-size">
            項目ページの本文サイズ (px)
          </label>
          <div className="setting-desc">14〜22px の範囲で調整できます（既定: 16px）。</div>
        </div>
        <div className="setting-control">
          <input
            id="setting-viewer-size"
            type="number"
            className="setting-number-input"
            min={14}
            max={22}
            value={viewerFontSize}
            onChange={(e) =>
              updateSetting('viewerFontSize', Math.min(22, Math.max(14, Number(e.target.value) || 16)))
            }
          />
        </div>
      </div>
    </div>
  );
};

export const appearanceSettingsPlugin: SettingTabPlugin = {
  id: 'appearance',
  title: '外観・テーマ',
  icon: 'Palette',
  order: 20,
  keywords: ['テーマ', 'カラー', 'ダーク', 'ライト', 'セピア', '紙面', 'システム', 'フォント', '外観'],
  defaultValues: {
    theme: 'system',
    viewerFontFamily: 'sans',
    viewerFontSize: 16,
  },
  render: (props) => <AppearanceSettingsTab {...props} />,
};
