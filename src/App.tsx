import React, { useState, useCallback } from 'react';
import { TopBar } from './components/TopBar';
import { TransactionTable } from './components/TransactionTable';
import { SettingsView } from './components/SettingsView';
import { RecurringTransactionsTable } from './components/RecurringTransactionsTable';
import { ImportView } from './components/ImportView';
import { DEFAULT_CATEGORY_DETAILS_STATE, ReportingView } from './components/ReportingView';
import type { CategoryDetailsViewState, ReportTabId } from './components/ReportingTabs';
import { EnableBankingSetup } from './components/EnableBankingSetup';
import { LoginScreen } from './components/LoginScreen';
import { ConfirmDialog } from './components/ConfirmDialog';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db';
import { PieChart, Check, FolderOpen } from 'lucide-react';
import { processRecurringTransactions } from './services/recurringService';
import { pickDatabaseFile, getCliArgs } from './lib/fileHandling';
import {
  clearUnsavedLocalFlag,
  hasUnsavedLocalFlag,
  isTauriEnv,
  openAndVerifyDatabase,
  resolveAuthFromDatabase,
} from './lib/databaseSession';
import { useFilePersistence } from './hooks/useFilePersistence';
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
  const [addedRecurringCount, setAddedRecurringCount] = useState(0);
  const [importedCount, setImportedCount] = useState(0);
  const [draggedFile, setDraggedFile] = useState<File | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const hasProcessedRef = React.useRef(false);

  const handleFileDropped = useCallback((file: File) => {
    setDraggedFile(file);
    setView('import');
  }, []);

  const handleRequestUnsavedClose = useCallback(() => {
    setShowUnsavedCloseConfirm(true);
  }, []);

  const {
    saveStatus,
    isDirtyRef,
    currentFilePathRef,
    markSavedState,
    markDirtyState,
    handleSave,
    handleSaveAs,
    closeWindowNow,
  } = useFilePersistence({
    currentFilePath,
    setCurrentFilePath,
    sessionPassword,
    showToast,
    onFileDropped: handleFileDropped,
    onRequestUnsavedClose: handleRequestUnsavedClose,
  });

  const openAndApplyDatabase = useCallback(
    async (targetPath: string, candidatePassword: string | null) => {
      const result = await openAndVerifyDatabase(targetPath, candidatePassword);
      markSavedState();
      setCurrentFilePath(result.path);
      setSessionPassword(result.sessionPassword);
      setAuthStatus(result.authStatus);
      return result;
    },
    [markSavedState]
  );

  React.useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const code = urlParams.get('code');
    const error = urlParams.get('error');
    if (code || error) {
      const bc = new BroadcastChannel('enablebanking-auth');
      bc.postMessage(code ? { code } : { error });
      if (isTauriEnv()) {
        import('@tauri-apps/api/window')
          .then(({ getCurrentWindow }) => getCurrentWindow().close())
          .catch(() => window.close());
      } else {
        window.close();
      }
      return;
    }

    const finalizeLocalAuth = async () => {
      const { authStatus: nextStatus } = await resolveAuthFromDatabase(null);
      setAuthStatus(nextStatus);
    };

    const openCliFile = async (cliPath: string) => {
      try {
        setCurrentFilePath(cliPath);
        await openAndApplyDatabase(cliPath, null);
        return true;
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : 'unknown error';
        if (msg === 'FILE_ENCRYPTED') {
          setPendingFilePath(cliPath);
          setAuthStatus('unauthorized');
          return true;
        }
        console.error('Failed to open file from CLI', e);
        showToast({ type: 'error', message: 'Failed to open file: ' + msg });
        return false;
      }
    };

    const checkAuth = async () => {
      let activePath: string | null = null;
      let loadFromCli = false;

      if (isTauriEnv()) {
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
        if (hasUnsavedLocalFlag()) {
          const [txCount, accCount] = await Promise.all([db.transactions.count(), db.accounts.count()]);
          if (txCount > 0 || accCount > 0) {
            const pathObj = await db.settings.get('currentFilePath');
            if (pathObj?.value) {
              setCurrentFilePath(pathObj.value);
            }
            markDirtyState();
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
  }, [markDirtyState, openAndApplyDatabase, showToast]);

  const executeOpen = async () => {
    try {
      const selectedPath = await pickDatabaseFile();
      if (!selectedPath) return;
      await openAndApplyDatabase(selectedPath, sessionPassword);
    } catch (err: unknown) {
      console.error('Open failed', err);
      const errObj = err as { message?: string; path?: string };
      if ((errObj.message === 'FILE_ENCRYPTED' || errObj.message === 'VERIFICATION_FAILED') && errObj.path) {
        setPendingFilePath(errObj.path);
        setAuthStatus('unauthorized');
      } else {
        showToast({ type: 'error', message: 'Failed to open the file due to an error.' });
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
      clearUnsavedLocalFlag();
      isDirtyRef.current = false;
      await Promise.all([
        db.transactions.clear(),
        db.accounts.clear(),
        db.categories.clear(),
        db.category_rules.clear(),
        db.account_types.clear(),
        db.settings.clear(),
        db.recurring_transactions.clear(),
      ]);
      window.location.reload();
    } catch (err: unknown) {
      console.error('Clear data failed', err);
      const msg = err instanceof Error ? err.message : 'unknown error';
      showToast({ type: 'error', message: 'Could not clear data: ' + msg });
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

  const balanceState = useLiveQuery(async () => {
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
    return { accountId: selectedAccountId, balance: sum };
  }, [selectedAccountId]);

  const accountBalance = balanceState?.balance ?? 0;
  const isAccountBalanceReady = balanceState !== undefined && balanceState.accountId === selectedAccountId;

  const handleSelectAccount = (id?: number) => {
    setSelectedAccountId(id);
    setShowBackToReport(false);
    setView('dashboard');
  };

  React.useEffect(() => {
    if (authStatus !== 'authorized') return;

    const checkOnboarding = async () => {
      const accountCount = await db.accounts.count();
      if (accountCount === 0) {
        setShowOnboarding(true);
      } else if (!hasProcessedRef.current) {
        hasProcessedRef.current = true;
        const ids = await processRecurringTransactions(true);
        if (ids.length > 0) {
          setNewTransactionIds(ids);
          setAddedRecurringCount(ids.length);
        }
      }
    };
    checkOnboarding();
  }, [authStatus]);

  const handleSyncBankClick = async () => {
    if (selectedAccountId !== undefined) {
      const account = await db.accounts.get(selectedAccountId);
      if (account?.eb_account_id) {
        setIsSyncing(true);
        try {
          const { syncAccountFromLatestTx } = await import('./services/enableBankingService');
          const importedIds = await syncAccountFromLatestTx(selectedAccountId, account.eb_account_id, sessionPassword);
          setNewTransactionIds(importedIds);
          setImportedCount(importedIds.length);
          setIsSyncing(false);
          return;
        } catch (err) {
          console.error('Headless sync failed', err);
          setIsSyncing(false);
        }
      }
      setView('banking-sync');
      return;
    }

    setIsSyncing(true);
    try {
      const { syncAllLinkedBanks } = await import('./services/enableBankingService');
      const result = await syncAllLinkedBanks(sessionPassword);
      setIsSyncing(false);

      if (result.syncedAccountCount === 0 && result.failedAccounts.length === 0) {
        showToast({
          type: 'info',
          message: 'No linked bank accounts found. Open an account and click Sync Bank to connect one.',
        });
        return;
      }

      if (result.importedIds.length > 0) {
        setNewTransactionIds(result.importedIds);
        setImportedCount(result.importedIds.length);
        showToast({
          type: 'success',
          message: `Synced ${result.syncedAccountCount} bank${result.syncedAccountCount === 1 ? '' : 's'}: imported ${result.importedIds.length} transaction${result.importedIds.length === 1 ? '' : 's'}.`,
        });
      } else if (result.syncedAccountCount > 0) {
        showToast({
          type: 'info',
          message: `Synced ${result.syncedAccountCount} linked bank${result.syncedAccountCount === 1 ? '' : 's'} — no new transactions.`,
          durationMs: 3500,
        });
      }

      if (result.failedAccounts.length > 0) {
        const failedNames = result.failedAccounts.map(f => f.accountName).join(', ');
        showToast({
          type: 'warning',
          message: `Re-authentication or sync failed for: ${failedNames}. Open the account to reconnect.`,
        });
      }
    } catch (err: unknown) {
      setIsSyncing(false);
      const msg = err instanceof Error ? err.message : 'unknown error';
      showToast({ type: 'error', message: 'Failed to sync linked banks: ' + msg });
    }
  };

  if (pendingCliConfirmPath) {
    const cliFileName = pendingCliConfirmPath.split(/[\\/]/).pop() || pendingCliConfirmPath;
    return (
      <ConfirmDialog
        isOpen
        fullScreen
        title="Unsaved Local Changes"
        description={
          <>
            You have unsaved local edits in IndexedDB. Opening{' '}
            <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">{cliFileName}</span> will overwrite your unsaved local data.
          </>
        }
        actions={[
          {
            label: 'Keep Local Data',
            variant: 'neutral',
            onClick: async () => {
              setPendingCliConfirmPath(null);
              const { authStatus: nextStatus } = await resolveAuthFromDatabase(null);
              setAuthStatus(nextStatus);
            },
          },
          {
            label: 'Overwrite & Open File',
            variant: 'danger-solid',
            onClick: async () => {
              const targetPath = pendingCliConfirmPath;
              setPendingCliConfirmPath(null);
              try {
                setCurrentFilePath(targetPath);
                await openAndApplyDatabase(targetPath, null);
              } catch (e: unknown) {
                const msg = e instanceof Error ? e.message : 'unknown error';
                if (msg === 'FILE_ENCRYPTED') {
                  setPendingFilePath(targetPath);
                  setAuthStatus('unauthorized');
                } else {
                  showToast({ type: 'error', message: 'Failed to open file: ' + msg });
                  const { authStatus: nextStatus } = await resolveAuthFromDatabase(null);
                  setAuthStatus(nextStatus);
                }
              }
            },
          },
        ]}
      />
    );
  }

  if (authStatus === 'checking') return null;

  if (authStatus === 'unauthorized') {
    return (
      <LoginScreen
        onLogin={(pwd) => {
          setSessionPassword(pwd);
          setAuthStatus('authorized');
        }}
        currentFilePath={currentFilePath}
        pendingFilePath={pendingFilePath}
        onResetLocalData={handleClearData}
        onUnlockPending={async (pwd) => {
          if (!pendingFilePath) return;
          const result = await openAndVerifyDatabase(pendingFilePath, pwd);
          markSavedState();
          setCurrentFilePath(result.path);
          if (result.authStatus === 'unauthorized') {
            throw new Error('VERIFICATION_FAILED');
          }
          setSessionPassword(result.sessionPassword);
          setPendingFilePath(null);
          setAuthStatus('authorized');
        }}
        onOpenFile={async (password, onStartLoading) => {
          try {
            const path = await pickDatabaseFile();
            if (!path) return;
            onStartLoading?.();
            await openAndApplyDatabase(path, password);
          } catch (err: unknown) {
            console.error('Open failed', err);
            const errObj = err as { message?: string; path?: string };
            if ((errObj.message === 'FILE_ENCRYPTED' || errObj.message === 'VERIFICATION_FAILED') && errObj.path) {
              setPendingFilePath(errObj.path);
              setAuthStatus('unauthorized');
            } else {
              showToast({ type: 'error', message: 'Failed to open the file due to an error.' });
            }
          }
        }}
      />
    );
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

              {isTauriEnv() && (
                <div className="mt-8 text-center border-t border-slate-200 dark:border-slate-800 pt-6">
                  <button
                    onClick={async () => {
                      try {
                        const path = await pickDatabaseFile();
                        if (path) {
                          await openAndApplyDatabase(path, sessionPassword);
                          setShowOnboarding(false);
                        }
                      } catch (e: unknown) {
                        const errObj = e as { message?: string; path?: string };
                        if (errObj.message === 'FILE_ENCRYPTED' && errObj.path) {
                          setPendingFilePath(errObj.path);
                          setAuthStatus('unauthorized');
                          setShowOnboarding(false);
                        } else {
                          console.error(e);
                          showToast({ type: 'error', message: 'Error opening file: ' + (errObj.message || 'unknown error') });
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
              isAccountBalanceReady={isAccountBalanceReady}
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
              onSyncBankClick={handleSyncBankClick}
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

        <ConfirmDialog
          isOpen={showUnsavedOpenConfirm}
          title="Unsaved Local Changes"
          description={
            <>
              You have unsaved changes in your local database. Opening a <span className="font-mono">.fin</span> file will overwrite your current data.
            </>
          }
          actions={[
            { label: 'Cancel', variant: 'neutral', onClick: () => setShowUnsavedOpenConfirm(false) },
            {
              label: 'Discard & Open',
              variant: 'danger-soft',
              onClick: async () => {
                setShowUnsavedOpenConfirm(false);
                await executeOpen();
              },
            },
            {
              label: 'Save & Open',
              variant: 'primary',
              onClick: async () => {
                setShowUnsavedOpenConfirm(false);
                const saved = currentFilePathRef.current ? await handleSave(false) : await handleSaveAs();
                if (saved) await executeOpen();
              },
            },
          ]}
        />

        <ConfirmDialog
          isOpen={showUnsavedCloseConfirm}
          title="Unsaved Changes"
          description={
            <>
              You have unsaved changes. Do you want to save to your <span className="font-mono">.fin</span> file before closing?
            </>
          }
          actions={[
            { label: 'Cancel', variant: 'neutral', onClick: () => setShowUnsavedCloseConfirm(false) },
            {
              label: 'Discard & Close',
              variant: 'danger-soft',
              onClick: async () => {
                setShowUnsavedCloseConfirm(false);
                markSavedState();
                await closeWindowNow();
              },
            },
            {
              label: 'Save & Close',
              variant: 'primary',
              onClick: async () => {
                setShowUnsavedCloseConfirm(false);
                const saved = currentFilePathRef.current ? await handleSave(false) : await handleSaveAs();
                if (saved) await closeWindowNow();
              },
            },
          ]}
        />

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
