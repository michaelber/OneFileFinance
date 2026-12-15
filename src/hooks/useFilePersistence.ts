import { useCallback, useEffect, useRef, useState } from 'react';
import { db } from '../db';
import { exportBrowserBackupFile } from '../lib/backup';
import { saveDatabaseToFile, promptSaveAsDatabase } from '../lib/fileHandling';
import {
  clearUnsavedLocalFlag,
  isTauriEnv,
  setUnsavedLocalFlag,
} from '../lib/databaseSession';
import type { ToastOptions } from '../components/Toast';

export type SaveStatus = 'saved' | 'saving' | 'unsaved';

interface UseFilePersistenceOptions {
  currentFilePath: string | null;
  setCurrentFilePath: (path: string | null) => void;
  sessionPassword: string | null;
  showToast: (options: ToastOptions | string) => string;
  onFileDropped: (file: File) => void;
  onRequestUnsavedClose: () => void;
}

/**
 * Manages dirty tracking via Dexie hooks, Ctrl+S / browser backup export,
 * Tauri autosave, window close guard, and CSV/XLS/XLSX drag-and-drop.
 */
export function useFilePersistence({
  currentFilePath,
  setCurrentFilePath,
  sessionPassword,
  showToast,
  onFileDropped,
  onRequestUnsavedClose,
}: UseFilePersistenceOptions) {
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');
  const isDirtyRef = useRef(false);
  const allowCloseRef = useRef(false);
  const currentFilePathRef = useRef(currentFilePath);
  const sessionPasswordRef = useRef(sessionPassword);
  const onFileDroppedRef = useRef(onFileDropped);
  const onRequestUnsavedCloseRef = useRef(onRequestUnsavedClose);

  currentFilePathRef.current = currentFilePath;
  sessionPasswordRef.current = sessionPassword;
  onFileDroppedRef.current = onFileDropped;
  onRequestUnsavedCloseRef.current = onRequestUnsavedClose;

  const markSavedState = useCallback(() => {
    isDirtyRef.current = false;
    clearUnsavedLocalFlag();
    setSaveStatus('saved');
  }, []);

  const markDirtyState = useCallback(() => {
    isDirtyRef.current = true;
    setUnsavedLocalFlag();
    setSaveStatus('unsaved');
  }, []);

  const persistSavePath = useCallback(async (path: string) => {
    setCurrentFilePath(path);
    await db.settings.put({ key: 'currentFilePath', value: path, updated_at: Date.now() });
    await db.settings.put({ key: 'lastBackup', value: Date.now(), updated_at: Date.now() });
  }, [setCurrentFilePath]);

  const handleSave = useCallback(
    async (isAutoSave = false): Promise<boolean> => {
      if (!isTauriEnv()) return false;
      setSaveStatus('saving');
      try {
        const path = await saveDatabaseToFile(currentFilePathRef.current, sessionPasswordRef.current);
        if (path) {
          markSavedState();
          await persistSavePath(path);
          return true;
        }
        setSaveStatus(isDirtyRef.current ? 'unsaved' : 'saved');
        return false;
      } catch (err: unknown) {
        console.error('Save failed', err);
        if (!isAutoSave) {
          const msg = err instanceof Error ? err.message : 'unknown error';
          showToast({ type: 'error', message: 'Could not save the file: ' + msg });
        }
        setSaveStatus('unsaved');
        return false;
      }
    },
    [markSavedState, persistSavePath, showToast]
  );

  const handleSaveAs = useCallback(async (): Promise<boolean> => {
    setSaveStatus('saving');
    try {
      const path = await promptSaveAsDatabase(sessionPasswordRef.current);
      if (path) {
        markSavedState();
        await persistSavePath(path);
        return true;
      }
      setSaveStatus(isDirtyRef.current ? 'unsaved' : 'saved');
      return false;
    } catch (err: unknown) {
      console.error('Save failed', err);
      const msg = err instanceof Error ? err.message : 'unknown error';
      showToast({ type: 'error', message: 'Could not save the file: ' + msg });
      setSaveStatus('unsaved');
      return false;
    }
  }, [markSavedState, persistSavePath, showToast]);

  const closeWindowNow = useCallback(async () => {
    allowCloseRef.current = true;
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      await getCurrentWindow().destroy();
    } catch {
      window.close();
    }
  }, []);

  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('code') || urlParams.get('error')) return;

    const isTauri = isTauriEnv();
    let disposed = false;
    let unlistenDragDrop: (() => void) | undefined;
    let unlistenCloseRequested: (() => void) | undefined;

    const handleChange = () => {
      markDirtyState();
    };

    const handleSettingsCreating = (primKey: string) => {
      if (primKey === 'currentFilePath' || primKey === 'lastBackup') return;
      handleChange();
    };
    const handleSettingsUpdating = (_modifications: unknown, primKey: string) => {
      if (primKey === 'currentFilePath' || primKey === 'lastBackup') return;
      handleChange();
    };
    const handleSettingsDeleting = (primKey: string) => {
      if (primKey === 'currentFilePath' || primKey === 'lastBackup') return;
      handleChange();
    };

    const tables = ['transactions', 'accounts', 'categories', 'category_rules', 'account_types', 'recurring_transactions'];
    tables.forEach(tableName => {
      try {
        db.table(tableName).hook('creating', handleChange);
        db.table(tableName).hook('updating', handleChange);
        db.table(tableName).hook('deleting', handleChange);
      } catch {}
    });
    try {
      db.settings.hook('creating', handleSettingsCreating);
      db.settings.hook('updating', handleSettingsUpdating);
      db.settings.hook('deleting', handleSettingsDeleting);
    } catch {}

    const handleKeyDown = async (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (isTauri) {
          handleSave(false);
        } else {
          setSaveStatus('saving');
          try {
            const result = await exportBrowserBackupFile(sessionPasswordRef.current);
            if (result.cancelled) {
              setSaveStatus(isDirtyRef.current ? 'unsaved' : 'saved');
              return;
            }
            isDirtyRef.current = false;
            setSaveStatus('saved');
            showToast({
              type: 'success',
              message: result.targetName
                ? `Backup saved to ${result.targetName}`
                : `Backup downloaded (${result.fileName})`,
              durationMs: 3500,
            });
          } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : 'unknown error';
            showToast({ type: 'error', message: 'Failed to export backup: ' + msg });
            setSaveStatus('unsaved');
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!isTauri && isDirtyRef.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);

    let interval: ReturnType<typeof setInterval> | undefined;

    if (isTauri) {
      const setupTauriWindowHooks = async () => {
        try {
          const { getCurrentWebview } = await import('@tauri-apps/api/webview');
          const { readFile } = await import('@tauri-apps/plugin-fs');

          const unlisten = await getCurrentWebview().onDragDropEvent(async (event) => {
            if (event.payload.type === 'drop') {
              const paths = event.payload.paths;
              if (paths && paths.length > 0) {
                const filePath = paths[0];
                const ext = filePath.split('.').pop()?.toLowerCase();
                if (ext === 'csv' || ext === 'xls' || ext === 'xlsx') {
                  try {
                    const bytes = await readFile(filePath);
                    const fileName = filePath.split(/[\\/]/).pop() || `import.${ext}`;
                    const mimeType =
                      ext === 'csv'
                        ? 'text/csv'
                        : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
                    const file = new File([bytes], fileName, { type: mimeType });
                    onFileDroppedRef.current(file);
                  } catch (err) {
                    console.error('Failed to read dropped file:', err);
                    showToast({ type: 'error', message: 'Could not read the dropped file.' });
                  }
                }
              }
            }
          });
          if (disposed) {
            unlisten();
          } else {
            unlistenDragDrop = unlisten;
          }
        } catch (err) {
          console.error('Failed to setup drag-drop:', err);
        }

        try {
          const { getCurrentWindow } = await import('@tauri-apps/api/window');
          const unlisten = await getCurrentWindow().onCloseRequested((event) => {
            if (!allowCloseRef.current && isDirtyRef.current) {
              event.preventDefault();
              onRequestUnsavedCloseRef.current();
            }
          });
          if (disposed) {
            unlisten();
          } else {
            unlistenCloseRequested = unlisten;
          }
        } catch (err) {
          console.error('Failed to setup close guard:', err);
        }
      };

      setupTauriWindowHooks();

      interval = setInterval(() => {
        if (isDirtyRef.current && currentFilePathRef.current) {
          handleSave(true);
        }
      }, 60000);
    }

    return () => {
      disposed = true;
      if (unlistenDragDrop) unlistenDragDrop();
      if (unlistenCloseRequested) unlistenCloseRequested();
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      if (interval) clearInterval(interval);
      tables.forEach(tableName => {
        try {
          db.table(tableName).hook('creating').unsubscribe(handleChange);
          db.table(tableName).hook('updating').unsubscribe(handleChange);
          db.table(tableName).hook('deleting').unsubscribe(handleChange);
        } catch {}
      });
      try {
        db.settings.hook('creating').unsubscribe(handleSettingsCreating);
        db.settings.hook('updating').unsubscribe(handleSettingsUpdating);
        db.settings.hook('deleting').unsubscribe(handleSettingsDeleting);
      } catch {}
    };
  }, [handleSave, markDirtyState, showToast]);

  return {
    saveStatus,
    setSaveStatus,
    isDirtyRef,
    currentFilePathRef,
    markSavedState,
    markDirtyState,
    handleSave,
    handleSaveAs,
    closeWindowNow,
  };
}
