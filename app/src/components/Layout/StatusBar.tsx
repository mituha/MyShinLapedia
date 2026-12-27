import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  FileText,
  Globe,
  Home,
  PanelLeft,
  PanelRight,
} from 'lucide-react';
import { useNotification } from '../../contexts/NotificationContext';
import { useTheme } from '../../contexts/ThemeContext';
import type { AppThemeMode } from '../../core/settings/types';

interface StatusBarProps {
  projectTitle: string | null;
  activeFileName: string | null;
  isDirty: boolean;
  charCount: number;
  errorCount: number;
  warningCount: number;
  isLeftPaneOpen: boolean;
  isRightPaneOpen: boolean;
  onOpenLauncher: () => void;
  onToggleLeftPane: () => void;
  onToggleRightPane: () => void;
  onOpenValidation: () => void;
  onCycleTheme: (next: AppThemeMode) => void;
}

const THEME_CYCLE: AppThemeMode[] = ['dark', 'light', 'sepia', 'system'];

const THEME_LABELS: Record<AppThemeMode, string> = {
  dark: 'テーマ: ダーク',
  light: 'テーマ: ライト',
  sepia: 'テーマ: セピア（紙面）',
  system: 'テーマ: システム',
};

export const StatusBar: React.FC<StatusBarProps> = ({
  projectTitle,
  activeFileName,
  isDirty,
  charCount,
  errorCount,
  warningCount,
  isLeftPaneOpen,
  isRightPaneOpen,
  onOpenLauncher,
  onToggleLeftPane,
  onToggleRightPane,
  onOpenValidation,
  onCycleTheme,
}) => {
  const { theme } = useTheme();
  const { statusMessage } = useNotification();

  const handleCycleTheme = () => {
    const next = THEME_CYCLE[(THEME_CYCLE.indexOf(theme) + 1) % THEME_CYCLE.length];
    onCycleTheme(next);
  };

  return (
    <footer className="status-bar" aria-label="ステータスバー">
      <div className="status-bar-left">
        <button
          type="button"
          className="status-bar-btn"
          onClick={onOpenLauncher}
          title="プロジェクトランチャーを開く"
        >
          <Home size={13} />
          <span>{projectTitle ?? 'プロジェクト未選択'}</span>
        </button>

        <button
          type="button"
          className={`status-bar-btn ${!isLeftPaneOpen ? 'dimmed' : ''}`}
          onClick={onToggleLeftPane}
          title="左サイドペインの表示切替"
          aria-label="左サイドペインの表示切替"
        >
          <PanelLeft size={13} />
        </button>

        {statusMessage ? (
          <span className="status-bar-flash" title={statusMessage}>
            <span className="status-flash-dot" />
            {statusMessage}
          </span>
        ) : activeFileName ? (
          <span className="status-bar-item">
            <FileText size={12} />
            <span>
              {activeFileName}
              {isDirty ? ' ●' : ''}
            </span>
          </span>
        ) : (
          <span className="status-bar-item dimmed">項目未選択</span>
        )}
      </div>

      <div className="status-bar-right">
        {activeFileName && (
          <span className="status-bar-item" title="本文の文字数（空白・改行除く）">
            本文 {charCount.toLocaleString()} 字
          </span>
        )}

        <button
          type="button"
          className="status-bar-btn"
          onClick={onOpenValidation}
          title="右ペインでプロジェクト検証レポートを開閉"
        >
          {errorCount > 0 ? (
            <AlertCircle size={13} />
          ) : warningCount > 0 ? (
            <AlertTriangle size={13} />
          ) : (
            <CheckCircle2 size={13} />
          )}
          <span>
            {errorCount > 0
              ? `エラー ${errorCount}`
              : warningCount > 0
                ? `警告 ${warningCount}`
                : '検証 OK'}
          </span>
        </button>

        <button
          type="button"
          className={`status-bar-btn ${!isRightPaneOpen ? 'dimmed' : ''}`}
          onClick={onToggleRightPane}
          title="右サイドペインの表示切替"
          aria-label="右サイドペインの表示切替"
        >
          <PanelRight size={13} />
        </button>

        <span className="status-bar-item" title="エンコーディング">
          <Globe size={12} />
          UTF-8
        </span>

        <button
          type="button"
          className="status-bar-btn"
          onClick={handleCycleTheme}
          title="クリックしてテーマを切り替え"
        >
          {THEME_LABELS[theme]}
        </button>
      </div>
    </footer>
  );
};
