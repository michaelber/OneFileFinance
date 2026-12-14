import { describe, it, expect } from 'vitest';
import { formatAmount, getDecimalSeparator, parseAmount } from '../formatters';

describe('formatters', () => {
  describe('getDecimalSeparator', () => {
    it('returns comma for space-comma format and dot otherwise', () => {
      expect(getDecimalSeparator('space-comma')).toBe(',');
      expect(getDecimalSeparator('default')).toBe('.');
      expect(getDecimalSeparator('other')).toBe('.');
    });
  });

  describe('formatAmount', () => {
    it('formats in space-comma (EUR) format', () => {
      const formatted = formatAmount(1234.5, '€', 'space-comma', 2);
      expect(formatted).toContain('1');
      expect(formatted).toContain('234,50');
      expect(formatted).toContain('€');
    });

    it('formats in default (USD) format', () => {
      const formatted = formatAmount(1234.5, '$', 'default', 2);
      expect(formatted).toBe('$1,234.50');
    });

    it('respects decimals parameter', () => {
      expect(formatAmount(1234.56, '$', 'default', 0)).toBe('$1,235');
    });
  });

  describe('parseAmount', () => {
    it('returns numeric values directly and 0 for empty input', () => {
      expect(parseAmount(42.5, 'default')).toBe(42.5);
      expect(parseAmount('', 'default')).toBe(0);
    });

    it('parses European (comma decimal, dot/space thousands) formats', () => {
      expect(parseAmount('1.234,56 €', 'space-comma')).toBe(1234.56);
      expect(parseAmount('1 234,56', 'space-comma')).toBe(1234.56);
      expect(parseAmount('-99,95', 'space-comma')).toBe(-99.95);
      expect(parseAmount('1.000', 'space-comma')).toBe(1000);
    });

    it('parses US (dot decimal, comma thousands) formats', () => {
      expect(parseAmount('$1,234.56', 'default')).toBe(1234.56);
      expect(parseAmount('1,000,000', 'default')).toBe(1000000);
      expect(parseAmount('1,000', 'default')).toBe(1000);
      expect(parseAmount('-45.67', 'default')).toBe(-45.67);
    });

    it('falls back to 0 for unparseable garbage', () => {
      expect(parseAmount('abc', 'default')).toBe(0);
    });
  });
});
