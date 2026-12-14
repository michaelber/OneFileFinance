import React from 'react';
import { HelpCircle } from 'lucide-react';

export const REPORT_COLORS = [
  '#0088FE',
  '#00C49F',
  '#FFBB28',
  '#FF8042',
  '#8884d8',
  '#82ca9d',
  '#ffc658',
  '#8dd1e1',
  '#a4de6c',
  '#d0ed57',
];

export function TooltipIcon({ text }: { text: string }) {
  return (
    <div className="relative flex items-center group">
      <HelpCircle className="w-4 h-4 text-slate-400 hover:text-slate-500 cursor-help" />
      <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-56 p-2 bg-slate-900 dark:bg-slate-800 text-slate-50 text-xs text-center rounded-lg opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-50 shadow-xl font-normal pointer-events-none before:absolute before:top-full before:left-1/2 before:-translate-x-1/2 before:border-4 before:border-transparent before:border-t-slate-900 dark:before:border-t-slate-800 leading-relaxed">
        {text}
      </div>
    </div>
  );
}

export function MetricCard({ title, value, tooltip }: { title: string; value: string; tooltip?: string }) {
  return (
    <div className="bg-white dark:bg-slate-900 p-6 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm relative">
      <div className="flex items-center gap-2 mb-2">
        <h3 className="text-sm font-medium text-slate-500 dark:text-slate-400">{title}</h3>
        {tooltip && <TooltipIcon text={tooltip} />}
      </div>
      <p className="text-2xl font-bold text-slate-900 dark:text-slate-100">{value}</p>
    </div>
  );
}
