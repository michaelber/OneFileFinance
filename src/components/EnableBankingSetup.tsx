import React, { useState, useEffect, useMemo, useRef } from 'react';
import { getASPSPs, startAuthFlow, syncAccountFromLatestTx, type ASPSP } from '../services/enableBankingService';
import { Landmark, ArrowLeft, Loader2, AlertCircle, Check, Search, ChevronDown, RefreshCw } from 'lucide-react';
import { db, type Account } from '../db';

interface EnableBankingSetupProps {
  onBack: () => void;
  onGoToSettings: () => void;
  sessionPassword?: string | null;
  onImportComplete?: (accountId: number | undefined, importedIds: number[]) => void;
}

export function EnableBankingSetup({ onBack, onGoToSettings, sessionPassword, accountId, onImportComplete }: EnableBankingSetupProps & { accountId?: number | null }) {
  const [aspsps, setAspsps] = useState<ASPSP[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  const [account, setAccount] = useState<Account | null>(null);
  const [isReauth, setIsReauth] = useState(false);
  const [showBankPicker, setShowBankPicker] = useState(false);

  const [selectedAspsp, setSelectedAspsp] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState('');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [waitingForAuth, setWaitingForAuth] = useState(false);
  const [pendingBankAccounts, setPendingBankAccounts] = useState<{ aspsp: ASPSP; accounts: any[]; validUntil?: string } | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const cleanupAuthRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      cleanupAuthRef.current?.();
      cleanupAuthRef.current = null;
    };
  }, []);

  useEffect(() => {
    async function loadAccount() {
      if (accountId) {
        const acc = await db.accounts.get(accountId);
        if (acc) {
          setAccount(acc);
          if (acc.eb_account_id) {
            setIsReauth(true);
          }
          if (acc.eb_aspsp_name) {
            setSelectedAspsp(acc.eb_aspsp_name);
          }
        }
      }
    }
    loadAccount();
  }, [accountId]);
  
  const groupedASPSPs = useMemo(() => {
    const filtered = aspsps.filter(a => 
      a.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
      a.country.toLowerCase().includes(searchTerm.toLowerCase())
    );
    
    const groups: Record<string, ASPSP[]> = {};
    for (const bank of filtered) {
      if (!groups[bank.country]) groups[bank.country] = [];
      groups[bank.country].push(bank);
    }
    
    return Object.keys(groups).sort().map(country => ({
      country,
      banks: groups[country]
    }));
  }, [aspsps, searchTerm]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    async function loadASPSPs() {
      try {
        setLoading(true);
        const res = await getASPSPs(sessionPassword);
        setAspsps(res.aspsps || []);
      } catch (err: any) {
        setError(err.message || 'Failed to load banks');
      } finally {
        setLoading(false);
      }
    }
    loadASPSPs();
  }, [sessionPassword]);

  // If the bank is not explicitly saved on account, try to auto-match using account name
  useEffect(() => {
    if (account && !selectedAspsp && aspsps.length > 0) {
      if (account.eb_aspsp_name) {
        setSelectedAspsp(account.eb_aspsp_name);
      } else if (account.eb_account_id) {
        const accName = account.name.trim().toLowerCase();
        const matched = aspsps.find(a => {
          const bankName = a.name.trim().toLowerCase();
          return accName.includes(bankName) || bankName.includes(accName);
        });
        if (matched) {
          setSelectedAspsp(matched.name);
        }
      }
    }
  }, [account, aspsps, selectedAspsp]);

  const linkAndSyncBankAccount = async (aspsp: ASPSP, ba: any, consentValidUntil?: string) => {
    try {
      setLoading(true);
      setError(null);
      let importedIds: number[] = [];

      if (accountId) {
        await db.accounts.update(accountId, {
          eb_account_id: ba.uid,
          eb_aspsp_name: aspsp.name,
          eb_aspsp_country: aspsp.country,
          eb_consent_valid_until: consentValidUntil,
          updated_at: Date.now()
        });

        importedIds = await syncAccountFromLatestTx(accountId, ba.uid, sessionPassword);
      }

      if (onImportComplete) {
        onImportComplete(accountId ? accountId : undefined, importedIds);
      } else {
        onBack();
      }
    } catch (e: any) {
      setError(e.message || 'Failed to sync bank transactions');
      setLoading(false);
    }
  };

  const handleCancelAuth = () => {
    cleanupAuthRef.current?.();
    cleanupAuthRef.current = null;
    setWaitingForAuth(false);
    setLoading(false);
  };

  const handleStartAuth = async () => {
    if (!selectedAspsp) return;
    try {
      setLoading(true);
      setError(null);
      setPendingBankAccounts(null);

      const aspsp = aspsps.find(a => a.name === selectedAspsp);
      if (!aspsp) {
        setLoading(false);
        return;
      }

      const { getApplicationDetails, createSession } = await import('../services/enableBankingService');
      const appDetails = await getApplicationDetails(sessionPassword);
      const redirectUrl = appDetails.redirect_urls[0];

      if (!redirectUrl) {
        throw new Error('No redirect URL configured in EnableBanking portal');
      }

      const { url } = await startAuthFlow(aspsp.name, aspsp.country, redirectUrl, sessionPassword, aspsp.maximum_consent_validity);

      const handleAuthResult = async (code?: string | null, errParam?: string | null) => {
        cleanupAuthRef.current?.();
        cleanupAuthRef.current = null;
        setWaitingForAuth(false);

        if (errParam) {
          setError(`Authentication error: ${errParam}`);
          setLoading(false);
          return;
        }

        if (!code) {
          setError('No authorization code received.');
          setLoading(false);
          return;
        }

        try {
          const sessionData = await createSession(code, sessionPassword);
          const bankAccounts = sessionData.accounts || [];
          const defaultValiditySeconds = aspsp.maximum_consent_validity ?? 90 * 24 * 60 * 60;
          const consentValidUntil: string =
            sessionData.access?.valid_until ||
            new Date(Date.now() + defaultValiditySeconds * 1000).toISOString();

          if (bankAccounts.length === 0) {
            setError('No linked accounts returned by the bank. Please make sure you have linked at least one account in the EnableBanking portal (enablebanking.com) before connecting.');
            setLoading(false);
            return;
          }

          if (accountId && bankAccounts.length > 1) {
            setPendingBankAccounts({ aspsp, accounts: bankAccounts, validUntil: consentValidUntil });
            setLoading(false);
            return;
          }

          await linkAndSyncBankAccount(aspsp, bankAccounts[0], consentValidUntil);
        } catch (e: any) {
          setError(e.message || 'Failed to exchange code for session');
          setLoading(false);
        }
      };

      cleanupAuthRef.current?.();

      if (!(window as any).__TAURI_INTERNALS__) {
        const bc = new BroadcastChannel('enablebanking-auth');
        bc.onmessage = (event) => {
          const { code, error: errParam } = event.data || {};
          handleAuthResult(code, errParam);
        };
        cleanupAuthRef.current = () => bc.close();
        setWaitingForAuth(true);
        window.open(url, '_blank', 'width=800,height=800');
      } else {
        const { invoke } = await import('@tauri-apps/api/core');
        const { listen } = await import('@tauri-apps/api/event');

        const unlistenRedirect = await listen<string>('enablebanking-redirect', async (event) => {
          try {
            const urlObj = new URL(event.payload);
            await handleAuthResult(urlObj.searchParams.get('code'), urlObj.searchParams.get('error'));
          } catch (e: any) {
            setError(e.message || 'Invalid redirect URL');
            setWaitingForAuth(false);
            setLoading(false);
          }
        });

        cleanupAuthRef.current = () => {
          unlistenRedirect();
        };

        setWaitingForAuth(true);
        await invoke('open_auth_window', { url });
      }
    } catch (err: any) {
      cleanupAuthRef.current?.();
      cleanupAuthRef.current = null;
      setWaitingForAuth(false);
      setError(err.message || 'Failed to start auth flow');
      setLoading(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-8">
      <header className="max-w-3xl mx-auto mb-8 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 rounded-lg">
            <Landmark className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
              {isReauth ? 'Re-authenticate Bank Account' : 'Connect Bank Account'}
            </h2>
            <p className="text-slate-500 dark:text-slate-400">
              {isReauth
                ? `Renew bank authorization for ${account?.name || 'this account'}.`
                : 'Securely link your bank to import transactions.'}
            </p>
          </div>
        </div>
        <button 
          onClick={onBack}
          className="flex items-center gap-2 px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 text-sm font-bold rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>
      </header>

      <div className="max-w-3xl mx-auto bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 shadow-sm">
        {loading && aspsps.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12">
            <Loader2 className="w-8 h-8 text-blue-500 animate-spin mb-4" />
            <p className="text-slate-500 dark:text-slate-400 font-medium">Connecting to EnableBanking...</p>
          </div>
        ) : waitingForAuth ? (
          <div className="flex flex-col items-center justify-center py-12 space-y-4 text-center">
            <Loader2 className="w-8 h-8 text-blue-500 animate-spin" />
            <div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">Waiting for Bank Authorization</h3>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                Complete the sign-in in the bank authorization window to continue.
              </p>
            </div>
            <button
              type="button"
              onClick={handleCancelAuth}
              className="px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-sm font-semibold rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
            >
              Cancel
            </button>
          </div>
        ) : pendingBankAccounts ? (
          <div className="space-y-4">
            <div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">Select Bank Account to Link</h3>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                Multiple accounts were authorized at {pendingBankAccounts.aspsp.name}. Choose which one corresponds to <strong>{account?.name || 'this account'}</strong>:
              </p>
            </div>
            <div className="space-y-2">
              {pendingBankAccounts.accounts.map((ba: any) => {
                const iban = ba.account_id?.iban || ba.iban || '';
                const label = ba.name || ba.product || iban || ba.uid;
                return (
                  <button
                    key={ba.uid}
                    type="button"
                    disabled={loading}
                    onClick={() => linkAndSyncBankAccount(pendingBankAccounts.aspsp, ba, pendingBankAccounts.validUntil)}
                    className="w-full p-4 text-left bg-slate-50 dark:bg-slate-800/60 hover:bg-blue-50 dark:hover:bg-blue-900/20 border border-slate-200 dark:border-slate-700 hover:border-blue-500 rounded-xl transition-all flex items-center justify-between"
                  >
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100 text-sm">{label}</div>
                      {iban && <div className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5">{iban}</div>}
                    </div>
                    <span className="text-xs font-bold text-blue-600 dark:text-blue-400">Link &amp; Sync</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : error ? (
          <div className="p-6 bg-rose-50 dark:bg-rose-900/20 border border-rose-100 dark:border-rose-900/50 rounded-xl text-center">
            <AlertCircle className="w-10 h-10 text-rose-500 mx-auto mb-3" />
            <h3 className="text-lg font-bold text-rose-900 dark:text-rose-100 mb-1">Connection Failed</h3>
            <p className="text-sm text-rose-700 dark:text-rose-300 mb-4">{error}</p>
            <button 
              onClick={onGoToSettings}
              className="px-4 py-2 bg-white dark:bg-slate-800 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-sm font-bold rounded-lg hover:bg-rose-50 dark:hover:bg-rose-900/40 transition-colors"
            >
              Check Settings
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            {isReauth && (
              <div className="p-4 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/50 rounded-xl flex items-start gap-3">
                <RefreshCw className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="text-sm">
                  <h4 className="font-semibold text-amber-900 dark:text-amber-200">Re-authentication Required</h4>
                  <p className="text-amber-700 dark:text-amber-300 mt-0.5">
                    Your banking session for <strong>{account?.name || 'this account'}</strong> has expired. European banking regulations (PSD2) require renewing your authorization periodically to continue syncing transactions securely.
                  </p>
                </div>
              </div>
            )}

            {isReauth && selectedAspsp && !showBankPicker ? (
              <div className="space-y-6">
                <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl p-5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-lg bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold">
                        <Landmark className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Linked Bank</div>
                        <div className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                          {selectedAspsp}
                          {aspsps.find(a => a.name === selectedAspsp)?.country && (
                            <span className="text-xs font-normal text-slate-500 dark:text-slate-400 uppercase px-2 py-0.5 bg-slate-200 dark:bg-slate-700 rounded">
                              {aspsps.find(a => a.name === selectedAspsp)?.country}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowBankPicker(true)}
                      className="text-xs text-blue-600 dark:text-blue-400 hover:underline font-semibold"
                    >
                      Change Bank
                    </button>
                  </div>
                </div>

                <button
                  onClick={handleStartAuth}
                  disabled={loading}
                  className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg transition-colors disabled:opacity-50 shadow-sm"
                >
                  {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <RefreshCw className="w-5 h-5" />}
                  Re-authenticate with {selectedAspsp}
                </button>
              </div>
            ) : (
              <div className="space-y-6">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300">
                      Select your Bank
                    </label>
                    {isReauth && selectedAspsp && (
                      <button
                        type="button"
                        onClick={() => setShowBankPicker(false)}
                        className="text-xs text-slate-500 dark:text-slate-400 hover:underline"
                      >
                        Cancel (keep {selectedAspsp})
                      </button>
                    )}
                  </div>
                  <div className="relative" ref={dropdownRef}>
                    <div 
                      className="w-full flex items-center justify-between px-4 py-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-medium cursor-pointer"
                      onClick={() => setIsDropdownOpen(!isDropdownOpen)}
                    >
                      <span className={selectedAspsp ? "text-slate-900 dark:text-white" : "text-slate-500"}>
                        {selectedAspsp ? aspsps.find(a => a.name === selectedAspsp)?.name || selectedAspsp : "-- Select a Bank --"}
                      </span>
                      <ChevronDown className="w-4 h-4 text-slate-400" />
                    </div>
                    
                    {isDropdownOpen && (
                      <div className="absolute z-10 w-full mt-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg overflow-hidden flex flex-col max-h-[400px]">
                        <div className="p-3 border-b border-slate-100 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50">
                          <div className="relative">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                            <input
                              autoFocus
                              type="text"
                              placeholder="Search banks by name or country..."
                              value={searchTerm}
                              onChange={e => setSearchTerm(e.target.value)}
                              className="w-full pl-9 pr-4 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:text-white"
                            />
                          </div>
                        </div>
                        <div className="overflow-y-auto flex-1 p-2 space-y-4">
                          {groupedASPSPs.length === 0 ? (
                            <div className="p-4 text-center text-sm text-slate-500">No banks found.</div>
                          ) : (
                            groupedASPSPs.map(group => (
                              <div key={group.country} className="space-y-1">
                                <div className="px-3 py-1.5 text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider sticky top-0 bg-white/90 dark:bg-slate-800/90 backdrop-blur-sm z-10 rounded">
                                  {group.country}
                                </div>
                                {group.banks.map(bank => (
                                  <div
                                    key={`${bank.name}-${bank.country}`}
                                    onClick={() => {
                                      setSelectedAspsp(bank.name);
                                      setIsDropdownOpen(false);
                                      setSearchTerm('');
                                    }}
                                    className={`px-4 py-2.5 text-sm cursor-pointer rounded-lg flex items-center justify-between transition-colors ${
                                      selectedAspsp === bank.name 
                                        ? 'bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 font-medium' 
                                        : 'hover:bg-slate-50 dark:hover:bg-slate-700/50 text-slate-700 dark:text-slate-300'
                                    }`}
                                  >
                                    {bank.name}
                                    {selectedAspsp === bank.name && <Check className="w-4 h-4" />}
                                  </div>
                                ))}
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
                
                <button
                  onClick={handleStartAuth}
                  disabled={!selectedAspsp || loading}
                  className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg transition-colors disabled:opacity-50"
                >
                  {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Landmark className="w-5 h-5" />}
                  {isReauth ? `Re-authenticate with ${selectedAspsp || 'Bank'}` : `Connect ${selectedAspsp || 'Bank'}`}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
