import { useEffect, useRef } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { isTauriRuntime } from '../storage/tauri-storage';

/**
 * アプリ終了（ウィンドウ×ボタン・ページアンロード）時に未保存変更を安全に保存するフック
 */
export function useWindowCloseHandler(savePending: () => Promise<void> | void) {
  const isClosingRef = useRef(false);
  const saveRef = useRef(savePending);
  saveRef.current = savePending;

  useEffect(() => {
    let unlisten: (() => void) | undefined;

    if (isTauriRuntime()) {
      const appWindow = getCurrentWindow();
      appWindow
        .onCloseRequested(async (event) => {
          if (isClosingRef.current) return;
          event.preventDefault();
          isClosingRef.current = true;
          try {
            await saveRef.current();
          } catch (err) {
            console.error('[useWindowCloseHandler] Failed to save before close:', err);
          } finally {
            try {
              await appWindow.destroy();
            } catch {
              // フォールバック無視
            }
          }
        })
        .then((fn) => {
          unlisten = fn;
        })
        .catch(() => {
          // 無視
        });
    }

    const handleBeforeUnload = () => {
      void saveRef.current();
    };
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      unlisten?.();
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, []);
}
