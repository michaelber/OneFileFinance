import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { cn } from '../lib/utils';

export interface ConfirmDialogAction {
  label: string;
  onClick: () => void | Promise<void>;
  variant?: 'neutral' | 'danger-soft' | 'danger-solid' | 'primary';
}

export interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  description: React.ReactNode;
  fullScreen?: boolean;
  actions: ConfirmDialogAction[];
}

const VARIANT_CLASSES: Record<NonNullable<ConfirmDialogAction['variant']>, string> = {
  neutral:
    'px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors',
  'danger-soft':
    'px-4 py-2 text-sm font-bold text-rose-600 bg-rose-50 hover:bg-rose-100 dark:text-rose-400 dark:bg-rose-900/20 dark:hover:bg-rose-900/40 rounded-lg transition-colors',
  'danger-solid':
    'px-4 py-2 text-sm font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg transition-colors',
  primary:
    'px-4 py-2 text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors',
};

/**
 * Reusable confirmation modal for unsaved-changes and destructive prompts.
 */
export function ConfirmDialog({
  isOpen,
  title,
  description,
  fullScreen = false,
  actions,
}: ConfirmDialogProps) {
  if (!isOpen) return null;

  const wrapperClass = fullScreen
    ? 'min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4'
    : 'fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4';

  return (
    <div className={wrapperClass}>
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl max-w-md w-full p-6 border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 bg-amber-50 dark:bg-amber-900/20 text-amber-600 dark:text-amber-400 rounded-xl shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">{title}</h3>
            <div className="text-sm text-slate-600 dark:text-slate-400 mt-1">{description}</div>
          </div>
        </div>
        <div className="flex flex-wrap justify-end gap-2 pt-2">
          {actions.map((action, idx) => (
            <button
              key={idx}
              type="button"
              onClick={action.onClick}
              className={cn(VARIANT_CLASSES[action.variant ?? 'neutral'])}
            >
              {action.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
