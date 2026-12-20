import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { settingsRegistry } from '../core/settings/SettingsRegistry';
import type { MyShinLapediaSettings } from '../core/settings/types';
import {
  loadNativeSettings,
  resetNativeSettings,
  saveNativeSettings,
} from '../storage/tauri-storage';

const SETTINGS_STORAGE_KEY = 'my-shinlapedia-settings';

export interface SettingsContextType {
  settings: MyShinLapediaSettings;
  updateSetting: <T>(key: string, value: T) => void;
  resetSetting: (key: string) => void;
  resetAllSettings: () => void;
  isSettingsOpen: boolean;
  openSettings: (tabId?: string) => void;
  closeSettings: () => void;
  activeTabId: string;
  setActiveTabId: (tabId: string) => void;
}

const SettingsContext = createContext<SettingsContextType | undefined>(undefined);

export interface SettingsProviderProps {
  children: React.ReactNode;
  initialTabId?: string;
  onSettingChange?: (key: string, value: unknown, all: MyShinLapediaSettings) => void;
}

export const SettingsProvider: React.FC<SettingsProviderProps> = ({
  children,
  initialTabId = 'general',
  onSettingChange,
}) => {
  const [settings, setSettings] = useState<MyShinLapediaSettings>(() => {
    const defaults = settingsRegistry.getAllDefaultValues();
    try {
      const saved = localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (saved) {
        return { ...defaults, ...JSON.parse(saved) } as MyShinLapediaSettings;
      }
    } catch {
      // localStorage 読み込み失敗時はデフォルトを使用
    }
    return defaults as MyShinLapediaSettings;
  });

  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [activeTabId, setActiveTabId] = useState<string>(initialTabId);

  // Tauri ネイティブ設定ファイルから初回ロード
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const native = await loadNativeSettings();
      if (!cancelled && native && Object.keys(native).length > 0) {
        setSettings((prev) => {
          const merged = { ...prev, ...native } as MyShinLapediaSettings;
          if (typeof native.theme === 'string' && onSettingChange) {
            onSettingChange('theme', native.theme, merged);
          }
          return merged;
        });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [onSettingChange]);

  const updateSetting = useCallback(
    <T,>(key: string, value: T) => {
      setSettings((prev) => {
        const next = { ...prev, [key]: value } as MyShinLapediaSettings;
        try {
          localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // 無視
        }
        void saveNativeSettings(next);
        onSettingChange?.(key, value, next);
        return next;
      });
    },
    [onSettingChange],
  );

  const resetSetting = useCallback(
    (key: string) => {
      const defaults = settingsRegistry.getAllDefaultValues();
      if (key in defaults) {
        updateSetting(key, defaults[key]);
      }
    },
    [updateSetting],
  );

  const resetAllSettings = useCallback(() => {
    const defaults = settingsRegistry.getAllDefaultValues() as MyShinLapediaSettings;
    setSettings(defaults);
    try {
      localStorage.removeItem(SETTINGS_STORAGE_KEY);
    } catch {
      // 無視
    }
    void resetNativeSettings();
    if (defaults.theme) {
      onSettingChange?.('theme', defaults.theme, defaults);
    }
  }, [onSettingChange]);

  const openSettings = useCallback((tabId?: string) => {
    if (tabId) {
      setActiveTabId(tabId);
    }
    setIsSettingsOpen(true);
  }, []);

  const closeSettings = useCallback(() => {
    setIsSettingsOpen(false);
  }, []);

  // Ctrl+, / Cmd+, ショートカットで環境設定モーダルを開閉
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === ',') {
        e.preventDefault();
        setIsSettingsOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <SettingsContext.Provider
      value={{
        settings,
        updateSetting,
        resetSetting,
        resetAllSettings,
        isSettingsOpen,
        openSettings,
        closeSettings,
        activeTabId,
        setActiveTabId,
      }}
    >
      {children}
    </SettingsContext.Provider>
  );
};

export function useSettings(): SettingsContextType {
  const ctx = useContext(SettingsContext);
  if (!ctx) {
    throw new Error('useSettings must be used within a SettingsProvider');
  }
  return ctx;
}
