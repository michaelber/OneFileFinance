import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const DEFAULT_LIGHT_TOP_BAR_COLOR = '#f8fafc';
export const DEFAULT_DARK_TOP_BAR_COLOR = '#0f172a';

/** Compute relative perceived luminance (0..1) for a 6-digit hex color. */
export function getColorLuminance(hex: string): number {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  if (!result) return 1;
  const r = parseInt(result[1], 16);
  const g = parseInt(result[2], 16);
  const b = parseInt(result[3], 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

/** Resolve top bar background and contrasting text colors for light/dark mode. */
export function resolveTopBarTheme(storedTopBarColor: string | undefined, darkMode: boolean) {
  const isLight = storedTopBarColor ? getColorLuminance(storedTopBarColor) > 0.5 : true;
  const topBarColor = darkMode
    ? (!storedTopBarColor || isLight ? DEFAULT_DARK_TOP_BAR_COLOR : storedTopBarColor)
    : (storedTopBarColor || DEFAULT_LIGHT_TOP_BAR_COLOR);
  const textColor = getColorLuminance(topBarColor) > 0.5 ? '#1e293b' : '#f8fafc';
  return { topBarColor, textColor };
}
