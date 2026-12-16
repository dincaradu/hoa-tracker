import { useEffect, useState, type FormEvent } from 'react';
import { FileCheck2, X } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { formatCurrency, formatMonthYear, formatNumberValue } from '../lib/format';
import type {
  CellDTO,
  ColumnDTO,
  MonthRowDTO,
  PaymentProofDTO,
  UtilityMonthReconciliationDTO,
} from '../../shared/types';
import type { PreviewFile } from './FilePreviewModal';

interface CellEditModalProps {
  open: boolean;
  homeId: string;
  currency: string;
  canEdit: boolean;
  monthRow: MonthRowDTO | null;
  column: ColumnDTO | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onPreviewFile: (file: PreviewFile) => void;
}

export function CellEditModal({
  open,
  homeId,
  currency,
  canEdit,
  monthRow,
  column,
  onClose,
  onSaved,
  onPreviewFile,
}: CellEditModalProps) {
  const [amount, setAmount] = useState('');
  const [declaredAmount, setDeclaredAmount] = useState('');
  const [textValue, setTextValue] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const existingCell: CellDTO | undefined =
    monthRow && column ? monthRow.cells[column.id] : undefined;

  useEffect(() => {
    if (!open || !column) return;
    setAmount(existingCell?.amount ?? '');
    setDeclaredAmount(existingCell?.declaredAmount ?? '');
    setTextValue(existingCell?.textValue ?? '');
    setNote(existingCell?.note ?? '');
    setError(null);
  }, [open, column, existingCell]);

  if (!open || !monthRow || !column) return null;

  const isReconciledQtyCol =
    column.dataType === 'number' &&
    column.reconcileConsumption &&
    Boolean(column.correlatedCurrencyColumnId);

  const reconciliation: UtilityMonthReconciliationDTO | undefined = isReconciledQtyCol
    ? monthRow.reconciliation[column.correlatedCurrencyColumnId!]
    : column.dataType === 'currency'
      ? monthRow.reconciliation[column.id]
      : undefined;

  const linkedProofs: PaymentProofDTO[] = monthRow.paymentProofs.filter((p) =>
    p.columnIds.includes(column.id),
  );

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!canEdit || !monthRow || !column) return;
    setError(null);
    setBusy(true);
    try {
      await api.months.upsertCell(homeId, monthRow.id, column.id, {
        amount: column.dataType === 'text' ? null : amount.trim() === '' ? null : amount.trim(),
        declaredAmount: isReconciledQtyCol
          ? declaredAmount.trim() === ''
            ? null
            : declaredAmount.trim()
          : undefined,
        textValue: column.dataType === 'text' ? textValue.trim() || null : null,
        note: note.trim() || null,
      });
      await onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save cell');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-2xl bg-white dark:bg-slate-900 dark:border dark:border-slate-800 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{column.name}</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {formatMonthYear(monthRow.year, monthRow.month)}
              {column.unit ? ` • Unit: ${column.unit}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 dark:text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div className="rounded-lg border border-red-200 dark:border-red-800/80 bg-red-50 dark:bg-red-950/50 px-3 py-2 text-sm text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {!column.isPayable && column.nonPayableReason && (
            <div className="rounded-lg border border-amber-200 dark:border-amber-800/80 bg-amber-50/70 dark:bg-amber-950/50 px-3 py-2 text-xs text-amber-900 dark:text-amber-300">
              <span className="font-semibold">Not to be paid:</span>{' '}
              <span className="whitespace-pre-wrap">{column.nonPayableReason}</span>
            </div>
          )}

          {column.dataType === 'text' ? (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Value</label>
              <input
                type="text"
                disabled={!canEdit}
                value={textValue}
                onChange={(e) => setTextValue(e.target.value)}
                placeholder="Enter text value"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-3 py-2 text-sm disabled:bg-slate-50 dark:disabled:bg-slate-800/60 dark:disabled:text-slate-400 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {column.dataType === 'currency'
                    ? `Amount (${currency})`
                    : isReconciledQtyCol
                      ? `HOA Billed Quantity${column.unit ? ` (${column.unit})` : ''}`
                      : `Reading / Value${column.unit ? ` (${column.unit})` : ''}`}
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={isReconciledQtyCol ? '0' : undefined}
                  disabled={!canEdit}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-3 py-2 text-sm disabled:bg-slate-50 dark:disabled:bg-slate-800/60 dark:disabled:text-slate-400 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              {isReconciledQtyCol && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    My Declared Consumption{column.unit ? ` (${column.unit})` : ''}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    disabled={!canEdit}
                    value={declaredAmount}
                    onChange={(e) => setDeclaredAmount(e.target.value)}
                    placeholder="Leave blank to accept HOA billed"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-3 py-2 text-sm disabled:bg-slate-50 dark:disabled:bg-slate-800/60 dark:disabled:text-slate-400 focus:border-indigo-500 focus:outline-none"
                  />
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Leave blank to treat the HOA billed quantity as accepted/payable. Enter 0 if you had no consumption.
                  </p>
                </div>
              )}
            </div>
          )}

          {reconciliation && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 p-3 space-y-1.5 text-xs">
              <div className="font-semibold text-slate-700 dark:text-slate-200">Consumption Reconciliation (This Month)</div>
              <div className="flex justify-between text-slate-700 dark:text-slate-300">
                <span>Payable:</span>
                <span className="font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {formatNumberValue(reconciliation.payableQty, reconciliation.unit)} /{' '}
                  {formatCurrency(reconciliation.payableAmount, currency)}
                </span>
              </div>
              {reconciliation.notPayableAmount > 0 && (
                <div className="flex justify-between text-amber-700 dark:text-amber-400">
                  <span>Not to be paid:</span>
                  <span className="font-semibold tabular-nums">
                    {formatNumberValue(reconciliation.notPayableQty, reconciliation.unit)} /{' '}
                    {formatCurrency(reconciliation.notPayableAmount, currency)}
                  </span>
                </div>
              )}
              {reconciliation.carryOverPayableQty > 0 && (
                <div className="flex justify-between text-indigo-700 dark:text-indigo-400">
                  <span>From prior overbill:</span>
                  <span className="font-semibold tabular-nums">
                    {formatNumberValue(reconciliation.carryOverPayableQty, reconciliation.unit)} /{' '}
                    {formatCurrency(reconciliation.carryOverPayableAmount, currency)}
                  </span>
                </div>
              )}
              <div className="flex justify-between border-t border-slate-200 dark:border-slate-700 pt-1 text-slate-600 dark:text-slate-400">
                <span>All-time balance as of this month:</span>
                <span className="font-medium tabular-nums">
                  {reconciliation.runningBalanceQty < 0
                    ? `Overbilled ${formatNumberValue(Math.abs(reconciliation.runningBalanceQty), reconciliation.unit)}`
                    : reconciliation.runningBalanceQty > 0
                      ? `Unbilled ${formatNumberValue(reconciliation.runningBalanceQty, reconciliation.unit)}`
                      : 'Balanced'}
                </span>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Cell Note</label>
            <textarea
              rows={2}
              disabled={!canEdit}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional note (e.g. estimated reading, adjustment)"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-3 py-2 text-sm disabled:bg-slate-50 dark:disabled:bg-slate-800/60 dark:disabled:text-slate-400 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          {linkedProofs.length > 0 && (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/50 dark:bg-emerald-950/30 p-3 space-y-2">
              <div className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                <FileCheck2 className="h-3.5 w-3.5" />
                Linked Payment Proofs ({linkedProofs.length})
              </div>
              <div className="space-y-1.5">
                {linkedProofs.map((proof) => (
                  <button
                    key={proof.id}
                    type="button"
                    onClick={() =>
                      onPreviewFile({
                        url: proof.fileUrl,
                        name: proof.fileName,
                        mimeType: proof.mimeType,
                      })
                    }
                    className="flex w-full items-center justify-between rounded-lg border border-emerald-200 dark:border-emerald-800/70 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-left text-xs hover:bg-emerald-50 dark:hover:bg-emerald-900/40 cursor-pointer"
                  >
                    <span className="truncate font-medium text-slate-800 dark:text-slate-200">{proof.fileName}</span>
                    <span className="ml-2 shrink-0 text-slate-500 dark:text-slate-400">
                      {proof.amount ? formatCurrency(proof.amount, currency) : 'View'}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              {canEdit ? 'Cancel' : 'Close'}
            </button>
            {canEdit && (
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 cursor-pointer"
              >
                {busy ? 'Saving...' : 'Save Cell'}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
