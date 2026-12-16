import { useState, type FormEvent } from 'react';
import {
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Columns3,
  Droplets,
  FileSpreadsheet,
  FolderOpen,
  Info,
  Receipt,
  Trash2,
  Zap,
} from 'lucide-react';
import { api, ApiError } from '../lib/api';
import {
  formatAmount,
  formatCompactUnitPrice,
  formatCurrency,
  formatMonthName,
  formatMonthYear,
  formatNumberValue,
  formatShortMonthName,
  formatUnitPrice,
} from '../lib/format';
import {
  calculateRowTotals,
  calculateUnitPriceBreakdown,
  getCorrelatedNumberColumnByCurrencyId,
} from '../lib/ledger';
import type { ColumnDTO, LedgerResponse, MonthRowDTO } from '../../shared/types';
import { ColumnsModal } from './ColumnsModal';
import { CellEditModal } from './CellEditModal';
import { MonthDrawer, type DrawerTab } from './MonthDrawer';
import type { PreviewFile } from './FilePreviewModal';

interface LedgerTableProps {
  ledger: LedgerResponse;
  onChangeYear: (year: number) => void;
  onRefresh: () => Promise<void>;
  onPreviewFile: (file: PreviewFile) => void;
}

export function LedgerTable({
  ledger,
  onChangeYear,
  onRefresh,
  onPreviewFile,
}: LedgerTableProps) {
  const canEdit = ledger.role === 'admin' || ledger.role === 'user';

  const [columnsModalOpen, setColumnsModalOpen] = useState(false);
  const [addMonthOpen, setAddMonthOpen] = useState(false);
  const [newMonthYear, setNewMonthYear] = useState(ledger.year);
  const [newMonthNum, setNewMonthNum] = useState(new Date().getMonth() + 1);
  const [newMonthNotes, setNewMonthNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [editingCell, setEditingCell] = useState<{
    monthRow: MonthRowDTO;
    column: ColumnDTO;
  } | null>(null);

  const [drawerState, setDrawerState] = useState<{
    monthId: string;
    tab: DrawerTab;
  } | null>(null);

  const activeDrawerMonth = drawerState
    ? ledger.months.find((m) => m.id === drawerState.monthId) ?? null
    : null;

  const correlatedNumberByCurrencyId = getCorrelatedNumberColumnByCurrencyId(ledger.columns);

  // Yearly KPI calculations across payable currency columns using month-level payment status
  let yearlyTotalPayable = 0;
  let yearlyTotalPaid = 0;

  for (const row of ledger.months) {
    const { totalPayable, totalPaid } = calculateRowTotals(
      ledger.columns,
      row.cells,
      row.paymentStatus,
      row.reconciliation,
    );
    yearlyTotalPayable += totalPayable;
    yearlyTotalPaid += totalPaid;
  }
  const yearlyTotalUnpaid = yearlyTotalPayable - yearlyTotalPaid;

  async function handleToggleMonthStatus(row: MonthRowDTO) {
    if (!canEdit || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.months.update(ledger.home.id, row.id, {
        paymentStatus: row.paymentStatus === 'paid' ? 'unpaid' : 'paid',
      });
      await onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update month payment status');
    } finally {
      setBusy(false);
    }
  }

  async function handleAddMonth(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.months.create(ledger.home.id, {
        year: newMonthYear,
        month: newMonthNum,
        notes: newMonthNotes.trim() || null,
      });
      setAddMonthOpen(false);
      setNewMonthNotes('');
      if (newMonthYear !== ledger.year) {
        onChangeYear(newMonthYear);
      } else {
        await onRefresh();
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create month');
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteMonth(row: MonthRowDTO) {
    if (
      !window.confirm(
        `Delete ${formatMonthYear(row.year, row.month)} and all its cells, meter photos, and payment proofs?`,
      )
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.months.delete(ledger.home.id, row.id);
      if (drawerState?.monthId === row.id) {
        setDrawerState(null);
      }
      await onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete month');
    } finally {
      setBusy(false);
    }
  }

  function renderCellContent(row: MonthRowDTO, col: ColumnDTO) {
    const cell = row.cells[col.id];

    const isReconciledQty =
      col.dataType === 'number' &&
      col.reconcileConsumption &&
      Boolean(col.correlatedCurrencyColumnId);
    const qtyRec = isReconciledQty
      ? row.reconciliation[col.correlatedCurrencyColumnId!]
      : undefined;

    const currencyRec = col.dataType === 'currency' ? row.reconciliation[col.id] : undefined;

    const displayValue =
      col.dataType === 'currency'
        ? cell?.amount != null
          ? formatAmount(cell.amount)
          : '—'
        : col.dataType === 'number'
          ? formatNumberValue(cell?.amount)
          : cell?.textValue || '—';

    const valueTitle =
      col.dataType === 'currency'
        ? cell?.amount != null
          ? formatCurrency(cell.amount, ledger.home.currency)
          : undefined
        : col.dataType === 'number' && col.unit && cell?.amount != null
          ? formatNumberValue(cell.amount, col.unit)
          : undefined;

    const valueWeight = col.isPayable
      ? 'font-semibold text-slate-900 dark:text-slate-100'
      : 'font-medium text-slate-700 dark:text-slate-300';
    const valueLayout =
      col.dataType === 'text' ? 'max-w-[110px] break-words' : 'tabular-nums whitespace-nowrap';
    const breakdown =
      col.dataType === 'currency'
        ? calculateUnitPriceBreakdown(col, correlatedNumberByCurrencyId.get(col.id), row.cells)
        : null;

    const showRealPrice = Boolean(
      currencyRec &&
        (currencyRec.notPayableAmount > 0 ||
          currencyRec.carryOverPayableAmount > 0 ||
          (currencyRec.declaredQty !== null && currencyRec.unitPrice !== null)),
    );

    const realPriceTitle = currencyRec
      ? [
          `Payable: ${formatCurrency(currencyRec.payableAmount, ledger.home.currency)} (${formatNumberValue(currencyRec.payableQty, currencyRec.unit)})`,
          `Billed: ${formatCurrency(currencyRec.billedAmount, ledger.home.currency)} (${formatNumberValue(currencyRec.billedQty, currencyRec.unit)})`,
          currencyRec.notPayableAmount > 0
            ? `Not paid: ${formatCurrency(currencyRec.notPayableAmount, ledger.home.currency)} (${formatNumberValue(currencyRec.notPayableQty, currencyRec.unit)})`
            : null,
          currencyRec.carryOverPayableAmount > 0
            ? `Includes ${formatCurrency(currencyRec.carryOverPayableAmount, ledger.home.currency)} (${formatNumberValue(currencyRec.carryOverPayableQty, currencyRec.unit)} from prior overbill)`
            : null,
        ]
          .filter(Boolean)
          .join(' • ')
      : undefined;

    const overQtyLabel =
      isReconciledQty && qtyRec && cell?.declaredAmount != null && qtyRec.notPayableQty > 0
        ? `(${formatNumberValue(qtyRec.notPayableQty)} over)`
        : null;

    let qtyStatusBadge: { label: string; className: string } | null = null;
    if (isReconciledQty && qtyRec && cell?.declaredAmount != null && qtyRec.notPayableQty <= 0) {
      if (qtyRec.carryOverPayableQty > 0) {
        qtyStatusBadge = {
          label: `+${formatNumberValue(qtyRec.carryOverPayableQty)} pool`,
          className: 'text-indigo-700 dark:text-indigo-400',
        };
      } else if (qtyRec.effectiveDeclaredQty <= qtyRec.billedQty) {
        qtyStatusBadge = {
          label: '✓',
          className: 'text-emerald-700 dark:text-emerald-400',
        };
      }
    }

    return (
      <div className="space-y-0.5">
        <div
          className={`flex ${overQtyLabel || breakdown ? 'items-start' : 'items-center'} justify-between gap-1`}
        >
          <span title={valueTitle} className={`${valueWeight} ${valueLayout}`}>
            {displayValue}
          </span>
          {(overQtyLabel || breakdown || cell?.note) && (
            <div className="flex items-center gap-1 shrink-0">
              {overQtyLabel && (
                <span className="text-[9.5px] leading-tight font-semibold text-amber-700 dark:text-amber-400 tabular-nums whitespace-nowrap">
                  {overQtyLabel}
                </span>
              )}
              {breakdown && (
                <span
                  title={`${breakdown.sourceColumnName}: ${formatUnitPrice(breakdown.unitPrice, ledger.home.currency, breakdown.unit)}`}
                  className="text-[9.5px] leading-tight text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap"
                >
                  ({formatCompactUnitPrice(breakdown.unitPrice, breakdown.unit)})
                </span>
              )}
              {cell?.note && (
                <span title={cell.note} className="h-1.5 w-1.5 rounded-full bg-indigo-400 shrink-0" />
              )}
            </div>
          )}
        </div>

        {isReconciledQty && qtyRec && (
          cell?.declaredAmount != null ? (
            <div className="flex items-center justify-between gap-1 text-[9.5px] leading-tight tabular-nums whitespace-nowrap">
              <span className="text-slate-600 dark:text-slate-400">Real: {formatNumberValue(cell.declaredAmount)}</span>
              {qtyStatusBadge && (
                <span className={`font-semibold ${qtyStatusBadge.className}`}>
                  {qtyStatusBadge.label}
                </span>
              )}
            </div>
          ) : qtyRec.billedQty > 0 ? (
            <div className="text-[9.5px] leading-tight text-slate-400 dark:text-slate-500 whitespace-nowrap">
              Accepted
            </div>
          ) : null
        )}

        {showRealPrice && currencyRec && (
          <div
            title={realPriceTitle}
            className="text-[9.5px] leading-tight text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap"
          >
            Real: {formatAmount(currencyRec.payableAmount)}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1920px] px-3 py-5 sm:px-4 space-y-6">
      {/* Header & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">{ledger.home.name}</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {ledger.home.address || 'Monthly HOA Fees, Utility Meters & Payment Proofs'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Year switcher */}
          <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xs">
            <button
              type="button"
              onClick={() => onChangeYear(ledger.year - 1)}
              className="px-2 py-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-l-lg cursor-pointer"
              title="Previous year"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <select
              aria-label="Select year"
              value={ledger.year}
              onChange={(e) => onChangeYear(Number(e.target.value))}
              className="bg-transparent px-2 py-1.5 text-sm font-semibold text-slate-800 dark:text-slate-100 focus:outline-none"
            >
              {ledger.availableYears.map((y) => (
                <option key={y} value={y} className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">
                  {y}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => onChangeYear(ledger.year + 1)}
              className="px-2 py-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-r-lg cursor-pointer"
              title="Next year"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {canEdit && (
            <>
              <button
                type="button"
                onClick={() => setColumnsModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 shadow-2xs hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Columns3 className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                Manage Columns
              </button>
              <button
                type="button"
                onClick={() => {
                  setNewMonthYear(ledger.year);
                  setAddMonthOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700 cursor-pointer"
              >
                <CalendarPlus className="h-4 w-4" />
                Add Month
              </button>
            </>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 dark:border-red-800/80 bg-red-50 dark:bg-red-950/50 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Yearly KPI strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Payable ({ledger.year})</div>
          <div className="mt-1 text-lg font-bold text-slate-900 dark:text-slate-100">
            {formatCurrency(yearlyTotalPayable, ledger.home.currency)}
          </div>
        </div>
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/40 dark:bg-emerald-950/30 p-4 shadow-2xs">
          <div className="text-xs font-medium text-emerald-700 dark:text-emerald-400">Total Paid</div>
          <div className="mt-1 text-lg font-bold text-emerald-800 dark:text-emerald-300">
            {formatCurrency(yearlyTotalPaid, ledger.home.currency)}
          </div>
        </div>
        <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/40 dark:bg-amber-950/30 p-4 shadow-2xs">
          <div className="text-xs font-medium text-amber-700 dark:text-amber-400">Remaining Unpaid</div>
          <div className="mt-1 text-lg font-bold text-amber-800 dark:text-amber-300">
            {formatCurrency(yearlyTotalUnpaid, ledger.home.currency)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Months Recorded</div>
          <div className="mt-1 text-lg font-bold text-slate-900 dark:text-slate-100">{ledger.months.length}</div>
        </div>
      </div>

      {/* All-Time Utility Reconciliation Strip */}
      {ledger.utilitySummaries.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            All-Time Utility Reconciliation (All Years)
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {ledger.utilitySummaries.map((summary) => {
              const isOverbilled = summary.remainingOverbilledQty > 0;
              const isUnbilled = !isOverbilled && summary.remainingUnbilledQty > 0;
              const statusPill = isOverbilled
                ? {
                    label: `Overbilled: +${formatNumberValue(summary.remainingOverbilledQty, summary.unit)}`,
                    className:
                      'border-amber-200 dark:border-amber-800/80 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300',
                  }
                : isUnbilled
                  ? {
                      label: `Unbilled: ${formatNumberValue(summary.remainingUnbilledQty, summary.unit)}`,
                      className:
                        'border-sky-200 dark:border-sky-800/80 bg-sky-50 dark:bg-sky-950/50 text-sky-800 dark:text-sky-300',
                    }
                  : {
                      label: 'Balanced',
                      className:
                        'border-emerald-200 dark:border-emerald-800/80 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300',
                    };

              return (
                <div
                  key={summary.quantityColumnId}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-2xs space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {summary.quantityColumnName}
                      </div>
                      <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                        Linked to {summary.currencyColumnName}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusPill.className}`}
                    >
                      {statusPill.label}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-x-4 gap-y-1 border-t border-slate-100 dark:border-slate-800 pt-2 text-xs">
                    <div className="flex justify-between text-slate-600 dark:text-slate-400">
                      <span>Declared:</span>
                      <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                        {formatNumberValue(summary.totalDeclaredQty, summary.unit)}
                      </span>
                    </div>
                    <div className="flex justify-between text-slate-600 dark:text-slate-400">
                      <span>HOA Billed:</span>
                      <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                        {formatNumberValue(summary.totalBilledQty, summary.unit)}
                      </span>
                    </div>
                    <div className="flex justify-between text-slate-600 dark:text-slate-400">
                      <span>Payable:</span>
                      <span className="font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {formatCurrency(summary.totalPayableAmount, ledger.home.currency)}
                      </span>
                    </div>
                    {isOverbilled ? (
                      <div className="flex justify-between text-amber-700 dark:text-amber-400">
                        <span>Overbilled:</span>
                        <span className="font-semibold tabular-nums">
                          {formatCurrency(summary.remainingOverbilledAmount, ledger.home.currency)}
                        </span>
                      </div>
                    ) : isUnbilled ? (
                      <div className="flex justify-between text-sky-700 dark:text-sky-400">
                        <span>Unbilled credit:</span>
                        <span className="font-semibold tabular-nums">
                          {formatNumberValue(summary.remainingUnbilledQty, summary.unit)}
                        </span>
                      </div>
                    ) : (
                      <div className="flex justify-between text-slate-600 dark:text-slate-400">
                        <span>Billed total:</span>
                        <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                          {formatCurrency(summary.totalBilledAmount, ledger.home.currency)}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Add Month Inline Form Modal */}
      {addMonthOpen && canEdit && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
          onClick={() => setAddMonthOpen(false)}
        >
          <form
            onSubmit={handleAddMonth}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 dark:border dark:border-slate-800 p-5 shadow-xl space-y-4"
          >
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Add Month</h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Year</label>
                <input
                  type="number"
                  min={2000}
                  max={2100}
                  required
                  value={newMonthYear}
                  onChange={(e) => setNewMonthYear(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Month</label>
                <select
                  value={newMonthNum}
                  onChange={(e) => setNewMonthNum(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-3 py-1.5 text-sm"
                >
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                    <option key={m} value={m}>
                      {formatMonthName(m)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Notes (optional)
              </label>
              <input
                type="text"
                value={newMonthNotes}
                onChange={(e) => setNewMonthNotes(e.target.value)}
                placeholder="Statement note"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-3 py-1.5 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAddMonthOpen(false)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
              >
                {busy ? 'Adding...' : 'Create Month'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Main Monthly HOA Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
        {ledger.months.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              No monthly entries recorded for {ledger.year}.
            </p>
            {canEdit && (
              <button
                type="button"
                onClick={() => {
                  setNewMonthYear(ledger.year);
                  setAddMonthOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
              >
                <CalendarPlus className="h-4 w-4" />
                Add First Month for {ledger.year}
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-[11px]">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-800/70 text-[10px] font-semibold leading-[1.15] text-slate-600 dark:text-slate-300">
                  <th className="sticky left-0 z-10 bg-slate-50 dark:bg-slate-800 px-1.5 py-1.5 border-r border-slate-200 dark:border-slate-800">
                    Month
                  </th>

                  {ledger.columns.map((col) => (
                    <th
                      key={col.id}
                      title={!col.isPayable && col.nonPayableReason ? `Not to be paid: ${col.nonPayableReason}` : undefined}
                      className="px-1.5 py-1.5 border-r border-slate-200 dark:border-slate-800"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-x-1 gap-y-0.5">
                        <span className="inline-flex items-center gap-1 text-slate-800 dark:text-slate-200 break-words">
                          {col.name}
                          {!col.isPayable && col.nonPayableReason && (
                            <Info className="h-3 w-3 shrink-0 text-amber-600 dark:text-amber-400" />
                          )}
                        </span>
                        {col.unit && (
                          <span className="rounded bg-slate-200/70 dark:bg-slate-700/80 px-1 py-0 text-[8.5px] font-medium leading-tight text-slate-600 dark:text-slate-300">
                            {col.unit}
                          </span>
                        )}
                      </div>
                    </th>
                  ))}

                  <th className="px-1.5 py-1.5 border-r border-slate-200 dark:border-slate-800">
                    Total Billed
                  </th>
                  <th className="px-1.5 py-1.5 border-r border-slate-200 dark:border-slate-800">
                    Total Payable
                  </th>
                  <th className="px-1.5 py-1.5 border-r border-slate-200 dark:border-slate-800">
                    Status
                  </th>
                  <th
                    title="Meters & HOA Docs"
                    className="px-1.5 py-1.5 border-r border-slate-200 dark:border-slate-800"
                  >
                    Docs
                  </th>
                  <th title="Payment Proofs" className="px-1.5 py-1.5">
                    Proofs
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {ledger.months.map((row) => {
                  const { totalBilled, totalPayable } = calculateRowTotals(
                    ledger.columns,
                    row.cells,
                    row.paymentStatus,
                    row.reconciliation,
                  );

                  const waterCount = row.documents.filter((d) => d.category === 'water_meter').length;
                  const elecCount = row.documents.filter(
                    (d) => d.category === 'electricity_meter',
                  ).length;
                  const hoaCount = row.documents.filter((d) => d.category === 'hoa_breakdown').length;
                  const otherCount = row.documents.filter((d) => d.category === 'other').length;

                  return (
                    <tr key={row.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition">
                      <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 px-1.5 py-1.5 border-r border-slate-200 dark:border-slate-800 align-top">
                        <div className="flex items-start justify-between gap-0.5">
                          <button
                            type="button"
                            onClick={() => setDrawerState({ monthId: row.id, tab: 'notes' })}
                            title={formatMonthYear(row.year, row.month)}
                            className="text-left group cursor-pointer"
                          >
                            <div className="font-semibold leading-tight text-slate-900 dark:text-slate-100 whitespace-nowrap group-hover:text-indigo-600 dark:group-hover:text-indigo-400">
                              {formatShortMonthName(row.month)}
                            </div>
                            <div className="text-[9px] leading-tight text-slate-400 dark:text-slate-500">{row.year}</div>
                          </button>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => handleDeleteMonth(row)}
                              title="Delete month"
                              className="rounded p-0.5 shrink-0 text-slate-300 dark:text-slate-600 hover:bg-red-50 dark:hover:bg-red-950/50 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                            >
                              <Trash2 className="h-2.5 w-2.5" />
                            </button>
                          )}
                        </div>
                      </td>

                      {ledger.columns.map((col) => (
                        <td
                          key={col.id}
                          onClick={() => setEditingCell({ monthRow: row, column: col })}
                          className="px-1.5 py-1.5 border-r border-slate-200 dark:border-slate-800 align-top cursor-pointer bg-white dark:bg-slate-900 hover:ring-2 hover:ring-inset hover:ring-indigo-400 dark:hover:ring-indigo-500 transition"
                        >
                          {renderCellContent(row, col)}
                        </td>
                      ))}

                      <td className="px-1.5 py-1.5 border-r border-slate-200 dark:border-slate-800 align-top">
                        <div className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
                          {formatCurrency(totalBilled, ledger.home.currency)}
                        </div>
                      </td>

                      <td className="px-1.5 py-1.5 border-r border-slate-200 dark:border-slate-800 align-top">
                        <div className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
                          {formatCurrency(totalPayable, ledger.home.currency)}
                        </div>
                      </td>

                      <td className="px-1.5 py-1.5 border-r border-slate-200 dark:border-slate-800 align-top">
                        {canEdit ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleToggleMonthStatus(row)}
                            title={
                              row.paymentStatus === 'paid'
                                ? 'Click to mark as Unpaid'
                                : 'Click to mark as Paid'
                            }
                            className={`inline-flex items-center gap-0.5 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold transition cursor-pointer disabled:opacity-60 ${
                              row.paymentStatus === 'paid'
                                ? 'border-emerald-200 dark:border-emerald-800/80 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50'
                                : 'border-amber-200 dark:border-amber-800/80 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50'
                            }`}
                          >
                            {row.paymentStatus === 'paid' ? (
                              <>
                                <CheckCircle2 className="h-2.5 w-2.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                Paid
                              </>
                            ) : (
                              <>
                                <Clock className="h-2.5 w-2.5 text-amber-600 dark:text-amber-400 shrink-0" />
                                Unpaid
                              </>
                            )}
                          </button>
                        ) : (
                          <span
                            className={`inline-flex items-center gap-0.5 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold ${
                              row.paymentStatus === 'paid'
                                ? 'border-emerald-200 dark:border-emerald-800/80 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300'
                                : 'border-amber-200 dark:border-amber-800/80 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300'
                            }`}
                          >
                            {row.paymentStatus === 'paid' ? (
                              <>
                                <CheckCircle2 className="h-2.5 w-2.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                Paid
                              </>
                            ) : (
                              <>
                                <Clock className="h-2.5 w-2.5 text-amber-600 dark:text-amber-400 shrink-0" />
                                Unpaid
                              </>
                            )}
                          </span>
                        )}
                      </td>

                      <td className="px-1.5 py-1.5 border-r border-slate-200 dark:border-slate-800 align-top">
                        <button
                          type="button"
                          onClick={() => setDrawerState({ monthId: row.id, tab: 'documents' })}
                          className="flex flex-wrap gap-0.5 text-left cursor-pointer"
                        >
                          <span
                            title="Water meter photos"
                            className={`inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[9.5px] font-medium ${
                              waterCount > 0
                                ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800/80'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500'
                            }`}
                          >
                            <Droplets className="h-2.5 w-2.5" />
                            {waterCount}
                          </span>
                          <span
                            title="Electricity meter photos"
                            className={`inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[9.5px] font-medium ${
                              elecCount > 0
                                ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/80'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500'
                            }`}
                          >
                            <Zap className="h-2.5 w-2.5" />
                            {elecCount}
                          </span>
                          <span
                            title="HOA breakdown docs"
                            className={`inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[9.5px] font-medium ${
                              hoaCount > 0
                                ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/80'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500'
                            }`}
                          >
                            <FileSpreadsheet className="h-2.5 w-2.5" />
                            {hoaCount}
                          </span>
                          {otherCount > 0 && (
                            <span
                              title="Other documents"
                              className="inline-flex items-center gap-0.5 rounded bg-slate-100 dark:bg-slate-800 px-1 py-0.5 text-[9.5px] font-medium text-slate-700 dark:text-slate-300"
                            >
                              <FolderOpen className="h-2.5 w-2.5" />
                              {otherCount}
                            </span>
                          )}
                        </button>
                      </td>

                      <td className="px-1.5 py-1.5 align-top">
                        <button
                          type="button"
                          onClick={() => setDrawerState({ monthId: row.id, tab: 'payments' })}
                          title={
                            row.paymentProofs.length === 0
                              ? canEdit
                                ? 'Add payment proof'
                                : 'No payment proofs'
                              : `${row.paymentProofs.length} payment ${row.paymentProofs.length === 1 ? 'proof' : 'proofs'}`
                          }
                          className={`inline-flex items-center gap-0.5 rounded border px-1.5 py-0.5 text-[10px] font-medium whitespace-nowrap transition cursor-pointer ${
                            row.paymentProofs.length > 0
                              ? 'border-emerald-200 dark:border-emerald-800/80 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-indigo-300 dark:hover:border-indigo-700 hover:text-indigo-700 dark:hover:text-indigo-300'
                          }`}
                        >
                          <Receipt className="h-2.5 w-2.5 shrink-0" />
                          {row.paymentProofs.length === 0
                            ? canEdit
                              ? '+'
                              : '0'
                            : row.paymentProofs.length}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ColumnsModal
        open={columnsModalOpen}
        homeId={ledger.home.id}
        columns={ledger.columns}
        onClose={() => setColumnsModalOpen(false)}
        onUpdated={onRefresh}
      />

      <CellEditModal
        open={Boolean(editingCell)}
        homeId={ledger.home.id}
        currency={ledger.home.currency}
        canEdit={canEdit}
        monthRow={editingCell?.monthRow ?? null}
        column={editingCell?.column ?? null}
        onClose={() => setEditingCell(null)}
        onSaved={onRefresh}
        onPreviewFile={onPreviewFile}
      />

      <MonthDrawer
        open={Boolean(activeDrawerMonth)}
        initialTab={drawerState?.tab ?? 'documents'}
        homeId={ledger.home.id}
        currency={ledger.home.currency}
        canEdit={canEdit}
        monthRow={activeDrawerMonth}
        columns={ledger.columns}
        onClose={() => setDrawerState(null)}
        onUpdated={onRefresh}
        onPreviewFile={onPreviewFile}
      />
    </div>
  );
}
