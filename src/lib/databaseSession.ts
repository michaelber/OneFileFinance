import { db } from '../db';
import { hashPassword } from './crypto';
import { openDatabaseFromPath } from './fileHandling';
import { OFF_UNSAVED_KEY } from './backup';

export function isTauriEnv(): boolean {
  return Boolean((window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__);
}

export function clearUnsavedLocalFlag(): void {
  try {
    localStorage.removeItem(OFF_UNSAVED_KEY);
  } catch {
    // Ignore storage unavailability
  }
}

export function setUnsavedLocalFlag(): void {
  try {
    localStorage.setItem(OFF_UNSAVED_KEY, '1');
  } catch {
    // Ignore storage unavailability
  }
}

export function hasUnsavedLocalFlag(): boolean {
  try {
    return localStorage.getItem(OFF_UNSAVED_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Checks stored password hash/salt against `candidatePassword` and resolves auth state.
 */
export async function resolveAuthFromDatabase(
  candidatePassword?: string | null
): Promise<{ authStatus: 'authorized' | 'unauthorized'; sessionPassword: string | null }> {
  const hashObj = await db.settings.get('appPasswordHash');
  if (!hashObj?.value) {
    return { authStatus: 'authorized', sessionPassword: null };
  }

  const saltObj = await db.settings.get('appPasswordSalt');
  if (saltObj?.value && candidatePassword) {
    const hash = await hashPassword(candidatePassword, String(saltObj.value));
    if (hash === hashObj.value) {
      return { authStatus: 'authorized', sessionPassword: candidatePassword };
    }
  }

  return { authStatus: 'unauthorized', sessionPassword: null };
}

/**
 * Opens a `.fin` database file from disk, clears the unsaved flag, stores `currentFilePath`,
 * and verifies whether `candidatePassword` unlocks the loaded database.
 */
export async function openAndVerifyDatabase(
  targetPath: string,
  candidatePassword?: string | null
): Promise<{ path: string; authStatus: 'authorized' | 'unauthorized'; sessionPassword: string | null }> {
  const openedPath = await openDatabaseFromPath(targetPath, candidatePassword);
  clearUnsavedLocalFlag();
  await db.settings.put({ key: 'currentFilePath', value: openedPath, updated_at: Date.now() });
  const auth = await resolveAuthFromDatabase(candidatePassword);
  return { path: openedPath, ...auth };
}
