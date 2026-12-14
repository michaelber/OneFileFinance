import React, { useState } from 'react';
import { TopBar } from './components/TopBar';
import { TransactionTable } from './components/TransactionTable';
import { SettingsView } from './components/SettingsView';
import { RecurringTransactionsTable } from './components/RecurringTransactionsTable';
import { ImportView } from './components/ImportView';
import { DEFAULT_CATEGORY_DETAILS_STATE, ReportingView } from './components/ReportingView';
import type { CategoryDetailsViewState, ReportTabId } from './components/ReportingTabs';
import { EnableBankingSetup } from './components/EnableBankingSetup';
import { LoginScreen } from './components/LoginScreen';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db';
import { PieChart, Check, FolderOpen, AlertTriangle } from 'lucide-react';
import { processRecurringTransactions } from './services/recurringService';
import { saveDatabaseToFile, promptSaveAsDatabase, openDatabaseFromFile, openDatabaseFromPath, pickDatabaseFile, getCliArgs } from './lib/fileHandling';
import { exportBrowserBackupFile, OFF_UNSAVED_KEY } from './lib/backup';
import { StatusBar } from './components/StatusBar';
import { seedBlankData, seedSampleData } from './lib/seedData';
import { useAppSettings } from './context/SettingsContext';
import { useToast } from './components/Toast';

export default function App() {
  const { showToast } = useToast();
  const [authStatus, setAuthStatus] = useState<'checking' | 'unauthorized' | 'authorized'>('checking');
  const [sessionPassword, setSessionPassword] = useState<string | null>(null);

  const [selectedAccountId, setSelectedAccountId] = useState<number | undefined>();
  const [view, setView] = useState<'dashboard' | 'settings' | 'recurring' | 'import' | 'reporting' | 'banking-sync'>('dashboard');
  const [settingsTab, setSettingsTab] = useState<'accounts' | 'categories' | 'automation' | 'ui' | 'data' | 'banking'>('accounts');
  const [newTransactionIds, setNewTransactionIds] = useState<number[]>([]);
  const [focusTransactionRequest, setFocusTransactionRequest] = useState<{ transactionId: number; nonce: number } | null>(null);
  const [currentFilePath, setCurrentFilePath] = useState<string | null>(null);
  const [pendingFilePath, setPendingFilePath] = useState<string | null>(null);
  const [pendingCliConfirmPath, setPendingCliConfirmPath] = useState<string | null>(null);
  const [showUnsavedOpenConfirm, setShowUnsavedOpenConfirm] = useState(false);
  const [showUnsavedCloseConfirm, setShowUnsavedCloseConfirm] = useState(false);
  const [showBackToReport, setShowBackToReport] = useState(false);
  const [reportTab, setReportTab] = useState<ReportTabId>('netWorth');
  const [categoryDetailsState, setCategoryDetailsState] = useState<CategoryDetailsViewState>(
    DEFAULT_CATEGORY_DETAILS_STATE
  );
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'unsaved'>('saved');
  const [addedRecurringCount, setAddedRecurringCount] = useState(0);
  const [importedCount, setImportedCount] = useState(0);
  const [draggedFile, setDraggedFile] = useState<File | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const hasProcessedRef = React.useRef(false);
  const isDirtyRef = React.useRef(false);
  const allowCloseRef = React.useRef(false);
  const currentFilePathRef = React.useRef(currentFilePath);
  const sessionPasswordRef = React.useRef(sessionPassword);
  currentFilePathRef.current = currentFilePath;
  sessionPasswordRef.current = sessionPassword;

  React.useEffect(() => {
    // Check for OAuth redirect (if this is a child window spawned for auth)
    const urlParams = new URLSearchParams(window.location.search);
    const code = urlParams.get('code');
    const error = urlParams.get('error');
    if (code || error) {
      const bc = new BroadcastChannel('enablebanking-auth');
      bc.postMessage(code ? { code } : { error });
      // Close this window (if it's the Tauri webview popup)
      if ((window as any).__TAURI_INTERNALS__) {
        import('@tauri-apps/api/window').then(({ getCurrentWindow }) => {
          getCurrentWindow().close();
        }).catch(e => {
          window.close();
        });
      } else {
        window.close();
      }
      return;
    }

    const finalizeLocalAuth = async () => {
      const hashObj = await db.settings.get('appPasswordHash');
      if (hashObj?.value) {
        setAuthStatus('unauthorized');
      } else {
        setAuthStatus('authorized');
      }
    };

    const openCliFile = async (cliPath: string) => {
      try {
        setCurrentFilePath(cliPath);
        await db.settings.put({ key: 'currentFilePath', value: cliPath, updated_at: Date.now() });
        await openDatabaseFromPath(cliPath, null);
        try { localStorage.removeItem(OFF_UNSAVED_KEY); } catch {}
        isDirtyRef.current = false;
        setSaveStatus('saved');
        await finalizeLocalAuth();
        return true;
      } catch (e: any) {
        if (e.message === 'FILE_ENCRYPTED') {
          setPendingFilePath(cliPath);
          setAuthStatus('unauthorized');
          return true;
        }
        console.error("Failed to open file from CLI", e);
        showToast({ type: 'error', message: "Failed to open file: " + (e.message || 'unknown error') });
        return false;
      }
    };

    const checkAuth = async () => {
      let activePath = null;
      let loadFromCli = false;

      if ((window as any).__TAURI_INTERNALS__) {
        const args = await getCliArgs();
        const finFile = args.find(a => a.toLowerCase().endsWith('.fin'));
        
        if (finFile) {
           activePath = finFile;
           loadFromCli = true;
        } else {
           const pathObj = await db.settings.get('currentFilePath');
           if (pathObj?.value) {
             activePath = pathObj.value;
             setCurrentFilePath(activePath);
           }
        }
      }

      if (loadFromCli && activePath) {
        let hasUnsavedLocal = false;
        try {
          hasUnsavedLocal = localStorage.getItem(OFF_UNSAVED_KEY) === '1';
        } catch {}

        if (hasUnsavedLocal) {
          const [txCount, accCount] = await Promise.all([db.transactions.count(), db.accounts.count()]);
          if (txCount > 0 || accCount > 0) {
            const pathObj = await db.settings.get('currentFilePath');
            if (pathObj?.value) {
              setCurrentFilePath(pathObj.value);
            }
            isDirtyRef.current = true;
            setSaveStatus('unsaved');
            setPendingCliConfirmPath(activePath);
            return;
          }
        }

        const handled = await openCliFile(activePath);
        if (handled) return;
      }

      await finalizeLocalAuth();
    };
    checkAuth();
  }, []);

  // Dirty tracking, Ctrl+S shortcut, window close guard, Tauri auto-save & drag-drop
  React.useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('code') || urlParams.get('error')) return;

    const isTauri = Boolean((window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__);
    let disposed = false;
    let unlistenDragDrop: (() => void) | undefined;
    let unlistenCloseRequested: (() => void) | undefined;

    const handleChange = () => {
      isDirtyRef.current = true;
      try { localStorage.setItem(OFF_UNSAVED_KEY, '1'); } catch {}
      setSaveStatus('unsaved');
    };

    const handleSettingsCreating = (primKey: string) => {
      if (primKey === 'currentFilePath' || primKey === 'lastBackup') return;
      handleChange();
    };
    const handleSettingsUpdating = (_modifications: any, primKey: string) => {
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
                    const mimeType = ext === 'csv' ? 'text/csv' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
                    const file = new File([bytes], fileName, { type: mimeType });

                    setDraggedFile(file);
                    setView('import');
                  } catch (err) {
                    console.error("Failed to read dropped file:", err);
                    showToast({ type: 'error', message: "Could not read the dropped file." });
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
          console.error("Failed to setup drag-drop:", err);
        }

        try {
          const { getCurrentWindow } = await import('@tauri-apps/api/window');
          const unlisten = await getCurrentWindow().onCloseRequested((event) => {
            if (!allowCloseRef.current && isDirtyRef.current) {
              event.preventDefault();
              setShowUnsavedCloseConfirm(true);
            }
          });
          if (disposed) {
            unlisten();
          } else {
            unlistenCloseRequested = unlisten;
          }
        } catch (err) {
          console.error("Failed to setup close guard:", err);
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
  }, []);

  const handleSave = async (isAutoSave = false): Promise<boolean> => {
    if (!(window as any).__TAURI_INTERNALS__) return false;
    setSaveStatus('saving');
    try {
      const path = await saveDatabaseToFile(currentFilePathRef.current, sessionPasswordRef.current);
      if (path) {
        isDirtyRef.current = false;
        try { localStorage.removeItem(OFF_UNSAVED_KEY); } catch {}
        setCurrentFilePath(path);
        setSaveStatus('saved');
        await db.settings.put({ key: 'currentFilePath', value: path, updated_at: Date.now() });
        await db.settings.put({ key: 'lastBackup', value: Date.now(), updated_at: Date.now() });
        return true;
      } else {
        setSaveStatus(isDirtyRef.current ? 'unsaved' : 'saved');
        return false;
      }
    } catch(err: any) {
      console.error("Save failed", err);
      if (!isAutoSave) {
        showToast({ type: 'error', message: "Could not save the file: " + (err.message || 'unknown error') });
      }
      setSaveStatus('unsaved');
      return false;
    }
  };

  const handleSaveAs = async (): Promise<boolean> => {
    setSaveStatus('saving');
    try {
      const path = await promptSaveAsDatabase(sessionPasswordRef.current);
      if (path) {
        isDirtyRef.current = false;
        try { localStorage.removeItem(OFF_UNSAVED_KEY); } catch {}
        setCurrentFilePath(path);
        setSaveStatus('saved');
        await db.settings.put({ key: 'currentFilePath', value: path, updated_at: Date.now() });
        await db.settings.put({ key: 'lastBackup', value: Date.now(), updated_at: Date.now() });
        return true;
      } else {
        setSaveStatus(isDirtyRef.current ? 'unsaved' : 'saved');
        return false;
      }
    } catch(err: any) {
      console.error("Save failed", err);
      showToast({ type: 'error', message: "Could not save the file: " + (err.message || 'unknown error') });
      setSaveStatus('unsaved');
      return false;
    }
  };

  const executeOpen = async () => {
    try {
      const path = await openDatabaseFromFile(sessionPassword);
      if (path) {
        isDirtyRef.current = false;
        try { localStorage.removeItem(OFF_UNSAVED_KEY); } catch {}
        setCurrentFilePath(path);
        await db.settings.put({ key: 'currentFilePath', value: path, updated_at: Date.now() });
        setSaveStatus('saved');
        const hashObj = await db.settings.get('appPasswordHash');
        if (!hashObj?.value) {
            setSessionPassword(null);
            setAuthStatus('authorized');
        } else {
            const saltObj = await db.settings.get('appPasswordSalt');
            if (saltObj?.value && sessionPassword) {
                const { hashPassword } = await import('./lib/crypto');
                const hash = await hashPassword(sessionPassword, saltObj.value as string);
                if (hash === hashObj.value) {
                    setAuthStatus('authorized');
                } else {
                    setAuthStatus('unauthorized');
                    setSessionPassword(null);
                }
            } else {
                setAuthStatus('unauthorized');
                setSessionPassword(null);
            }
        }
      }
    } catch(err: any) {
      console.error("Open failed", err);
      if ((err.message === 'FILE_ENCRYPTED' || err.message === 'VERIFICATION_FAILED') && err.path) {
          // Link it and jump to login screen
          setPendingFilePath(err.path);
          setAuthStatus('unauthorized');
      } else {
          showToast({ type: 'error', message: "Failed to open the file due to an error." });
      }
    }
  };

  const handleOpen = async () => {
    if (isDirtyRef.current || saveStatus === 'unsaved') {
      setShowUnsavedOpenConfirm(true);
      return;
    }
    await executeOpen();
  };

  const handleClearData = async () => {
    try {
      try { localStorage.removeItem(OFF_UNSAVED_KEY); } catch {}
      isDirtyRef.current = false;
      await Promise.all([
        db.transactions.clear(),
        db.accounts.clear(),
        db.categories.clear(),
        db.category_rules.clear(),
        db.account_types.clear(),
        db.settings.clear(),
        db.recurring_transactions.clear()
      ]);
      window.location.reload();
    } catch(err: any) {
      console.error("Clear data failed", err);
      showToast({ type: 'error', message: "Could not clear data: " + (err.message || 'unknown error') });
    }
  };

  React.useEffect(() => {
    if (view !== 'dashboard') {
      setNewTransactionIds([]);
      setShowBackToReport(false);
    }
  }, [view]);

  const accounts = useLiveQuery(() => db.accounts.toArray());
  const { homeCurrency, numberFormat, accentColor, darkMode, topBarColor, topBarTextColor, isLoaded: settingsLoaded } = useAppSettings();

  // Apply UI settings
  React.useEffect(() => {
    if (settingsLoaded) {
      document.documentElement.style.setProperty('--accent-color', accentColor);
      document.documentElement.style.setProperty('--top-bar-text-color', topBarTextColor);
      document.documentElement.style.setProperty('--top-bar-color', topBarColor);

      if (darkMode) {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
    }
  }, [settingsLoaded, accentColor, darkMode, topBarColor, topBarTextColor]);

  const selectedAccount = accounts?.find(a => a.id === selectedAccountId);

  const accountBalance =
    useLiveQuery(async () => {
      let sum = 0;
      if (selectedAccountId !== undefined) {
        await db.transactions.where('account_id').equals(selectedAccountId).each(t => {
          sum += t.amount;
        });
      } else {
        await db.transactions.each(t => {
          sum += t.amount;
        });
      }
      return sum;
    }, [selectedAccountId]) ?? 0;

  const handleSelectAccount = (id?: number) => {
    setSelectedAccountId(id);
    setShowBackToReport(false);
    setView('dashboard');
  };

  const [showOnboarding, setShowOnboarding] = useState(false);

  // Check if we need onboarding
  React.useEffect(() => {
    if (authStatus !== 'authorized') return;

    const checkOnboarding = async () => {
      const accountCount = await db.accounts.count();
      if (accountCount === 0) {
        setShowOnboarding(true);
      } else {
        // Process recurring transactions
        if (!hasProcessedRef.current) {
          hasProcessedRef.current = true;
          const ids = await processRecurringTransactions(true);
          if (ids.length > 0) {
            setNewTransactionIds(ids);
            setAddedRecurringCount(ids.length);
          }
        }
      }
    };
    checkOnboarding();
  }, [authStatus]);

  if (pendingCliConfirmPath) {
    const cliFileName = pendingCliConfirmPath.split(/[\\/]/).pop() || pendingCliConfirmPath;
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl max-w-md w-full p-6 border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 bg-amber-50 dark:bg-amber-900/20 text-amber-600 dark:text-amber-400 rounded-xl shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">Unsaved Local Changes</h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                You have unsaved local edits in IndexedDB. Opening <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">{cliFileName}</span> will overwrite your unsaved local data.
              </p>
            </div>
          </div>
          <div className="flex flex-col sm:flex-row justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={async () => {
                setPendingCliConfirmPath(null);
                const hashObj = await db.settings.get('appPasswordHash');
                setAuthStatus(hashObj?.value ? 'unauthorized' : 'authorized');
              }}
              className="px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors"
            >
              Keep Local Data
            </button>
            <button
              type="button"
              onClick={async () => {
                const targetPath = pendingCliConfirmPath;
                setPendingCliConfirmPath(null);
                try {
                  setCurrentFilePath(targetPath);
                  await db.settings.put({ key: 'currentFilePath', value: targetPath, updated_at: Date.now() });
                  await openDatabaseFromPath(targetPath, null);
                  try { localStorage.removeItem(OFF_UNSAVED_KEY); } catch {}
                  isDirtyRef.current = false;
                  setSaveStatus('saved');
                  const hashObj = await db.settings.get('appPasswordHash');
                  setAuthStatus(hashObj?.value ? 'unauthorized' : 'authorized');
                } catch (e: any) {
                  if (e.message === 'FILE_ENCRYPTED') {
                    setPendingFilePath(targetPath);
                    setAuthStatus('unauthorized');
                  } else {
                    showToast({ type: 'error', message: "Failed to open file: " + (e.message || 'unknown error') });
                    const hashObj = await db.settings.get('appPasswordHash');
                    setAuthStatus(hashObj?.value ? 'unauthorized' : 'authorized');
                  }
                }
              }}
              className="px-4 py-2 text-sm font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg transition-colors"
            >
              Overwrite & Open File
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (authStatus === 'checking') return null;

  if (authStatus === 'unauthorized') {
    return <LoginScreen 
      onLogin={(pwd) => {
        setSessionPassword(pwd);
        setAuthStatus('authorized');
      }} 
      currentFilePath={currentFilePath}
      pendingFilePath={pendingFilePath}
      onResetLocalData={handleClearData}
      onUnlockPending={async (pwd) => {
         if (!pendingFilePath) return;
         try {
             const path = await openDatabaseFromPath(pendingFilePath, pwd);
             isDirtyRef.current = false;
             try { localStorage.removeItem(OFF_UNSAVED_KEY); } catch {}
             setCurrentFilePath(path);
             await db.settings.put({ key: 'currentFilePath', value: path, updated_at: Date.now() });
             setSaveStatus('saved');
             
             const hashObj = await db.settings.get('appPasswordHash');
             if (!hashObj?.value) {
                 setSessionPassword(null);
                 setPendingFilePath(null);
                 setAuthStatus('authorized');
             } else {
                 const saltObj = await db.settings.get('appPasswordSalt');
                 if (saltObj?.value) {
                     const { hashPassword } = await import('./lib/crypto');
                     const hash = await hashPassword(pwd, saltObj.value as string);
                     if (hash !== hashObj.value) {
                         throw new Error('VERIFICATION_FAILED');
                     }
                 }
                 setSessionPassword(pwd);
                 setPendingFilePath(null);
                 setAuthStatus('authorized');
             }
         } catch (e) {
             throw e; // LoginScreen will catch and display error
         }
      }}
      onOpenFile={async (password, onStartLoading) => {
        try {
          const path = await pickDatabaseFile();
          if (!path) return;
          
          if (onStartLoading) onStartLoading();
          
          const openedPath = await openDatabaseFromPath(path, password);
          if (openedPath) {
            isDirtyRef.current = false;
            try { localStorage.removeItem(OFF_UNSAVED_KEY); } catch {}
            setCurrentFilePath(openedPath);
            await db.settings.put({ key: 'currentFilePath', value: openedPath, updated_at: Date.now() });
            setSaveStatus('saved');
            // Check auth again because the restored file might have a new password hash
            const hashObj = await db.settings.get('appPasswordHash');
            if (!hashObj?.value) {
                // if it has no password, let them right in
                setSessionPassword(null);
                setAuthStatus('authorized');
            } else {
                const saltObj = await db.settings.get('appPasswordSalt');
                if (saltObj?.value) {
                    const { hashPassword } = await import('./lib/crypto');
                    const hash = await hashPassword(password, saltObj.value as string);
                    if (hash === hashObj.value) {
                        setSessionPassword(password);
                        setAuthStatus('authorized');
                    } else {
                        setSessionPassword(null);
                        // The file successfully imported, but incorrect password entered. Let them to login screen
                        setAuthStatus('unauthorized');
                    }
                } else {
                    setSessionPassword(null);
                    setAuthStatus('unauthorized');
                }
            }
          }
        } catch(err: any) {
          console.error("Open failed", err);
          if ((err.message === 'FILE_ENCRYPTED' || err.message === 'VERIFICATION_FAILED') && err.path) {
              setPendingFilePath(err.path);
              setAuthStatus('unauthorized');
          } else {
              showToast({ type: 'error', message: "Failed to open the file due to an error." });
          }
        }
      }}
    />;
  }

  return (
    <div className="flex flex-col h-screen bg-slate-50 dark:bg-slate-950 font-sans text-slate-900 dark:text-slate-100 overflow-hidden transition-colors duration-300">
      <TopBar 
        selectedAccountId={selectedAccountId} 
        onSelectAccount={handleSelectAccount} 
        onSettingsClick={() => setView('settings')}
        onRecurringClick={() => setView('recurring')}
        onImportClick={() => setView('import')}
        onReportingClick={() => setView('reporting')}
        activeView={view}
      />
      
      <main className="flex-1 flex flex-col overflow-hidden relative">
        {showOnboarding && (
          <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl max-w-2xl w-full p-10 border border-slate-200 dark:border-slate-800 animate-fade-in">
              <div className="text-center mb-10 flex flex-col items-center">
                <img src="favicon.svg" alt="OneFileFinance Logo" className="w-20 h-20 mb-6 drop-shadow-md" />
                <h2 className="text-3xl font-bold text-slate-900 dark:text-slate-100 mb-3">Welcome to OneFileFinance</h2>
                <p className="text-slate-500 dark:text-slate-400 text-lg max-w-md mx-auto">How would you like to start your financial journey?</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <button
                  onClick={async () => {
                    await seedBlankData();
                    setShowOnboarding(false);
                  }}
                  className="group flex flex-col items-center text-center p-6 bg-slate-50 dark:bg-slate-800/50 hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded-xl border-2 border-slate-200 dark:border-slate-700 hover:border-blue-500 dark:hover:border-blue-500 transition-all duration-200"
                >
                  <div className="w-12 h-12 bg-white dark:bg-slate-800 rounded-full flex items-center justify-center mb-4 shadow-sm group-hover:scale-110 transition-transform">
                    <Check className="w-6 h-6 text-slate-400 group-hover:text-blue-500" />
                  </div>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 mb-2">Blank Slate</h3>
                  <p className="text-sm text-slate-500 dark:text-slate-400">Start fresh with just a few basic account types and essential categories.</p>
                </button>

                <button
                  onClick={async () => {
                    await seedSampleData();
                    setShowOnboarding(false);
                  }}
                  className="group flex flex-col items-center text-center p-6 bg-slate-50 dark:bg-slate-800/50 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 rounded-xl border-2 border-slate-200 dark:border-slate-700 hover:border-emerald-500 dark:hover:border-emerald-500 transition-all duration-200"
                >
                  <div className="w-12 h-12 bg-white dark:bg-slate-800 rounded-full flex items-center justify-center mb-4 shadow-sm group-hover:scale-110 transition-transform">
                    <PieChart className="w-6 h-6 text-slate-400 group-hover:text-emerald-500" />
                  </div>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 mb-2">Sample Data</h3>
                  <p className="text-sm text-slate-500 dark:text-slate-400">Load comprehensive sample data with 3 years of generated transactions.</p>
                </button>
              </div>

              {(window as any).__TAURI_INTERNALS__ && (
                <div className="mt-8 text-center border-t border-slate-200 dark:border-slate-800 pt-6">
                  <button
                    onClick={async () => {
                      try {
                        const path = await openDatabaseFromFile(sessionPassword);
                        if (path) {
                          isDirtyRef.current = false;
                          try { localStorage.removeItem(OFF_UNSAVED_KEY); } catch {}
                          setCurrentFilePath(path);
                          await db.settings.put({ key: 'currentFilePath', value: path, updated_at: Date.now() });
                          setSaveStatus('saved');
                          setShowOnboarding(false);
                          
                          const hashObj = await db.settings.get('appPasswordHash');
                          if (hashObj?.value) {
                              setAuthStatus('unauthorized');
                              setSessionPassword(null);
                          }
                        }
                      } catch (e: any) {
                          if (e.message === 'FILE_ENCRYPTED') {
                              setPendingFilePath(e.path);
                              setAuthStatus('unauthorized');
                              setShowOnboarding(false); // They will go to Login Screen and returning sets auth
                          } else {
                              console.error(e);
                              showToast({ type: 'error', message: "Error opening file: " + (e.message || 'unknown error') });
                          }
                      }
                    }}
                    className="text-sm text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 font-medium transition-colors inline-flex items-center gap-2"
                  >
                    <FolderOpen className="w-4 h-4" />
                    Open existing .fin file
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {view === 'dashboard' && (
          <div className="flex-1 overflow-hidden max-w-7xl mx-auto w-full">
            <TransactionTable 
              accountId={selectedAccountId} 
              homeCurrency={homeCurrency} 
              numberFormat={numberFormat}
              accountBalance={accountBalance}
              newTransactionIds={newTransactionIds}
              focusTransactionRequest={focusTransactionRequest}
              onBackToReport={
                showBackToReport
                  ? () => {
                      setShowBackToReport(false);
                      setView('reporting');
                    }
                  : undefined
              }
              onSyncBankClick={async () => {
                if (selectedAccountId) {
                  const account = await db.accounts.get(selectedAccountId);
                  if (account && account.eb_account_id) {
                    setIsSyncing(true);
                    try {
                      const { syncBankTransactions } = await import('./services/enableBankingService');
                      const ninetyDaysAgo = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
                      const txs = await db.transactions.where('account_id').equals(selectedAccountId).sortBy('date');
                      const validTxs = txs.filter(t => typeof t.date === 'string' && t.date.match(/^\d{4}-\d{2}-\d{2}/));
                      const dateFrom = validTxs.length > 0 ? validTxs[validTxs.length - 1].date.substring(0, 10) : ninetyDaysAgo;

                      const importedIds = await syncBankTransactions(selectedAccountId, account.eb_account_id, dateFrom, sessionPassword);
                      setNewTransactionIds(importedIds);
                      setImportedCount(importedIds.length);
                      setIsSyncing(false);
                      return;
                    } catch (err) {
                      console.error("Headless sync failed", err);
                      setIsSyncing(false);
                      // Fallback to Auth Flow
                    }
                  }
                }
                setView('banking-sync');
              }}
            />
          </div>
        )}

        {view === 'recurring' && (
          <div className="flex-1 overflow-y-auto p-8">
            <header className="max-w-7xl mx-auto mb-8 flex items-center justify-between">
              <div>
                <h2 className="text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">Recurring Transactions</h2>
              </div>
              <button 
                onClick={() => setView('dashboard')}
                className="px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 text-sm font-bold rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
              >
                Back to Transactions
              </button>
            </header>
            <div className="max-w-7xl mx-auto">
              <RecurringTransactionsTable />
            </div>
          </div>
        )}

        {view === 'settings' && (
          <div className="flex-1 overflow-y-auto">
            <header className="h-20 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-8 flex items-center justify-between shrink-0 sticky top-0 z-20 transition-colors duration-300">
              <div>
                <h2 className="text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">Settings</h2>
              </div>
              <button 
                onClick={() => setView('dashboard')}
                className="px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 text-sm font-bold rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
              >
                Back to Transactions
              </button>
            </header>
            <div className="max-w-7xl mx-auto">
              <SettingsView 
                currentFilePath={currentFilePath}
                sessionPassword={sessionPassword}
                onSessionPasswordChange={(pwd) => setSessionPassword(pwd)}
                onOpen={handleOpen}
                onSave={handleSave}
                onSaveAs={handleSaveAs}
                onClearData={handleClearData}
                initialTab={settingsTab}
              />
            </div>
          </div>
        )}

        {view === 'import' && (
          <ImportView 
            onBack={() => {
              setView('dashboard');
              setDraggedFile(null);
            }} 
            initialAccountId={selectedAccountId}
            initialFile={draggedFile}
            onImportComplete={(accountId, importedIds) => {
              setSelectedAccountId(accountId);
              setNewTransactionIds(importedIds);
              setImportedCount(importedIds.length);
              setDraggedFile(null);
              setView('dashboard');
            }}
          />
        )}

        {view === 'reporting' && (
          <div className="flex-1 overflow-y-auto">
            <ReportingView
              activeTab={reportTab}
              onActiveTabChange={setReportTab}
              categoryDetailsState={categoryDetailsState}
              onCategoryDetailsStateChange={setCategoryDetailsState}
              onTransactionClick={(tx) => {
                if (!tx.id) return;
                setSelectedAccountId(tx.account_id || undefined);
                setFocusTransactionRequest({ transactionId: tx.id, nonce: Date.now() });
                setShowBackToReport(true);
                setView('dashboard');
              }}
            />
          </div>
        )}
        {view === 'banking-sync' && (
          <EnableBankingSetup 
            accountId={selectedAccountId}
            onBack={() => setView('dashboard')} 
            onGoToSettings={() => {
              setSettingsTab('banking');
              setView('settings');
            }}
            sessionPassword={sessionPassword} 
            onImportComplete={(accId, importedIds) => {
              if (accId) setSelectedAccountId(accId);
              setNewTransactionIds(importedIds);
              setImportedCount(importedIds.length);
              setView('dashboard');
            }}
          />
        )}

        {showUnsavedOpenConfirm && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
            <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl max-w-md w-full p-6 border border-slate-200 dark:border-slate-800 space-y-4">
              <div className="flex items-start gap-3">
                <div className="p-2.5 bg-amber-50 dark:bg-amber-900/20 text-amber-600 dark:text-amber-400 rounded-xl shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">Unsaved Local Changes</h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                    You have unsaved changes in your local database. Opening a <span className="font-mono">.fin</span> file will overwrite your current data.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowUnsavedOpenConfirm(false)}
                  className="px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    setShowUnsavedOpenConfirm(false);
                    await executeOpen();
                  }}
                  className="px-4 py-2 text-sm font-bold text-rose-600 bg-rose-50 hover:bg-rose-100 dark:text-rose-400 dark:bg-rose-900/20 dark:hover:bg-rose-900/40 rounded-lg transition-colors"
                >
                  Discard &amp; Open
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    setShowUnsavedOpenConfirm(false);
                    const saved = currentFilePathRef.current ? await handleSave(false) : await handleSaveAs();
                    if (saved) {
                      await executeOpen();
                    }
                  }}
                  className="px-4 py-2 text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
                >
                  Save &amp; Open
                </button>
              </div>
            </div>
          </div>
        )}

        {showUnsavedCloseConfirm && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
            <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl max-w-md w-full p-6 border border-slate-200 dark:border-slate-800 space-y-4">
              <div className="flex items-start gap-3">
                <div className="p-2.5 bg-amber-50 dark:bg-amber-900/20 text-amber-600 dark:text-amber-400 rounded-xl shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">Unsaved Changes</h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                    You have unsaved changes. Do you want to save to your <span className="font-mono">.fin</span> file before closing?
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowUnsavedCloseConfirm(false)}
                  className="px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    setShowUnsavedCloseConfirm(false);
                    allowCloseRef.current = true;
                    isDirtyRef.current = false;
                    try { localStorage.removeItem(OFF_UNSAVED_KEY); } catch {}
                    try {
                      const { getCurrentWindow } = await import('@tauri-apps/api/window');
                      await getCurrentWindow().destroy();
                    } catch {
                      window.close();
                    }
                  }}
                  className="px-4 py-2 text-sm font-bold text-rose-600 bg-rose-50 hover:bg-rose-100 dark:text-rose-400 dark:bg-rose-900/20 dark:hover:bg-rose-900/40 rounded-lg transition-colors"
                >
                  Discard &amp; Close
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    setShowUnsavedCloseConfirm(false);
                    const saved = currentFilePathRef.current ? await handleSave(false) : await handleSaveAs();
                    if (saved) {
                      allowCloseRef.current = true;
                      try {
                        const { getCurrentWindow } = await import('@tauri-apps/api/window');
                        await getCurrentWindow().destroy();
                      } catch {
                        window.close();
                      }
                    }
                  }}
                  className="px-4 py-2 text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
                >
                  Save &amp; Close
                </button>
              </div>
            </div>
          </div>
        )}

        {isSyncing && (
          <div className="absolute inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm">
            <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xl p-8 flex flex-col items-center max-w-sm w-full mx-4 animate-in fade-in zoom-in duration-200">
              <div className="w-12 h-12 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mb-6"></div>
              <h3 className="text-xl font-bold text-slate-900 dark:text-slate-100 mb-2 text-center">Syncing Bank...</h3>
              <p className="text-slate-500 dark:text-slate-400 text-center text-sm">
                Fetching latest transactions securely in the background. Please wait.
              </p>
            </div>
          </div>
        )}
      </main>

      <StatusBar 
        currentFilePath={currentFilePath}
        saveStatus={saveStatus}
        onSave={handleSave}
        addedRecurringCount={addedRecurringCount}
        importedCount={importedCount}
      />
    </div>
  );
}
