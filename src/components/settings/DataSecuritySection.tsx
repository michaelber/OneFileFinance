import React, { useState, useRef, useMemo } from 'react';
import { format } from 'date-fns';
import { Download, Upload, Trash2, Check, Lock, AlertCircle, Settings } from 'lucide-react';
import { db, type Setting } from '../../db';
import { cn } from '../../lib/utils';
import { hashPassword, generateSaltHex, encryptData, decryptData } from '../../lib/crypto';
import { generateExportData, processImportData } from '../../lib/backup';
import { saveDatabaseToFile } from '../../lib/fileHandling';
import { useToast } from '../Toast';

interface DataSecuritySectionProps {
  settings?: Setting[];
  updateSetting: (key: string, value: unknown) => Promise<void>;
  currentFilePath?: string | null;
  sessionPassword?: string | null;
  onSessionPasswordChange?: (password: string | null) => void;
  onOpen?: () => void;
  onSave?: () => void;
  onSaveAs?: () => void;
  onClearData?: () => void;
}

export function DataSecuritySection({
  settings,
  updateSetting,
  currentFilePath,
  sessionPassword,
  onSessionPasswordChange,
  onOpen,
  onSave,
  onSaveAs,
  onClearData,
}: DataSecuritySectionProps) {
  const { showToast } = useToast();
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [securitySuccessMessage, setSecuritySuccessMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [isConfirmingRestore, setIsConfirmingRestore] = useState(false);
  const [restoreNeedsPassword, setRestoreNeedsPassword] = useState(false);
  const [restorePassword, setRestorePassword] = useState('');
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [isConfirmingClear, setIsConfirmingClear] = useState(false);
  const [assocSuccess, setAssocSuccess] = useState<string | null>(null);
  const [assocError, setAssocError] = useState<string | null>(null);
  const [showPasswordSetup, setShowPasswordSetup] = useState(false);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const restoreFileRef = useRef<File | null>(null);

  const hasPassword = useMemo(() => !!settings?.find(s => s.key === 'appPasswordHash')?.value, [settings]);
  const isEncryptionEnabled = !!settings?.find(s => s.key === 'fileEncryptionEnabled')?.value;

  const handleBackup = async () => {
    try {
      let finalString = await generateExportData();

      if (isEncryptionEnabled && sessionPassword) {
        finalString = await encryptData(finalString, sessionPassword);
      }

      const fileName = `onefilefinance-backup-${format(new Date(), 'yyyy-MM-dd')}.fin`;

      if ('showSaveFilePicker' in window) {
        try {
          const picker = (window as unknown as {
            showSaveFilePicker: (opts: unknown) => Promise<{
              name: string;
              createWritable: () => Promise<{ write: (data: string) => Promise<void>; close: () => Promise<void> }>;
            }>;
          }).showSaveFilePicker;
          const handle = await picker({
            suggestedName: fileName,
            types: [
              {
                description: 'OneFileFinance Data',
                accept: { 'application/octet-stream': ['.fin'] },
              },
            ],
          });
          const writable = await handle.createWritable();
          await writable.write(finalString);
          await writable.close();
          await updateSetting('lastBackup', Date.now());
          setSuccessMessage(`Backup exported successfully to ${handle.name}`);
          setTimeout(() => setSuccessMessage(null), 5000);
          return;
        } catch (err: unknown) {
          if (err instanceof Error && err.name === 'AbortError') return;
        }
      }

      const blob = new Blob([finalString], { type: 'application/octet-stream' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);

      await updateSetting('lastBackup', Date.now());
      setSuccessMessage('Backup exported successfully to your Downloads folder');
      setTimeout(() => setSuccessMessage(null), 5000);
    } catch (err) {
      console.error('Backup failed:', err);
      setError('Failed to export backup');
    }
  };

  const handleSetPassword = async () => {
    if (newPassword !== confirmPassword) {
      setError("Passwords don't match");
      return;
    }
    if (newPassword.length < 1) {
      setError('Password cannot be empty');
      return;
    }

    try {
      const salt = generateSaltHex();
      const hash = await hashPassword(newPassword, salt);

      await db.settings.put({ key: 'appPasswordHash', value: hash, updated_at: Date.now() });
      await db.settings.put({ key: 'appPasswordSalt', value: salt, updated_at: Date.now() });

      const pkObj = await db.settings.get('enableBanking_privateKey');
      if (pkObj?.value && typeof pkObj.value === 'string' && !pkObj.value.startsWith('OFF_ENC::')) {
        const encryptedKey = await encryptData(pkObj.value, newPassword);
        await db.settings.put({ key: 'enableBanking_privateKey', value: encryptedKey, updated_at: Date.now() });
      }

      onSessionPasswordChange?.(newPassword);

      try {
        const activePath = settings?.find(s => s.key === 'currentFilePath')?.value;
        if (activePath && (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__) {
          await saveDatabaseToFile(String(activePath), newPassword);
        }
      } catch (e) {
        console.error('Save after password change failed', e);
      }

      setSecuritySuccessMessage('Password successfully set');
      setShowPasswordSetup(false);
      setNewPassword('');
      setConfirmPassword('');
      setError(null);
      setTimeout(() => setSecuritySuccessMessage(null), 5000);
    } catch (err) {
      console.error(err);
      setError('Failed to configure password');
    }
  };

  const handleChangePassword = async () => {
    if (!currentPassword) {
      setError('Please enter your current password');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("New passwords don't match");
      return;
    }
    if (newPassword.length < 1) {
      setError('New password cannot be empty');
      return;
    }

    try {
      const hashObj = await db.settings.get('appPasswordHash');
      const saltObj = await db.settings.get('appPasswordSalt');
      if (!hashObj?.value || !saltObj?.value) {
        setError('No existing password found');
        return;
      }

      const currentHash = await hashPassword(currentPassword, String(saltObj.value));
      if (currentHash !== hashObj.value) {
        setError('Current password is incorrect');
        return;
      }

      const pkObj = await db.settings.get('enableBanking_privateKey');
      if (pkObj?.value && typeof pkObj.value === 'string') {
        if (pkObj.value.startsWith('OFF_ENC::')) {
          const decryptedKey = await decryptData(pkObj.value, currentPassword);
          const reEncryptedKey = await encryptData(decryptedKey, newPassword);
          await db.settings.put({ key: 'enableBanking_privateKey', value: reEncryptedKey, updated_at: Date.now() });
        } else {
          const encryptedKey = await encryptData(pkObj.value, newPassword);
          await db.settings.put({ key: 'enableBanking_privateKey', value: encryptedKey, updated_at: Date.now() });
        }
      }

      const newSalt = generateSaltHex();
      const newHash = await hashPassword(newPassword, newSalt);
      await db.settings.put({ key: 'appPasswordHash', value: newHash, updated_at: Date.now() });
      await db.settings.put({ key: 'appPasswordSalt', value: newSalt, updated_at: Date.now() });

      onSessionPasswordChange?.(newPassword);

      try {
        const activePath = settings?.find(s => s.key === 'currentFilePath')?.value;
        if (activePath && (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__) {
          await saveDatabaseToFile(String(activePath), newPassword);
        }
      } catch (e) {
        console.error('Save after password change failed', e);
        showToast({ type: 'warning', message: 'Password changed locally, but saving the linked .fin file failed.' });
      }

      setSecuritySuccessMessage('Password successfully changed');
      setShowChangePassword(false);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setError(null);
      setTimeout(() => setSecuritySuccessMessage(null), 5000);
    } catch (err) {
      console.error(err);
      setError('Failed to change password');
    }
  };

  const handleRemovePassword = async () => {
    const pkObj = await db.settings.get('enableBanking_privateKey');
    if (pkObj?.value && typeof pkObj.value === 'string' && pkObj.value.startsWith('OFF_ENC::')) {
      if (sessionPassword) {
        try {
          const decryptedKey = await decryptData(pkObj.value, sessionPassword);
          await db.settings.put({ key: 'enableBanking_privateKey', value: decryptedKey, updated_at: Date.now() });
        } catch (err) {
          console.error('Failed to decrypt EnableBanking private key while removing password', err);
          setError('Could not decrypt stored banking private key with current session password.');
          return;
        }
      }
    }

    await db.settings.delete('appPasswordHash');
    await db.settings.delete('appPasswordSalt');
    await db.settings.put({ key: 'fileEncryptionEnabled', value: false, updated_at: Date.now() });
    onSessionPasswordChange?.(null);

    try {
      const activePath = settings?.find(s => s.key === 'currentFilePath')?.value;
      if (activePath && (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__) {
        await saveDatabaseToFile(String(activePath), null);
      }
    } catch (e) {
      console.error('Save after password removal failed', e);
    }

    setShowChangePassword(false);
    setSecuritySuccessMessage('Password protection removed');
    setTimeout(() => setSecuritySuccessMessage(null), 5000);
  };

  const handleRestore = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setRestoreError(null);
    setRestorePassword('');
    restoreFileRef.current = file;

    const previewText = await file.text();
    setRestoreNeedsPassword(previewText.trim().startsWith('OFF_ENC::'));
    setIsConfirmingRestore(true);
  };

  const executeRestore = async () => {
    const file = restoreFileRef.current;
    if (!file) return;

    try {
      setRestoreError(null);
      let text = (await file.text()).trim();
      if (text.charCodeAt(0) === 0xfeff) {
        text = text.slice(1);
      }

      if (text.startsWith('OFF_ENC::')) {
        const pwdToUse = restorePassword || sessionPassword;
        if (!pwdToUse) {
          setRestoreNeedsPassword(true);
          setRestoreError('Please enter the password for this encrypted backup file.');
          return;
        }
        try {
          text = await decryptData(text, pwdToUse);
        } catch {
          setRestoreNeedsPassword(true);
          setRestoreError('Incorrect password for this backup file.');
          return;
        }
      }

      await processImportData(text);
      try {
        localStorage.removeItem('onefilefinance_unsaved_local');
      } catch {
        // Ignore storage unavailability
      }
      setIsConfirmingRestore(false);
      setRestoreNeedsPassword(false);
      setRestorePassword('');
      window.location.reload();
    } catch (err) {
      console.error(err);
      setRestoreError('Failed to restore data. Invalid file format.');
    }
  };

  const isTauri = Boolean((window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__);

  return (
    <section className="animate-fade-in max-w-2xl">
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 shadow-sm">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 rounded-lg">
              <Download className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">Data Management</h3>
              <p className="text-sm text-slate-500 dark:text-slate-400">Backup and restore your local financial data</p>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            OneFileFinance stores all your data locally in your browser&apos;s IndexedDB. This ensures your privacy and works offline. However, clearing your browser data may delete your records. We recommend regular backups into a OneFileFinance (.fin) file.
          </p>
          <div className="flex items-center text-sm">
            <span className="text-slate-500 dark:text-slate-400 font-medium mr-2">Last Saved:</span>
            <span className="font-mono text-slate-700 dark:text-slate-300">
              {settings?.find(s => s.key === 'lastBackup')?.value
                ? format(new Date(settings.find(s => s.key === 'lastBackup')?.value as number), 'MMM d, yyyy h:mm a')
                : 'Never'}
            </span>
          </div>
          <div className="flex gap-3 mt-4">
            {isTauri ? (
              <div className="w-full space-y-4">
                <div className="flex items-center p-3 bg-slate-50 dark:bg-slate-800/50 rounded-lg border border-slate-200 dark:border-slate-700/50">
                  <span className="text-sm text-slate-500 mr-2">Current File:</span>
                  <span className="text-sm font-mono text-slate-900 dark:text-slate-100 truncate flex-1">
                    {currentFilePath || 'Unsaved'}
                  </span>
                </div>
                <div className="flex gap-3">
                  <button
                    onClick={onOpen}
                    className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-sm font-bold rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors shadow-sm"
                  >
                    <Upload className="w-4 h-4" />
                    Open
                  </button>
                  <button
                    onClick={onSave}
                    className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-accent text-white text-sm font-bold rounded-lg hover:opacity-90 transition-opacity shadow-sm"
                  >
                    <Download className="w-4 h-4" />
                    Save
                  </button>
                  <button
                    onClick={onSaveAs}
                    className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-sm font-bold rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors shadow-sm"
                  >
                    <Download className="w-4 h-4" />
                    Save As
                  </button>
                  <button
                    onClick={() => setIsConfirmingClear(true)}
                    className="px-4 py-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50 dark:hover:bg-rose-900/20 transition-colors rounded-lg flex-shrink-0"
                    title="Clear All Data"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ) : (
              <>
                <button
                  onClick={handleBackup}
                  className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-accent text-white text-sm font-bold rounded-lg hover:opacity-90 transition-opacity shadow-sm"
                >
                  <Download className="w-4 h-4" />
                  Export Backup
                </button>
                <label className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-sm font-bold rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer shadow-sm">
                  <Upload className="w-4 h-4" />
                  Import Data
                  <input type="file" accept=".fin,.json" className="hidden" onChange={handleRestore} />
                </label>
                <button
                  onClick={() => setIsConfirmingClear(true)}
                  className="px-4 py-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50 dark:hover:bg-rose-900/20 transition-colors rounded-lg flex-shrink-0 shadow-sm"
                  title="Clear All Data"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </>
            )}
          </div>
          {successMessage && (
            <div className="mt-4 p-4 bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-100 dark:border-emerald-900/40 rounded-xl animate-fade-in">
              <p className="text-sm text-emerald-800 dark:text-emerald-400 font-medium flex items-center gap-2">
                <Check className="w-4 h-4" />
                {successMessage}
              </p>
            </div>
          )}
          {isConfirmingRestore && (
            <div className="mt-4 p-4 bg-rose-50 dark:bg-rose-900/20 border border-rose-100 dark:border-rose-900/40 rounded-xl animate-fade-in space-y-3">
              <p className="text-sm text-rose-800 dark:text-rose-400 font-medium">
                Warning: This will overwrite all current data. Are you sure?
              </p>
              {restoreNeedsPassword && (
                <div>
                  <label className="block text-xs font-semibold text-rose-800 dark:text-rose-300 mb-1">
                    Backup File Password {sessionPassword ? '(leave blank to try current password)' : ''}
                  </label>
                  <input
                    type="password"
                    value={restorePassword}
                    onChange={(e) => {
                      setRestorePassword(e.target.value);
                      setRestoreError(null);
                    }}
                    placeholder="Enter decryption password..."
                    className="w-full max-w-xs px-3 py-1.5 bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 rounded-lg text-sm text-slate-900 dark:text-white"
                  />
                </div>
              )}
              {restoreError && <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">{restoreError}</p>}
              <div className="flex gap-2">
                <button
                  onClick={executeRestore}
                  className="px-4 py-2 bg-rose-600 text-white text-xs font-bold rounded-lg hover:bg-rose-700 transition-colors"
                >
                  Yes, Overwrite Everything
                </button>
                <button
                  onClick={() => {
                    setIsConfirmingRestore(false);
                    setRestoreNeedsPassword(false);
                    setRestorePassword('');
                    setRestoreError(null);
                  }}
                  className="px-4 py-2 bg-white dark:bg-slate-800 border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 text-xs font-bold rounded-lg hover:bg-rose-50 dark:hover:bg-rose-900/20 transition-colors"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
          {isConfirmingClear && (
            <div className="mt-4 p-4 bg-rose-50 dark:bg-rose-900/20 border border-rose-100 dark:border-rose-900/40 rounded-xl animate-fade-in">
              <p className="text-sm text-rose-800 dark:text-rose-400 font-medium mb-3">
                Are you sure you want to clear all data? This action cannot be undone and all data will be lost!
              </p>
              <div className="flex gap-2">
                <button
                  onClick={() => {
                    setIsConfirmingClear(false);
                    onClearData?.();
                  }}
                  className="px-4 py-2 bg-rose-600 text-white text-xs font-bold rounded-lg hover:bg-rose-700 transition-colors"
                >
                  Yes, Clear Everything
                </button>
                <button
                  onClick={() => setIsConfirmingClear(false)}
                  className="px-4 py-2 bg-white dark:bg-slate-800 border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 text-xs font-bold rounded-lg hover:bg-rose-50 dark:hover:bg-rose-900/20 transition-colors"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm mt-8">
        <div className="p-8 space-y-8">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 dark:text-indigo-400 rounded-lg">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">Security</h3>
              <p className="text-sm text-slate-500 dark:text-slate-400">Manage password protection and encryption</p>
            </div>
          </div>

          <div className="bg-slate-50 dark:bg-slate-800/50 rounded-xl p-6 border border-slate-100 dark:border-slate-800 space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-1">Password Protection</h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm">Require a password to access this app and optionally encrypt backup files.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {!hasPassword ? (
                  <button
                    onClick={() => {
                      setShowPasswordSetup(true);
                      setError(null);
                    }}
                    className="px-4 py-2 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-bold rounded-lg hover:opacity-90 transition-opacity whitespace-nowrap"
                  >
                    Set Password
                  </button>
                ) : (
                  <>
                    <button
                      onClick={() => {
                        setShowChangePassword(!showChangePassword);
                        setCurrentPassword('');
                        setNewPassword('');
                        setConfirmPassword('');
                        setError(null);
                      }}
                      className="px-4 py-2 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-bold rounded-lg hover:opacity-90 transition-opacity whitespace-nowrap"
                    >
                      Change Password
                    </button>
                    <button
                      onClick={handleRemovePassword}
                      className="px-4 py-2 bg-rose-50 dark:bg-rose-900/20 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-900/50 text-sm font-bold rounded-lg hover:bg-rose-100 dark:hover:bg-rose-900/40 transition-colors whitespace-nowrap"
                    >
                      Remove Password
                    </button>
                  </>
                )}
              </div>
            </div>

            {showChangePassword && hasPassword && (
              <div className="pt-4 border-t border-slate-200 dark:border-slate-700/50 space-y-4 animate-fade-in">
                <div className="space-y-4 max-w-sm">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Current Password</label>
                    <input
                      type="password"
                      value={currentPassword}
                      onChange={(e) => {
                        setCurrentPassword(e.target.value);
                        setError(null);
                      }}
                      className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">New Password</label>
                    <input
                      type="password"
                      value={newPassword}
                      onChange={(e) => {
                        setNewPassword(e.target.value);
                        setError(null);
                      }}
                      className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Confirm New Password</label>
                    <input
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => {
                        setConfirmPassword(e.target.value);
                        setError(null);
                      }}
                      className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                  {error && (
                    <div className="text-sm font-medium text-rose-600 dark:text-rose-400 flex items-center gap-1">
                      <AlertCircle className="w-4 h-4" />
                      {error}
                    </div>
                  )}
                  <div className="flex gap-2">
                    <button
                      onClick={handleChangePassword}
                      disabled={!currentPassword || !newPassword || !confirmPassword}
                      className="flex-1 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold rounded-lg transition-colors disabled:opacity-50"
                    >
                      Update Password
                    </button>
                    <button
                      onClick={() => {
                        setShowChangePassword(false);
                        setCurrentPassword('');
                        setNewPassword('');
                        setConfirmPassword('');
                        setError(null);
                      }}
                      className="px-4 py-2 bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300 text-sm font-bold rounded-lg hover:bg-slate-300 dark:hover:bg-slate-600 transition-colors"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              </div>
            )}

            {showPasswordSetup && !hasPassword && (
              <div className="pt-4 border-t border-slate-200 dark:border-slate-700/50 space-y-4 animate-fade-in">
                <div className="space-y-4 max-w-sm">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">New Password</label>
                    <input
                      type="password"
                      value={newPassword}
                      onChange={(e) => {
                        setNewPassword(e.target.value);
                        setError(null);
                      }}
                      className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Confirm Password</label>
                    <input
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => {
                        setConfirmPassword(e.target.value);
                        setError(null);
                      }}
                      className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                  {error && (
                    <div className="text-sm font-medium text-rose-600 dark:text-rose-400 flex items-center gap-1">
                      <AlertCircle className="w-4 h-4" />
                      {error}
                    </div>
                  )}
                  <div className="flex gap-2">
                    <button
                      onClick={handleSetPassword}
                      disabled={!newPassword || !confirmPassword}
                      className="flex-1 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold rounded-lg transition-colors disabled:opacity-50"
                    >
                      Save
                    </button>
                    <button
                      onClick={() => {
                        setShowPasswordSetup(false);
                        setNewPassword('');
                        setConfirmPassword('');
                        setError(null);
                      }}
                      className="px-4 py-2 bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300 text-sm font-bold rounded-lg hover:bg-slate-300 dark:hover:bg-slate-600 transition-colors"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              </div>
            )}

            {hasPassword && (
              <div className="pt-6 border-t border-slate-200 dark:border-slate-700/50 flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">Encrypt Backup Files</h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Encrypt backups so they cannot be read without your password</p>
                </div>
                <div className="flex items-center gap-3 cursor-pointer group">
                  <div
                    onClick={async () => {
                      const newVal = !isEncryptionEnabled;
                      await updateSetting('fileEncryptionEnabled', newVal);
                      try {
                        const activePath = settings?.find(s => s.key === 'currentFilePath')?.value;
                        if (activePath && isTauri) {
                          await saveDatabaseToFile(String(activePath), sessionPassword);
                        }
                      } catch (e: unknown) {
                        const msg = e instanceof Error ? e.message : 'unknown error';
                        showToast({ type: 'error', message: 'Could not update file with new encryption setting: ' + msg });
                      }
                    }}
                    className={cn("w-10 h-5 rounded-full transition-colors relative", isEncryptionEnabled ? "bg-accent" : "bg-slate-300 dark:bg-slate-700")}
                  >
                    <div className={cn("absolute top-0.5 left-0.5 bg-white w-4 h-4 rounded-full transition-transform shadow-sm", isEncryptionEnabled ? "translate-x-5" : "translate-x-0")} />
                  </div>
                </div>
              </div>
            )}

            {securitySuccessMessage && (
              <div className="mt-4 p-4 bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-100 dark:border-emerald-900/40 rounded-xl animate-fade-in">
                <p className="text-sm text-emerald-800 dark:text-emerald-400 font-medium flex items-center gap-2">
                  <Check className="w-4 h-4" />
                  {securitySuccessMessage}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {isTauri && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm mt-8">
          <div className="p-8 space-y-8">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-purple-50 dark:bg-purple-900/20 text-purple-600 dark:text-purple-400 rounded-lg">
                <Settings className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">System Integration</h3>
                <p className="text-sm text-slate-500 dark:text-slate-400">Manage integration with your operating system</p>
              </div>
            </div>

            <div className="bg-slate-50 dark:bg-slate-800/50 rounded-xl p-6 border border-slate-100 dark:border-slate-800 space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-1">File Association</h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm">Link .fin files to open directly with OneFileFinance.</p>
                </div>
                <div>
                  <button
                    onClick={async () => {
                      try {
                        const { invoke } = await import('@tauri-apps/api/core');
                        const res = await invoke('register_file_association');
                        setAssocSuccess(String(res));
                        setTimeout(() => setAssocSuccess(null), 5000);
                      } catch (e: unknown) {
                        const msg = e instanceof Error ? e.message : 'Failed to register file association';
                        setAssocError(msg);
                        setTimeout(() => setAssocError(null), 5000);
                      }
                    }}
                    className="px-4 py-2 bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300 text-sm font-bold rounded-lg hover:bg-slate-300 dark:hover:bg-slate-600 transition-colors whitespace-nowrap mb-1"
                  >
                    Register .fin files
                  </button>
                </div>
              </div>
              {assocSuccess && (
                <div className="mt-4 p-4 bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-100 dark:border-emerald-900/40 rounded-xl animate-fade-in">
                  <p className="text-sm text-emerald-800 dark:text-emerald-400 font-medium flex items-center gap-2">
                    <Check className="w-4 h-4" />
                    {assocSuccess}
                  </p>
                </div>
              )}
              {assocError && (
                <div className="mt-4 p-4 bg-rose-50 dark:bg-rose-900/20 border border-rose-100 dark:border-rose-900/40 rounded-xl animate-fade-in">
                  <p className="text-sm text-rose-800 dark:text-rose-400 font-medium flex items-center gap-2">
                    <AlertCircle className="w-4 h-4" />
                    {assocError}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
