import { isValid, parseISO, format } from 'date-fns';

export const formatAmount = (amount: number, currency: string, numberFormat: string, decimals: number = 2) => {
  const currencyCode = currency === '€' ? 'EUR' : currency === '$' ? 'USD' : currency === '£' ? 'GBP' : currency === '¥' ? 'JPY' : currency === 'CHF' ? 'CHF' : 'EUR';
  
  if (numberFormat === 'space-comma') {
    // 1 000,00 €
    return new Intl.NumberFormat('fr-FR', {
      style: 'currency',
      currency: currencyCode,
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(amount).replace(/\$US|US\$|USD/g, '$').replace(/£GB|GBP/g, '£').replace(/EUR/g, '€');
  } else {
    // Default: $1,000.00
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currencyCode,
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(amount).replace(/EUR/g, '€').replace(/USD/g, '$');
  }
};

export const getDecimalSeparator = (numberFormat: string) => {
  return numberFormat === 'space-comma' ? ',' : '.';
};

export const parseAmount = (value: string | number, numberFormat: string) => {
  if (typeof value === 'number') return value;
  if (!value) return 0;
  
  const strValue = String(value);
  // Remove all characters except digits, minus, plus, comma, dot
  const cleaned = strValue.replace(/[^\d.,+-]/g, '');
  
  const lastComma = cleaned.lastIndexOf(',');
  const lastDot = cleaned.lastIndexOf('.');
  const commaCount = (cleaned.match(/,/g) || []).length;
  const dotCount = (cleaned.match(/\./g) || []).length;

  let normalized = cleaned;
  if (lastComma > lastDot) {
    // Comma is rightmost
    if (lastDot === -1 && commaCount > 1) {
      // Multiple commas -> thousands separators (e.g. 1,000,000)
      normalized = cleaned.replace(/,/g, '');
    } else if (lastDot === -1 && numberFormat !== 'space-comma' && cleaned.length - lastComma === 4) {
      // Single comma with 3 trailing digits in default US mode (e.g. 1,000)
      normalized = cleaned.replace(/,/g, '');
    } else {
      // Comma is decimal separator
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    }
  } else if (lastDot > lastComma) {
    // Dot is rightmost
    if (lastComma === -1 && dotCount > 1) {
      // Multiple dots -> thousands separators (e.g. 1.000.000)
      normalized = cleaned.replace(/\./g, '');
    } else if (lastComma === -1 && numberFormat === 'space-comma' && cleaned.length - lastDot === 4) {
      // Single dot with 3 trailing digits in European mode (e.g. 1.000)
      normalized = cleaned.replace(/\./g, '');
    } else {
      // Dot is decimal separator
      normalized = cleaned.replace(/,/g, '');
    }
  }
  
  // Handle signs
  let sign = 1;
  if (normalized.includes('-')) {
    sign = -1;
    normalized = normalized.replace(/-/g, '');
  }
  normalized = normalized.replace(/\+/g, '');
  
  const parsed = parseFloat(normalized) * sign;
  return isNaN(parsed) ? 0 : parsed;
};
