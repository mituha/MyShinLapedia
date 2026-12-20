import React from 'react';
import type {
  DefaultViewMode,
  SettingTabPlugin,
  SettingTabProps,
} from '../../core/settings/types';

const FONT_OPTIONS = [
  {
    label: '等幅フォント（YAML・Markdown 推奨）',
    value: '"Cascadia Code", "JetBrains Mono", Consolas, "BIZ UDゴシック", monospace',
  },
  {
    label: '游明朝体（標準明朝）',
    value: '"Yu Mincho", "Hiragino Mincho ProN", "Noto Serif JP", serif',
  },
  {
    label: 'BIZ UD明朝（UDフォント）',
    value: '"BIZ UDMincho", "Noto Serif JP", serif',
  },
  {
    label: '游ゴシック体（ゴシック）',
    value: '"Hiragino Kaku Gothic ProN", "Yu Gothic UI", "Yu Gothic", sans-serif',
  },
];

const EditorSettingsTab: React.FC<SettingTabProps> = ({ settings, updateSetting }) => {
  const editorFontFamily =
    (settings.editorFontFamily as string) || FONT_OPTIONS[0].value;
  const editorFontSize =
    typeof settings.editorFontSize === 'number' ? settings.editorFontSize : 14;
  const editorLineHeight =
    typeof settings.editorLineHeight === 'number' ? settings.editorLineHeight : 1.65;
  const editorWordWrap = (settings.editorWordWrap as 'on' | 'off') || 'on';
  const defaultViewMode = (settings.defaultViewMode as DefaultViewMode) || 'view';
  const autoSaveSeconds =
    typeof settings.autoSaveSeconds === 'number' ? settings.autoSaveSeconds : 0;

  return (
    <div className="settings-section">
      <div className="setting-row">
        <div className="setting-info">
          <label className="setting-label" htmlFor="setting-editor-font">
            エディターフォント
          </label>
          <div className="setting-desc">Markdown ソース編集時のフォントを指定します。</div>
        </div>
        <div className="setting-control">
          <select
            id="setting-editor-font"
            className="setting-select"
            value={editorFontFamily}
            onChange={(e) => updateSetting('editorFontFamily', e.target.value)}
          >
            {FONT_OPTIONS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="setting-row">
        <div className="setting-info">
          <label className="setting-label" htmlFor="setting-editor-size">
            フォントサイズ (px)
          </label>
          <div className="setting-desc">エディターの文字サイズ（12〜24px）。</div>
        </div>
        <div className="setting-control">
          <input
            id="setting-editor-size"
            type="number"
            className="setting-number-input"
            min={12}
            max={24}
            value={editorFontSize}
            onChange={(e) =>
              updateSetting('editorFontSize', Math.min(24, Math.max(12, Number(e.target.value) || 14)))
            }
          />
        </div>
      </div>

      <div className="setting-row">
        <div className="setting-info">
          <label className="setting-label" htmlFor="setting-editor-lh">
            行の高さ（倍率）
          </label>
          <div className="setting-desc">文字サイズに対する行送りの倍率（1.3〜2.4）。</div>
        </div>
        <div className="setting-control">
          <input
            id="setting-editor-lh"
            type="number"
            className="setting-number-input"
            step="0.05"
            min={1.3}
            max={2.4}
            value={editorLineHeight}
            onChange={(e) =>
              updateSetting('editorLineHeight', Math.min(2.4, Math.max(1.3, Number(e.target.value) || 1.65)))
            }
          />
        </div>
      </div>

      <div className="setting-row">
        <div className="setting-info">
          <label className="setting-label" htmlFor="setting-editor-wrap">
            折り返し（Word Wrap）
          </label>
          <div className="setting-desc">長い行をエディター端で自動折り返しするか設定します。</div>
        </div>
        <div className="setting-control">
          <select
            id="setting-editor-wrap"
            className="setting-select"
            value={editorWordWrap}
            onChange={(e) => updateSetting('editorWordWrap', e.target.value)}
          >
            <option value="on">有効（折り返す）</option>
            <option value="off">無効（横スクロール）</option>
          </select>
        </div>
      </div>

      <div className="setting-row">
        <div className="setting-info">
          <label className="setting-label" htmlFor="setting-default-mode">
            既定の表示モード
          </label>
          <div className="setting-desc">プロジェクトを開いた際の初期表示モードを選択します。</div>
        </div>
        <div className="setting-control">
          <select
            id="setting-default-mode"
            className="setting-select"
            value={defaultViewMode}
            onChange={(e) => updateSetting('defaultViewMode', e.target.value as DefaultViewMode)}
          >
            <option value="view">閲覧モード</option>
            <option value="split">分割プレビューモード</option>
            <option value="edit">ソース編集モード</option>
          </select>
        </div>
      </div>

      <div className="setting-row">
        <div className="setting-info">
          <label className="setting-label" htmlFor="setting-autosave">
            自動保存
          </label>
          <div className="setting-desc">
            編集中に未保存の変更がある場合、指定秒数ごとに自動でディスクへ保存します（スキーマエラーが無いときのみ）。
          </div>
        </div>
        <div className="setting-control">
          <select
            id="setting-autosave"
            className="setting-select"
            value={autoSaveSeconds}
            onChange={(e) => updateSetting('autoSaveSeconds', Number(e.target.value))}
          >
            <option value={0}>オフ（手動保存 Ctrl+S）</option>
            <option value={15}>15 秒ごと</option>
            <option value={30}>30 秒ごと</option>
            <option value={60}>60 秒ごと</option>
          </select>
        </div>
      </div>
    </div>
  );
};

export const editorSettingsPlugin: SettingTabPlugin = {
  id: 'editor',
  title: 'エディター',
  icon: 'FileText',
  order: 30,
  keywords: ['エディター', 'フォント', '文字サイズ', '行間', '折り返し', '自動保存', '分割', '表示モード'],
  defaultValues: {
    editorFontFamily: FONT_OPTIONS[0].value,
    editorFontSize: 14,
    editorLineHeight: 1.65,
    editorWordWrap: 'on',
    defaultViewMode: 'view',
    autoSaveSeconds: 0,
  },
  render: (props) => <EditorSettingsTab {...props} />,
};
