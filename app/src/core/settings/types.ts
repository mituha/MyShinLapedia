import type React from 'react';

export type AppThemeMode = 'dark' | 'light' | 'sepia' | 'system';
export type EffectiveTheme = 'dark' | 'light' | 'sepia';
export type StartupBehavior = 'restore-last' | 'show-launcher';
export type DefaultViewMode = 'view' | 'split' | 'edit';

export interface SettingTabProps {
  settings: Record<string, unknown>;
  updateSetting: <T>(key: string, value: T) => void;
  resetSetting: (key: string) => void;
  resetAllSettings: () => void;
  searchQuery: string;
}

export interface SettingTabPlugin {
  id: string;
  title: string;
  icon?: string;
  order: number;
  keywords?: string[];
  defaultValues: Record<string, unknown>;
  render: (props: SettingTabProps) => React.ReactNode;
}

export interface MyShinLapediaSettings {
  // 全般
  startupBehavior: StartupBehavior;
  defaultAuthor: string;
  // 外観
  theme: AppThemeMode;
  viewerFontFamily: 'sans' | 'serif';
  viewerFontSize: number;
  // エディター
  editorFontFamily: string;
  editorFontSize: number;
  editorLineHeight: number;
  editorWordWrap: 'on' | 'off';
  defaultViewMode: DefaultViewMode;
  autoSaveSeconds: number;
  // プロジェクトごとの明示指定設定ルートマップ（正規化ワークスペースパス → 設定ルートパス）
  projectSettingsRootMap?: Record<string, string>;
  [key: string]: unknown;
}
