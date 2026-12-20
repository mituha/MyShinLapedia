import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, FileText, Palette, Search, Settings, X } from 'lucide-react';
import { useSettings } from '../../contexts/SettingsContext';
import { settingsRegistry } from '../../core/settings/SettingsRegistry';
import './SettingsModal.css';

const ICON_MAP: Record<string, React.ReactNode> = {
  Settings: <Settings size={16} />,
  Palette: <Palette size={16} />,
  FileText: <FileText size={16} />,
  BookOpen: <BookOpen size={16} />,
};

export const SettingsModal: React.FC = () => {
  const {
    isSettingsOpen,
    closeSettings,
    activeTabId,
    setActiveTabId,
    settings,
    updateSetting,
    resetSetting,
    resetAllSettings,
  } = useSettings();
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (!isSettingsOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeSettings();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isSettingsOpen, closeSettings]);

  const allTabs = useMemo(() => settingsRegistry.getAll(), []);
  const filteredTabs = useMemo(() => settingsRegistry.search(searchQuery), [searchQuery]);

  const activeTab = useMemo(() => {
    const inFiltered = filteredTabs.find((t) => t.id === activeTabId);
    if (inFiltered) return inFiltered;
    return filteredTabs[0] ?? allTabs[0];
  }, [activeTabId, allTabs, filteredTabs]);

  if (!isSettingsOpen) return null;

  return (
    <div
      className="settings-modal-overlay"
      onClick={closeSettings}
      role="dialog"
      aria-modal="true"
      aria-label="環境設定"
    >
      <div className="settings-modal-container" onClick={(e) => e.stopPropagation()}>
        <div className="settings-modal-header">
          <div className="settings-modal-title">
            <Settings size={18} />
            <span>環境設定</span>
          </div>

          <div className="settings-search-box">
            <Search size={14} className="settings-search-icon" />
            <input
              type="text"
              className="settings-search-input"
              placeholder="設定を検索 (例: テーマ, フォント, 起動, 自動保存)..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              autoFocus
            />
            {searchQuery && (
              <button
                type="button"
                className="settings-search-clear"
                onClick={() => setSearchQuery('')}
                aria-label="検索をクリア"
              >
                <X size={12} />
              </button>
            )}
          </div>

          <button
            type="button"
            className="settings-modal-close-btn"
            onClick={closeSettings}
            title="閉じる (Esc)"
            aria-label="閉じる"
          >
            <X size={18} />
          </button>
        </div>

        <div className="settings-modal-body">
          <nav className="settings-sidebar" aria-label="設定カテゴリ">
            {filteredTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`settings-nav-item ${activeTab?.id === tab.id ? 'active' : ''}`}
                onClick={() => setActiveTabId(tab.id)}
              >
                <span className="settings-nav-icon">
                  {(tab.icon && ICON_MAP[tab.icon]) || <Settings size={16} />}
                </span>
                <span>{tab.title}</span>
              </button>
            ))}
            {filteredTabs.length === 0 && (
              <div className="settings-nav-empty">該当する設定カテゴリがありません</div>
            )}
          </nav>

          <div className="settings-content-pane">
            {activeTab ? (
              <div className="settings-tab-panel">
                <div className="settings-tab-header">
                  <h2 className="settings-tab-title">{activeTab.title}</h2>
                </div>
                <div className="settings-tab-content">
                  {activeTab.render({
                    settings,
                    updateSetting,
                    resetSetting,
                    resetAllSettings,
                    searchQuery,
                  })}
                </div>
              </div>
            ) : (
              <div className="settings-nav-empty">設定カテゴリを選択してください</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
