import { save, open } from '@tauri-apps/plugin-dialog';
import { invoke } from '@tauri-apps/api/core';
import { decryptAndImportBackup, serializeBackupData } from './backup';

export interface FileErrorWithPath extends Error {
  path?: string;
}

export async function getCliArgs(): Promise<string[]> {
  try {
    return await invoke('get_cli_args');
  } catch (e) {
    console.warn('Failed to get cli args', e);
    return [];
  }
}

export async function saveDatabaseToFile(
  filePath?: string | null,
  sessionPassword?: string | null
): Promise<string | null> {
  let targetPath = filePath || undefined;

  if (!targetPath) {
    const result = await save({
      filters: [
        {
          name: 'OneFileFinance',
          extensions: ['fin'],
        },
      ],
    });
    if (!result) return null;
    targetPath = result;
  }

  const text = await serializeBackupData(sessionPassword);
  await invoke('write_file_direct', { path: targetPath, content: text });

  return targetPath;
}

export async function promptSaveAsDatabase(sessionPassword?: string | null): Promise<string | null> {
  return saveDatabaseToFile(null, sessionPassword);
}

export async function pickDatabaseFile(): Promise<string | null> {
  const selectedPath = await open({
    filters: [
      {
        name: 'OneFileFinance',
        extensions: ['fin'],
      },
    ],
    multiple: false,
  });

  if (!selectedPath || typeof selectedPath !== 'string') return null;
  return selectedPath;
}

export async function openDatabaseFromFile(sessionPassword?: string | null): Promise<string | null> {
  const selectedPath = await pickDatabaseFile();
  if (!selectedPath) return null;

  return openDatabaseFromPath(selectedPath, sessionPassword);
}

export async function openDatabaseFromPath(
  targetPath: string,
  sessionPassword?: string | null
): Promise<string> {
  const rawText = await invoke<string>('read_file_direct', { path: targetPath });

  try {
    await decryptAndImportBackup(rawText, sessionPassword);
  } catch (err: unknown) {
    const wrapped = (err instanceof Error ? err : new Error(String(err))) as FileErrorWithPath;
    if (wrapped.message === 'FILE_ENCRYPTED' || wrapped.message === 'VERIFICATION_FAILED') {
      wrapped.path = targetPath;
    }
    throw wrapped;
  }

  return targetPath;
}
