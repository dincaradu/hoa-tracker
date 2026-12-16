import { describe, expect, it } from 'bun:test';
import type { ColumnDTO } from '../types';
import {
  computeUtilityReconciliations,
  type ReconciliationMonthInput,
} from '../reconciliation';

function makeColumn(overrides: Partial<ColumnDTO> & Pick<ColumnDTO, 'id' | 'name'>): ColumnDTO {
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

const hotPriceCol = makeColumn({
  id: 'hot-price',
  name: 'Apa calda pret',
  dataType: 'currency',
  isPayable: true,
});

const hotQtyCol = makeColumn({
  id: 'hot-qty',
  name: 'Apa calda',
  dataType: 'number',
  unit: 'm³',
  isPayable: false,
  reconcileConsumption: true,
  correlatedCurrencyColumnId: 'hot-price',
});

const coldPriceCol = makeColumn({
  id: 'cold-price',
  name: 'Apa rece pret',
  dataType: 'currency',
  isPayable: true,
});

const coldQtyCol = makeColumn({
  id: 'cold-qty',
  name: 'Apa rece',
  dataType: 'number',
  unit: 'm³',
  isPayable: false,
  reconcileConsumption: true,
  correlatedCurrencyColumnId: 'cold-price',
});

describe('computeUtilityReconciliations', () => {
  it('reconciles the user apa calda / apa rece scenario across months with Option A carry-forward', () => {
    const columns = [hotQtyCol, hotPriceCol, coldQtyCol, coldPriceCol];
    const months: ReconciliationMonthInput[] = [
      {
        id: 'm1',
        year: 2026,
        month: 1,
        cells: {
          'hot-qty': { amount: '24.00', declaredAmount: '4.00' },
          'hot-price': { amount: '720.00', declaredAmount: null },
          'cold-qty': { amount: '0.00', declaredAmount: '6.00' },
          'cold-price': { amount: '0.00', declaredAmount: null },
        },
      },
      {
        id: 'm2',
        year: 2026,
        month: 2,
        cells: {
          'hot-qty': { amount: '0.00', declaredAmount: '4.00' },
          // hot-price cell intentionally missing in Month 2
          'cold-qty': { amount: '12.00', declaredAmount: '6.00' },
          'cold-price': { amount: '120.00', declaredAmount: null },
        },
      },
    ];

    const result = computeUtilityReconciliations(columns, months);

    const m1Hot = result.byMonthId.get('m1')!['hot-price'];
    expect(m1Hot.payableQty).toBe(4);
    expect(m1Hot.payableAmount).toBe(120);
    expect(m1Hot.notPayableQty).toBe(20);
    expect(m1Hot.notPayableAmount).toBe(600);
    expect(m1Hot.runningBalanceQty).toBe(-20);

    const m1Cold = result.byMonthId.get('m1')!['cold-price'];
    expect(m1Cold.payableQty).toBe(0);
    expect(m1Cold.payableAmount).toBe(0);
    expect(m1Cold.notPayableQty).toBe(0);
    expect(m1Cold.runningBalanceQty).toBe(6);

    // Month 2: apa calda draws 4 m3 from Month 1 overbill pool while Month 1 stays frozen
    const m2Hot = result.byMonthId.get('m2')!['hot-price'];
    expect(m2Hot.payableFromCurrentBillQty).toBe(0);
    expect(m2Hot.carryOverPayableQty).toBe(4);
    expect(m2Hot.carryOverPayableAmount).toBe(120);
    expect(m2Hot.payableQty).toBe(4);
    expect(m2Hot.payableAmount).toBe(120);
    expect(m2Hot.notPayableQty).toBe(0);
    expect(m2Hot.runningBalanceQty).toBe(-16);

    // Month 2: apa rece absorbs Month 1's 6 m3 unbilled credit so all 12 m3 are payable
    const m2Cold = result.byMonthId.get('m2')!['cold-price'];
    expect(m2Cold.payableFromCurrentBillQty).toBe(12);
    expect(m2Cold.payableAmount).toBe(120);
    expect(m2Cold.notPayableQty).toBe(0);
    expect(m2Cold.notPayableAmount).toBe(0);
    expect(m2Cold.runningBalanceQty).toBe(0);

    const hotSummary = result.summaries.find((s) => s.quantityColumnId === 'hot-qty')!;
    expect(hotSummary.totalDeclaredQty).toBe(8);
    expect(hotSummary.totalBilledQty).toBe(24);
    expect(hotSummary.totalBilledAmount).toBe(720);
    expect(hotSummary.totalPayableQty).toBe(8);
    expect(hotSummary.totalPayableAmount).toBe(240);
    expect(hotSummary.remainingOverbilledQty).toBe(16);
    expect(hotSummary.remainingOverbilledAmount).toBe(480);
    expect(hotSummary.remainingUnbilledQty).toBe(0);

    const coldSummary = result.summaries.find((s) => s.quantityColumnId === 'cold-qty')!;
    expect(coldSummary.totalDeclaredQty).toBe(12);
    expect(coldSummary.totalBilledQty).toBe(12);
    expect(coldSummary.totalPayableQty).toBe(12);
    expect(coldSummary.totalPayableAmount).toBe(120);
    expect(coldSummary.remainingOverbilledQty).toBe(0);
    expect(coldSummary.remainingUnbilledQty).toBe(0);
  });

  it('keeps normal subsequent bills current-month-first without touching prior overbill pool', () => {
    const columns = [hotQtyCol, hotPriceCol];
    const months: ReconciliationMonthInput[] = [
      {
        id: 'm1',
        year: 2026,
        month: 1,
        cells: {
          'hot-qty': { amount: '24.00', declaredAmount: '4.00' },
          'hot-price': { amount: '720.00', declaredAmount: null },
        },
      },
      {
        id: 'm2',
        year: 2026,
        month: 2,
        cells: {
          'hot-qty': { amount: '5.00', declaredAmount: '5.00' },
          'hot-price': { amount: '160.00', declaredAmount: null },
        },
      },
    ];

    const result = computeUtilityReconciliations(columns, months);
    const m2Hot = result.byMonthId.get('m2')!['hot-price'];
    expect(m2Hot.payableQty).toBe(5);
    expect(m2Hot.payableAmount).toBe(160);
    expect(m2Hot.carryOverPayableQty).toBe(0);
    expect(m2Hot.runningBalanceQty).toBe(-20);

    const summary = result.summaries[0];
    expect(summary.totalPayableAmount).toBe(280);
    expect(summary.remainingOverbilledQty).toBe(20);
    expect(summary.remainingOverbilledAmount).toBe(600);
  });

  it('carries balances chronologically across years regardless of input order', () => {
    const columns = [coldQtyCol, coldPriceCol];
    const months: ReconciliationMonthInput[] = [
      // Intentionally out of order
      {
        id: 'jan-2026',
        year: 2026,
        month: 1,
        cells: {
          'cold-qty': { amount: '10.00', declaredAmount: '5.00' },
          'cold-price': { amount: '100.00', declaredAmount: null },
        },
      },
      {
        id: 'dec-2025',
        year: 2025,
        month: 12,
        cells: {
          'cold-qty': { amount: '0.00', declaredAmount: '5.00' },
          'cold-price': { amount: '0.00', declaredAmount: null },
        },
      },
    ];

    const result = computeUtilityReconciliations(columns, months);
    const jan = result.byMonthId.get('jan-2026')!['cold-price'];
    expect(jan.payableQty).toBe(10);
    expect(jan.payableAmount).toBe(100);
    expect(jan.notPayableQty).toBe(0);
    expect(jan.runningBalanceQty).toBe(0);
  });

  it('maintains penny-exact totals for repeating-decimal unit prices across FIFO drawdowns', () => {
    const columns = [hotQtyCol, hotPriceCol];
    const months: ReconciliationMonthInput[] = [
      {
        id: 'm1',
        year: 2026,
        month: 1,
        cells: {
          'hot-qty': { amount: '3.00', declaredAmount: '1.00' },
          'hot-price': { amount: '100.00', declaredAmount: null },
        },
      },
      {
        id: 'm2',
        year: 2026,
        month: 2,
        cells: {
          'hot-qty': { amount: '0.00', declaredAmount: '1.00' },
        },
      },
      {
        id: 'm3',
        year: 2026,
        month: 3,
        cells: {
          'hot-qty': { amount: '0.00', declaredAmount: '1.00' },
        },
      },
    ];

    const result = computeUtilityReconciliations(columns, months);
    const m1 = result.byMonthId.get('m1')!['hot-price'];
    const m2 = result.byMonthId.get('m2')!['hot-price'];
    const m3 = result.byMonthId.get('m3')!['hot-price'];

    expect(m1.payableAmount).toBe(33.33);
    expect(m1.notPayableAmount).toBe(66.67);
    expect(m2.payableAmount).toBe(33.34);
    expect(m3.payableAmount).toBe(33.33);

    const summary = result.summaries[0];
    expect(summary.totalPayableAmount).toBe(100);
    expect(summary.remainingOverbilledQty).toBe(0);
    expect(summary.remainingOverbilledAmount).toBe(0);
  });

  it('treats undeclared months as accepted/payable without altering carry-over pools', () => {
    const columns = [hotQtyCol, hotPriceCol];
    const months: ReconciliationMonthInput[] = [
      {
        id: 'm1',
        year: 2026,
        month: 1,
        cells: {
          'hot-qty': { amount: '10.00', declaredAmount: '4.00' },
          'hot-price': { amount: '300.00', declaredAmount: null },
        },
      },
      {
        id: 'm2',
        year: 2026,
        month: 2,
        cells: {
          'hot-qty': { amount: '8.00', declaredAmount: null },
          'hot-price': { amount: '240.00', declaredAmount: null },
        },
      },
    ];

    const result = computeUtilityReconciliations(columns, months);
    const m2 = result.byMonthId.get('m2')!['hot-price'];
    expect(m2.isAcceptedDefault).toBe(true);
    expect(m2.effectiveDeclaredQty).toBe(8);
    expect(m2.payableQty).toBe(8);
    expect(m2.payableAmount).toBe(240);
    expect(m2.notPayableQty).toBe(0);
    expect(m2.runningBalanceQty).toBe(-6);

    const summary = result.summaries[0];
    expect(summary.totalDeclaredQty).toBe(12);
    expect(summary.totalBilledQty).toBe(18);
    expect(summary.totalPayableAmount).toBe(360);
    expect(summary.remainingOverbilledQty).toBe(6);
    expect(summary.remainingOverbilledAmount).toBe(180);
  });
});
