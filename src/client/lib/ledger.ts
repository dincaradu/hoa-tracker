import type {
  CellDTO,
  ColumnDTO,
  MonthPaymentStatus,
  UtilityMonthReconciliationDTO,
} from '../../shared/types';
import { parseNumeric } from './format';

export interface RowTotals {
  totalBilled: number;
  totalPayable: number;
  totalPaid: number;
}

export interface UnitPriceBreakdown {
  unitPrice: number;
  unit: string | null;
  sourceColumnName: string;
}

/**
 * Indexes number columns that are correlated with a currency column by the target currency column ID.
 */
export function getCorrelatedNumberColumnByCurrencyId(
  columns: ColumnDTO[],
): Map<string, ColumnDTO> {
  const map = new Map<string, ColumnDTO>();
  for (const col of columns) {
    if (col.dataType === 'number' && col.correlatedCurrencyColumnId) {
      map.set(col.correlatedCurrencyColumnId, col);
    }
  }
  return map;
}

/**
 * Computes price / unit of measure for a currency column paired with a correlated number column.
 */
export function calculateUnitPriceBreakdown(
  currencyColumn: ColumnDTO,
  correlatedNumberColumn: ColumnDTO | undefined,
  cells: Record<string, CellDTO>,
): UnitPriceBreakdown | null {
  if (currencyColumn.dataType !== 'currency' || !correlatedNumberColumn) {
    return null;
  }
  const rawPrice = cells[currencyColumn.id]?.amount;
  const rawQty = cells[correlatedNumberColumn.id]?.amount;
  if (
    rawPrice === null ||
    rawPrice === undefined ||
    rawPrice === '' ||
    rawQty === null ||
    rawQty === undefined ||
    rawQty === ''
  ) {
    return null;
  }
  const price = Number(rawPrice);
  const qty = Number(rawQty);
  if (!Number.isFinite(price) || !Number.isFinite(qty) || qty <= 0) {
    return null;
  }
  return {
    unitPrice: price / qty,
    unit: correlatedNumberColumn.unit?.trim() || null,
    sourceColumnName: correlatedNumberColumn.name,
  };
}

/**
 * Computes monthly billed, payable, and paid totals across currency columns,
 * using reconciled payable amounts when consumption reconciliation applies.
 */
export function calculateRowTotals(
  columns: ColumnDTO[],
  cells: Record<string, CellDTO>,
  monthPaymentStatus: MonthPaymentStatus = 'unpaid',
  reconciliation?: Record<string, UtilityMonthReconciliationDTO>,
): RowTotals {
  let totalBilled = 0;
  let totalPayable = 0;

  for (const col of columns) {
    if (col.dataType !== 'currency') continue;
    const cell = cells[col.id];
    const billedVal = cell ? parseNumeric(cell.amount) : 0;
    totalBilled += billedVal;
    if (col.isPayable) {
      const rec = reconciliation?.[col.id];
      totalPayable += rec ? rec.payableAmount : billedVal;
    }
  }

  const totalPaid = monthPaymentStatus === 'paid' ? totalPayable : 0;

  return { totalBilled, totalPayable, totalPaid };
}

/**
 * Computes the total amount marked as not to be paid across payable currency columns for a month.
 */
export function calculateRowNotPayable(
  columns: ColumnDTO[],
  reconciliation?: Record<string, UtilityMonthReconciliationDTO>,
): number {
  if (!reconciliation) return 0;
  let total = 0;
  for (const col of columns) {
    if (col.dataType !== 'currency' || !col.isPayable) continue;
    const rec = reconciliation[col.id];
    if (rec && rec.notPayableAmount > 0) {
      total += rec.notPayableAmount;
    }
  }
  return Math.round((total + Number.EPSILON) * 100) / 100;
}
