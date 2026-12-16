import type {
  ColumnDTO,
  UtilityMonthReconciliationDTO,
  UtilityReconciliationSummaryDTO,
} from './types';

export interface ReconciliationMonthInput {
  id: string;
  year: number;
  month: number;
  cells: Record<string, { amount: string | null; declaredAmount: string | null } | undefined>;
}

export interface ReconciliationResult {
  byMonthId: Map<string, Record<string, UtilityMonthReconciliationDTO>>;
  summaries: UtilityReconciliationSummaryDTO[];
}

const EPSILON = 1e-9;

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function parseNonNegativeOrNull(raw: string | null | undefined): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const num = Number(raw);
  if (!Number.isFinite(num)) return null;
  return num < 0 ? 0 : num;
}

/**
 * Computes chronological utility consumption reconciliation across all defined months.
 * Uses Option A (running balance / carry-forward): past months' payable totals stay frozen,
 * overbilled quantities form a FIFO pool drawn down by later consumption, and unbilled
 * consumption carries forward as credit against later HOA bills.
 */
export function computeUtilityReconciliations(
  columns: ColumnDTO[],
  months: ReconciliationMonthInput[],
): ReconciliationResult {
  const byMonthId = new Map<string, Record<string, UtilityMonthReconciliationDTO>>();
  for (const m of months) {
    byMonthId.set(m.id, {});
  }

  const columnById = new Map(columns.map((c) => [c.id, c]));
  const reconciledPairs = columns
    .filter(
      (col): col is ColumnDTO & { correlatedCurrencyColumnId: string } =>
        col.dataType === 'number' &&
        col.reconcileConsumption &&
        Boolean(col.correlatedCurrencyColumnId),
    )
    .map((qtyCol) => {
      const priceCol = columnById.get(qtyCol.correlatedCurrencyColumnId);
      if (!priceCol || priceCol.dataType !== 'currency') return null;
      return { qtyCol, priceCol };
    })
    .filter(
      (
        pair,
      ): pair is {
        qtyCol: ColumnDTO & { correlatedCurrencyColumnId: string };
        priceCol: ColumnDTO;
      } => pair !== null,
    );

  if (reconciledPairs.length === 0) {
    return { byMonthId, summaries: [] };
  }

  const sortedMonths = [...months].sort((a, b) => a.year - b.year || a.month - b.month);
  const summaries: UtilityReconciliationSummaryDTO[] = [];

  for (const { qtyCol, priceCol } of reconciledPairs) {
    let unbilledConsumption = 0;
    const overbilledQueue: Array<{ qty: number; remainingAmount: number }> = [];
    let unpricedNotPayableAmount = 0;

    let totalDeclaredQty = 0;
    let totalBilledQty = 0;
    let totalBilledAmount = 0;
    let totalPayableQty = 0;
    let totalPayableAmount = 0;

    for (const m of sortedMonths) {
      const qtyCell = m.cells[qtyCol.id];
      const priceCell = m.cells[priceCol.id];

      const rawBilledQty = parseNonNegativeOrNull(qtyCell?.amount);
      const billedQty = rawBilledQty ?? 0;
      const rawBilledAmount = parseNonNegativeOrNull(priceCell?.amount);
      const billedAmount = rawBilledAmount ?? 0;

      const rawDeclaredQty = parseNonNegativeOrNull(qtyCell?.declaredAmount);
      const isAcceptedDefault = rawDeclaredQty === null;
      const effectiveDeclaredQty = isAcceptedDefault ? billedQty : rawDeclaredQty;

      // Step 1: Current-month-first matching
      const directMatchedQty = Math.min(billedQty, effectiveDeclaredQty);
      let remainingBilledQty = billedQty - directMatchedQty;
      let remainingDeclaredQty = effectiveDeclaredQty - directMatchedQty;

      // Step 2: Absorb prior unbilled consumption credit against current month's excess bill
      let coveredFromUnbilledQty = 0;
      if (remainingBilledQty > EPSILON && unbilledConsumption > EPSILON) {
        coveredFromUnbilledQty = Math.min(remainingBilledQty, unbilledConsumption);
        remainingBilledQty -= coveredFromUnbilledQty;
        unbilledConsumption -= coveredFromUnbilledQty;
        if (unbilledConsumption <= EPSILON) unbilledConsumption = 0;
      }

      const payableFromCurrentBillQty = directMatchedQty + coveredFromUnbilledQty;
      const notPayableFromCurrentBillQty = remainingBilledQty <= EPSILON ? 0 : remainingBilledQty;

      let unitPrice: number | null = null;
      let payableFromCurrentBillAmount = 0;
      let notPayableFromCurrentBillAmount = 0;

      if (billedQty > EPSILON) {
        unitPrice = billedAmount / billedQty;
        if (notPayableFromCurrentBillQty <= EPSILON) {
          payableFromCurrentBillAmount = billedAmount;
          notPayableFromCurrentBillAmount = 0;
        } else if (payableFromCurrentBillQty <= EPSILON) {
          payableFromCurrentBillAmount = 0;
          notPayableFromCurrentBillAmount = billedAmount;
        } else {
          payableFromCurrentBillAmount = round2(
            billedAmount * (payableFromCurrentBillQty / billedQty),
          );
          notPayableFromCurrentBillAmount = round2(billedAmount - payableFromCurrentBillAmount);
        }

        if (notPayableFromCurrentBillQty > EPSILON) {
          overbilledQueue.push({
            qty: notPayableFromCurrentBillQty,
            remainingAmount: notPayableFromCurrentBillAmount,
          });
        }
      } else if (billedAmount > 0) {
        unitPrice = null;
        if (!isAcceptedDefault && effectiveDeclaredQty <= EPSILON) {
          payableFromCurrentBillAmount = 0;
          notPayableFromCurrentBillAmount = billedAmount;
          unpricedNotPayableAmount = round2(unpricedNotPayableAmount + billedAmount);
        } else {
          payableFromCurrentBillAmount = billedAmount;
          notPayableFromCurrentBillAmount = 0;
        }
      }

      // Step 3: Draw remaining declared consumption FIFO from prior unpaid overbilled tranches
      let carryOverPayableQty = 0;
      let carryOverPayableAmount = 0;

      while (remainingDeclaredQty > EPSILON && overbilledQueue.length > 0) {
        const head = overbilledQueue[0];
        if (remainingDeclaredQty >= head.qty - EPSILON) {
          const takeQty = head.qty;
          const takeAmount = head.remainingAmount;
          overbilledQueue.shift();
          remainingDeclaredQty = Math.max(0, remainingDeclaredQty - takeQty);
          carryOverPayableQty += takeQty;
          carryOverPayableAmount = round2(carryOverPayableAmount + takeAmount);
        } else {
          const takeQty = remainingDeclaredQty;
          const takeAmount = round2(head.remainingAmount * (takeQty / head.qty));
          head.qty -= takeQty;
          head.remainingAmount = round2(head.remainingAmount - takeAmount);
          remainingDeclaredQty = 0;
          carryOverPayableQty += takeQty;
          carryOverPayableAmount = round2(carryOverPayableAmount + takeAmount);
        }
      }

      if (remainingDeclaredQty > EPSILON) {
        unbilledConsumption += remainingDeclaredQty;
      }

      const payableQty = round2(payableFromCurrentBillQty + carryOverPayableQty);
      const payableAmount = round2(payableFromCurrentBillAmount + carryOverPayableAmount);
      const notPayableQty = round2(notPayableFromCurrentBillQty);
      const notPayableAmount = round2(notPayableFromCurrentBillAmount);
      const remainingOverbilledNow = overbilledQueue.reduce((sum, item) => sum + item.qty, 0);
      const runningBalanceQty = round2(unbilledConsumption - remainingOverbilledNow);

      const monthRecord = byMonthId.get(m.id)!;
      monthRecord[priceCol.id] = {
        quantityColumnId: qtyCol.id,
        currencyColumnId: priceCol.id,
        unit: qtyCol.unit?.trim() || null,
        billedQty: round2(billedQty),
        declaredQty: rawDeclaredQty === null ? null : round2(rawDeclaredQty),
        effectiveDeclaredQty: round2(effectiveDeclaredQty),
        isAcceptedDefault,
        billedAmount: round2(billedAmount),
        unitPrice,
        payableFromCurrentBillQty: round2(payableFromCurrentBillQty),
        payableFromCurrentBillAmount: round2(payableFromCurrentBillAmount),
        carryOverPayableQty: round2(carryOverPayableQty),
        carryOverPayableAmount: round2(carryOverPayableAmount),
        payableQty,
        payableAmount,
        notPayableQty,
        notPayableAmount,
        runningBalanceQty,
      };

      totalDeclaredQty += effectiveDeclaredQty;
      totalBilledQty += billedQty;
      totalBilledAmount = round2(totalBilledAmount + billedAmount);
      totalPayableQty += payableQty;
      totalPayableAmount = round2(totalPayableAmount + payableAmount);
    }

    const remainingOverbilledQty = round2(overbilledQueue.reduce((sum, item) => sum + item.qty, 0));
    const remainingOverbilledAmount = round2(
      overbilledQueue.reduce((sum, item) => sum + item.remainingAmount, 0) +
        unpricedNotPayableAmount,
    );
    const remainingUnbilledQty = round2(unbilledConsumption);

    summaries.push({
      quantityColumnId: qtyCol.id,
      quantityColumnName: qtyCol.name,
      currencyColumnId: priceCol.id,
      currencyColumnName: priceCol.name,
      unit: qtyCol.unit?.trim() || null,
      totalDeclaredQty: round2(totalDeclaredQty),
      totalBilledQty: round2(totalBilledQty),
      totalBilledAmount: round2(totalBilledAmount),
      totalPayableQty: round2(totalPayableQty),
      totalPayableAmount: round2(totalPayableAmount),
      remainingOverbilledQty,
      remainingOverbilledAmount,
      remainingUnbilledQty,
    });
  }

  return { byMonthId, summaries };
}
