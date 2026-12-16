const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const SHORT_MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function formatMonthName(month: number): string {
  return MONTH_NAMES[month - 1] ?? `Month ${month}`;
}

export function formatShortMonthName(month: number): string {
  return SHORT_MONTH_NAMES[month - 1] ?? `M${month}`;
}

export function formatMonthYear(year: number, month: number): string {
  return `${formatMonthName(month)} ${year}`;
}

export function parseNumeric(val: string | number | null | undefined): number {
  if (val === null || val === undefined || val === '') return 0;
  const n = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(n) ? n : 0;
}

export function formatAmount(amount: string | number | null | undefined): string {
  if (amount === null || amount === undefined || amount === '') return '—';
  const num = typeof amount === 'number' ? amount : Number(amount);
  if (!Number.isFinite(num)) return String(amount);
  return new Intl.NumberFormat(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatCurrency(amount: string | number | null | undefined, currency = 'EUR'): string {
  if (amount === null || amount === undefined || amount === '') return '—';
  const num = typeof amount === 'number' ? amount : Number(amount);
  if (!Number.isFinite(num)) return String(amount);
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(num);
  } catch {
    return `${num.toFixed(2)} ${currency}`;
  }
}

export function formatNumberValue(amount: string | number | null | undefined, unit?: string | null): string {
  if (amount === null || amount === undefined || amount === '') return '—';
  const num = typeof amount === 'number' ? amount : Number(amount);
  const formatted = Number.isFinite(num)
    ? new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(num)
    : String(amount);
  return unit ? `${formatted} ${unit}` : formatted;
}

export function formatUnitPrice(
  unitPrice: number,
  currency = 'EUR',
  unit?: string | null,
): string {
  const formattedPrice = formatCurrency(unitPrice, currency);
  const unitLabel = unit?.trim() || 'unit';
  return `${formattedPrice} / ${unitLabel}`;
}

export function formatCompactUnitPrice(unitPrice: number, unit?: string | null): string {
  const formattedPrice = formatAmount(unitPrice);
  const unitLabel = unit?.trim() || 'unit';
  return `${formattedPrice}/${unitLabel}`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
