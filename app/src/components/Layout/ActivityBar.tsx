import React from 'react';
import {
  BookOpen,
  CheckCircle2,
  Coffee,
  History,
  Laptop,
  Map as MapIcon,
  Moon,
  ScrollText,
  Settings,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext';
import type { AppThemeMode } from '../../core/settings/types';

export type LeftSidePanelId = 'entries' | 'novels' | null;
export type RightSidePanelId = 'metadata' | 'validation' | null;

interface ActivityBarProps {
  activePanel: LeftSidePanelId;
  showNovelPanel: boolean;
  onSelectPanel: (panel: LeftSidePanelId) => void;
  onOpenSettings: () => void;
  onCycleTheme: (next: AppThemeMode) => void;
}

interface RightActivityBarProps {
  activePanel: RightSidePanelId;
  issueCount: number;
  hasErrors: boolean;
  onSelectPanel: (panel: RightSidePanelId) => void;
}

const THEME_CYCLE: AppThemeMode[] = ['dark', 'light', 'sepia', 'system'];

/**
 * 左アクティビティバー（プロジェクト全体に関わる一覧・入力パネル＋テーマ・環境設定）
 */
export const ActivityBar: React.FC<ActivityBarProps> = ({
  activePanel,
  showNovelPanel,
  onSelectPanel,
  onOpenSettings,
  onCycleTheme,
}) => {
  const { theme } = useTheme();

  const togglePanel = (panel: Exclude<LeftSidePanelId, null>) => {
    onSelectPanel(activePanel === panel ? null : panel);
  };

  const handleCycleTheme = () => {
    const next = THEME_CYCLE[(THEME_CYCLE.indexOf(theme) + 1) % THEME_CYCLE.length];
    onCycleTheme(next);
  };

  const themeIcon =
    theme === 'dark' ? (
      <Moon size={19} />
    ) : theme === 'light' ? (
      <Sun size={19} />
    ) : theme === 'sepia' ? (
      <Coffee size={19} />
    ) : (
      <Laptop size={19} />
    );

  const themeTitle =
    theme === 'dark'
      ? 'テーマ: ダーク（クリックでライトへ）'
      : theme === 'light'
        ? 'テーマ: ライト（クリックでセピア・生成り紙面へ）'
        : theme === 'sepia'
          ? 'テーマ: セピア・生成り紙面（クリックでシステム追従へ）'
          : 'テーマ: システム追従（クリックでダークへ）';

  return (
    <aside className="activity-bar side-left" aria-label="左アクティビティバー">
      <div className="activity-bar-top">
        <button
          type="button"
          className={`activity-btn ${activePanel === 'entries' ? 'active' : ''}`}
          onClick={() => togglePanel('entries')}
          title="項目一覧"
          aria-label="項目一覧"
        >
          <BookOpen size={20} />
        </button>

        {showNovelPanel && (
          <button
            type="button"
            className={`activity-btn ${activePanel === 'novels' ? 'active' : ''}`}
            onClick={() => togglePanel('novels')}
            title="小説原稿を参照（読み取り専用）"
            aria-label="小説原稿を参照"
          >
            <ScrollText size={20} />
          </button>
        )}

        <button
          type="button"
          className="activity-btn"
          disabled
          title="地図ビュー（マイルストーン 2 で実装予定）"
          aria-label="地図ビュー（予定）"
        >
          <MapIcon size={20} />
        </button>

        <button
          type="button"
          className="activity-btn"
          disabled
          title="歴史ビュー（マイルストーン 2 で実装予定）"
          aria-label="歴史ビュー（予定）"
        >
          <History size={20} />
        </button>
      </div>

      <div className="activity-bar-bottom">
        <button
          type="button"
          className="activity-btn"
          onClick={handleCycleTheme}
          title={themeTitle}
          aria-label="テーマ切り替え"
        >
          {themeIcon}
        </button>

        <button
          type="button"
          className="activity-btn"
          onClick={onOpenSettings}
          title="環境設定 (Ctrl+,)"
          aria-label="環境設定"
        >
          <Settings size={20} />
        </button>
      </div>
    </aside>
  );
};

/**
 * 右アクティビティバー（ドキュメント領域に関連する結果・メタデータ・AI支援パネル）
 */
export const RightActivityBar: React.FC<RightActivityBarProps> = ({
  activePanel,
  issueCount,
  hasErrors,
  onSelectPanel,
}) => {
  const togglePanel = (panel: Exclude<RightSidePanelId, null>) => {
    onSelectPanel(activePanel === panel ? null : panel);
  };

  return (
    <aside className="activity-bar side-right" aria-label="右アクティビティバー">
      <div className="activity-bar-top">
        <button
          type="button"
          className={`activity-btn ${activePanel === 'metadata' ? 'active' : ''}`}
          onClick={() => togglePanel('metadata')}
          title="メタデータ（frontmatter）"
          aria-label="メタデータ"
        >
          <SlidersHorizontal size={20} />
        </button>

        <button
          type="button"
          className={`activity-btn ${activePanel === 'validation' ? 'active' : ''}`}
          onClick={() => togglePanel('validation')}
          title="プロジェクト検証レポート"
          aria-label="プロジェクト検証レポート"
        >
          <CheckCircle2 size={20} />
          {issueCount > 0 && (
            <span className={`activity-badge ${hasErrors ? 'err' : 'warn'}`}>
              {issueCount > 99 ? '99+' : issueCount}
            </span>
          )}
        </button>
      </div>
    </aside>
  );
};
