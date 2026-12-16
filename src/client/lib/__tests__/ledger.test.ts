import { describe, expect, it } from 'bun:test';
import type {
  CellDTO,
  ColumnDTO,
  UtilityMonthReconciliationDTO,
} from '../../../shared/types';
import {
  formatAmount,
  formatCompactUnitPrice,
  formatShortMonthName,
  formatUnitPrice,
} from '../format';
import {
  calculateRowNotPayable,
  calculateRowTotals,
  calculateUnitPriceBreakdown,
  getCorrelatedNumberColumnByCurrencyId,
} from '../ledger';

function makeCol(overrides: Partial<ColumnDTO> & Pick<ColumnDTO, 'id' | 'name'>): ColumnDTO {
  return {
    homeId: 'home-1',
    dataType: 'currency',
    unit: null,
    isPayable: true,
    nonPayableReason: null,
    reconcileConsumption: false,
    correlatedCurrencyColumnId: null,
    sortOrder: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeCell(
  columnId: string,
  overrides: Partial<CellDTO> = {},
): CellDTO {
  return {
    id: `cell-${columnId}`,
    monthId: 'month-1',
    columnId,
    amount: null,
    declaredAmount: null,
    textValue: null,
    note: null,
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('calculateRowTotals', () => {
  it('sums all currency columns into totalBilled, only payable ones into totalPayable, and uses month paymentStatus for totalPaid', () => {
    const columns: ColumnDTO[] = [
      makeCol({ id: 'c1', name: 'HOA Fee', dataType: 'currency', isPayable: true }),
      makeCol({ id: 'c2', name: 'Water Fee', dataType: 'currency', isPayable: true }),
      makeCol({ id: 'c3', name: 'Repair Fund', dataType: 'currency', isPayable: true }),
      makeCol({ id: 'c4', name: 'Info Currency', dataType: 'currency', isPayable: false }),
    ];

    const cells: Record<string, CellDTO> = {
      c1: makeCell('c1', { amount: '85.00' }),
      c2: makeCell('c2', { amount: '24.50' }),
      c3: makeCell('c3', { amount: '30.00' }),
      c4: makeCell('c4', { amount: '15.25' }),
    };

    const unpaidResult = calculateRowTotals(columns, cells, 'unpaid');
    expect(unpaidResult.totalBilled).toBeCloseTo(154.75, 2);
    expect(unpaidResult.totalPayable).toBeCloseTo(139.5, 2);
    expect(unpaidResult.totalPaid).toBe(0);

    const paidResult = calculateRowTotals(columns, cells, 'paid');
    expect(paidResult.totalBilled).toBeCloseTo(154.75, 2);
    expect(paidResult.totalPayable).toBeCloseTo(139.5, 2);
    expect(paidResult.totalPaid).toBeCloseTo(139.5, 2);
  });

  it('excludes number and text columns from all totals even if marked payable', () => {
    const columns: ColumnDTO[] = [
      makeCol({ id: 'c1', name: 'Water Index', dataType: 'number', isPayable: true, unit: 'm³' }),
      makeCol({ id: 'c2', name: 'Reference', dataType: 'text', isPayable: true }),
      makeCol({ id: 'c3', name: 'Fee', dataType: 'currency', isPayable: true }),
    ];

    const cells: Record<string, CellDTO> = {
      c1: makeCell('c1', { amount: '120.00' }),
      c2: makeCell('c2', { amount: '50.00', textValue: 'REF-1' }),
      c3: makeCell('c3', { amount: '40.00' }),
    };

    const result = calculateRowTotals(columns, cells, 'paid');
    expect(result.totalBilled).toBeCloseTo(40.0, 2);
    expect(result.totalPayable).toBeCloseTo(40.0, 2);
    expect(result.totalPaid).toBeCloseTo(40.0, 2);
  });

  it('handles missing cells and null amounts cleanly', () => {
    const columns: ColumnDTO[] = [
      makeCol({ id: 'c1', name: 'Missing Cell', dataType: 'currency', isPayable: true }),
      makeCol({ id: 'c2', name: 'Null Amount', dataType: 'currency', isPayable: true }),
    ];

    const cells: Record<string, CellDTO> = {
      c2: makeCell('c2', { amount: null }),
    };

    const result = calculateRowTotals(columns, cells, 'paid');
    expect(result).toEqual({
      totalBilled: 0,
      totalPayable: 0,
      totalPaid: 0,
    });
  });

  it('uses reconciled payableAmount and includes carry-over payable even when currency cell is missing', () => {
    const columns: ColumnDTO[] = [
      makeCol({ id: 'hoa', name: 'HOA Base', dataType: 'currency', isPayable: true }),
      makeCol({ id: 'hot', name: 'Apa calda', dataType: 'currency', isPayable: true }),
      makeCol({ id: 'cold', name: 'Apa rece', dataType: 'currency', isPayable: true }),
    ];

    const cells: Record<string, CellDTO> = {
      hoa: makeCell('hoa', { amount: '100.00' }),
      hot: makeCell('hot', { amount: '720.00' }),
      // cold cell intentionally omitted (0 billed, carry-over payable from pool)
    };

    const reconciliation: Record<string, UtilityMonthReconciliationDTO> = {
      hot: {
        quantityColumnId: 'hot-qty',
        currencyColumnId: 'hot',
        unit: 'm³',
        billedQty: 24,
        declaredQty: 4,
        effectiveDeclaredQty: 4,
        isAcceptedDefault: false,
        billedAmount: 720,
        unitPrice: 30,
        payableFromCurrentBillQty: 4,
        payableFromCurrentBillAmount: 120,
        carryOverPayableQty: 0,
        carryOverPayableAmount: 0,
        payableQty: 4,
        payableAmount: 120,
        notPayableQty: 20,
        notPayableAmount: 600,
        runningBalanceQty: -20,
      },
      cold: {
        quantityColumnId: 'cold-qty',
        currencyColumnId: 'cold',
        unit: 'm³',
        billedQty: 0,
        declaredQty: 3,
        effectiveDeclaredQty: 3,
        isAcceptedDefault: false,
        billedAmount: 0,
        unitPrice: null,
        payableFromCurrentBillQty: 0,
        payableFromCurrentBillAmount: 0,
        carryOverPayableQty: 3,
        carryOverPayableAmount: 30,
        payableQty: 3,
        payableAmount: 30,
        notPayableQty: 0,
        notPayableAmount: 0,
        runningBalanceQty: 0,
      },
    };

    const totals = calculateRowTotals(columns, cells, 'unpaid', reconciliation);
    expect(totals.totalBilled).toBeCloseTo(820, 2);
    expect(totals.totalPayable).toBeCloseTo(250, 2);
    expect(totals.totalPaid).toBe(0);
    expect(calculateRowNotPayable(columns, reconciliation)).toBeCloseTo(600, 2);
  });
});

describe('correlated unit price breakdown', () => {
  it('indexes correlated number columns by target currency column ID', () => {
    const qtyCol = makeCol({
      id: 'qty-cold',
      name: 'Apa rece',
      dataType: 'number',
      unit: 'm³',
      isPayable: false,
      correlatedCurrencyColumnId: 'price-cold',
    });
    const priceCol = makeCol({
      id: 'price-cold',
      name: 'Apa rece pret',
      dataType: 'currency',
      isPayable: true,
    });
    const unlinkedCol = makeCol({
      id: 'qty-other',
      name: 'Other qty',
      dataType: 'number',
      isPayable: false,
    });

    const map = getCorrelatedNumberColumnByCurrencyId([qtyCol, priceCol, unlinkedCol]);
    expect(map.size).toBe(1);
    expect(map.get('price-cold')?.id).toBe('qty-cold');
  });

  it('computes price / unit of measure for correlated columns', () => {
    const qtyCol = makeCol({
      id: 'qty-cold',
      name: 'Apa rece',
      dataType: 'number',
      unit: 'm³',
      isPayable: false,
      correlatedCurrencyColumnId: 'price-cold',
    });
    const priceCol = makeCol({
      id: 'price-cold',
      name: 'Apa rece pret',
      dataType: 'currency',
      isPayable: true,
    });

    const cells: Record<string, CellDTO> = {
      'qty-cold': makeCell('qty-cold', { amount: '10.00' }),
      'price-cold': makeCell('price-cold', { amount: '50.00' }),
    };

    const breakdown = calculateUnitPriceBreakdown(priceCol, qtyCol, cells);
    expect(breakdown).toEqual({
      unitPrice: 5,
      unit: 'm³',
      sourceColumnName: 'Apa rece',
    });
    expect(formatUnitPrice(breakdown!.unitPrice, 'EUR', breakdown!.unit)).toContain('/ m³');
  });

  it('handles missing unit, zero price, zero/negative quantity, and missing cells', () => {
    const qtyNoUnit = makeCol({
      id: 'qty-1',
      name: 'Apa calda',
      dataType: 'number',
      unit: null,
      isPayable: false,
      correlatedCurrencyColumnId: 'price-1',
    });
    const priceCol = makeCol({
      id: 'price-1',
      name: 'Apa calda pret',
      dataType: 'currency',
      isPayable: true,
    });

    expect(
      calculateUnitPriceBreakdown(priceCol, qtyNoUnit, {
        'qty-1': makeCell('qty-1', { amount: '4.00' }),
        'price-1': makeCell('price-1', { amount: '0.00' }),
      }),
    ).toEqual({
      unitPrice: 0,
      unit: null,
      sourceColumnName: 'Apa calda',
    });
    expect(formatUnitPrice(12.5, 'EUR', null)).toContain('/ unit');

    expect(
      calculateUnitPriceBreakdown(priceCol, qtyNoUnit, {
        'qty-1': makeCell('qty-1', { amount: '0.00' }),
        'price-1': makeCell('price-1', { amount: '20.00' }),
      }),
    ).toBeNull();

    expect(
      calculateUnitPriceBreakdown(priceCol, qtyNoUnit, {
        'qty-1': makeCell('qty-1', { amount: '-2.00' }),
        'price-1': makeCell('price-1', { amount: '20.00' }),
      }),
    ).toBeNull();

    expect(
      calculateUnitPriceBreakdown(priceCol, qtyNoUnit, {
        'price-1': makeCell('price-1', { amount: '20.00' }),
      }),
    ).toBeNull();

    expect(calculateUnitPriceBreakdown(priceCol, undefined, {})).toBeNull();
  });
});

describe('compact formatting helpers', () => {
  it('formatAmount formats finite numbers to 2 decimals without currency symbols or codes', () => {
    const expectedZero = new Intl.NumberFormat(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(0);
    const expectedVal = new Intl.NumberFormat(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(1234.5);

    expect(formatAmount(0)).toBe(expectedZero);
    expect(formatAmount('1234.5')).toBe(expectedVal);
    expect(formatAmount(85)).not.toMatch(/EUR|RON|USD|€|\$/);
    expect(formatAmount(null)).toBe('—');
    expect(formatAmount(undefined)).toBe('—');
    expect(formatAmount('')).toBe('—');
    expect(formatAmount('abc')).toBe('abc');
  });

  it('formatCompactUnitPrice formats without currency and appends /unit without spaces', () => {
    const expectedPrice = new Intl.NumberFormat(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(5);

    expect(formatCompactUnitPrice(5, 'm³')).toBe(`${expectedPrice}/m³`);
    expect(formatCompactUnitPrice(5, '  kWh  ')).toBe(`${expectedPrice}/kWh`);
    expect(formatCompactUnitPrice(5, null)).toBe(`${expectedPrice}/unit`);
    expect(formatCompactUnitPrice(5, '  ')).toBe(`${expectedPrice}/unit`);
    expect(formatCompactUnitPrice(5, 'm³')).not.toMatch(/EUR|RON|USD|€|\$/);
  });

  it('formatShortMonthName returns 3-letter month abbreviations and M<n> fallback', () => {
    expect(formatShortMonthName(1)).toBe('Jan');
    expect(formatShortMonthName(12)).toBe('Dec');
    expect(formatShortMonthName(0)).toBe('M0');
    expect(formatShortMonthName(13)).toBe('M13');
  });
});
