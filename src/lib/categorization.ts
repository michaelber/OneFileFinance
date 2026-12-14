import type { CategoryRule } from '../db';

/**
 * Evaluates a description against an array of category rules and returns
 * the winning rule alongside all matching rules ordered by precedence:
 * 1. Longer `search_value` wins (specificity).
 * 2. Lower `priority` number wins tie-breaks when lengths are equal.
 */
export function evaluateCategorization(
  description: string | undefined | null,
  rules: CategoryRule[]
): { winner: CategoryRule | null; matches: CategoryRule[] } {
  if (!description) return { winner: null, matches: [] };
  const lowerDesc = description.toLowerCase();

  const matches = rules.filter(rule => {
    const raw = rule.search_value;
    if (!raw || !raw.trim()) return false;
    return lowerDesc.includes(raw.toLowerCase());
  });

  if (matches.length === 0) return { winner: null, matches: [] };

  matches.sort((a, b) => {
    const lenDiff = b.search_value.length - a.search_value.length;
    if (lenDiff !== 0) return lenDiff;
    return (a.priority ?? 0) - (b.priority ?? 0);
  });

  return { winner: matches[0], matches };
}

/**
 * Categorizes a description using an array of category rules.
 */
export function categorizeDescription(
  description: string | undefined | null,
  rules: CategoryRule[]
): number | undefined {
  return evaluateCategorization(description, rules).winner?.category_id;
}
