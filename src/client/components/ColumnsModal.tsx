import { useState, type FormEvent } from 'react';
import { ArrowDown, ArrowUp, Check, Link2, Pencil, Plus, Trash2, X } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { getCorrelatedNumberColumnByCurrencyId } from '../lib/ledger';
import type { ColumnDTO, ColumnDataType } from '../../shared/types';

interface ColumnsModalProps {
  open: boolean;
  homeId: string;
  columns: ColumnDTO[];
  onClose: () => void;
  onUpdated: () => Promise<void>;
}

export function ColumnsModal({ open, homeId, columns, onClose, onUpdated }: ColumnsModalProps) {
  const [name, setName] = useState('');
  const [dataType, setDataType] = useState<ColumnDataType>('currency');
  const [unit, setUnit] = useState('');
  const [isPayable, setIsPayable] = useState(true);
  const [nonPayableReason, setNonPayableReason] = useState('');
  const [reconcileConsumption, setReconcileConsumption] = useState(false);
  const [correlatedCurrencyColumnId, setCorrelatedCurrencyColumnId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editDataType, setEditDataType] = useState<ColumnDataType>('currency');
  const [editUnit, setEditUnit] = useState('');
  const [editIsPayable, setEditIsPayable] = useState(true);
  const [editNonPayableReason, setEditNonPayableReason] = useState('');
  const [editReconcileConsumption, setEditReconcileConsumption] = useState(false);
  const [editCorrelatedCurrencyColumnId, setEditCorrelatedCurrencyColumnId] = useState('');

  if (!open) return null;

  const currencyColumns = columns.filter((c) => c.dataType === 'currency');
  const columnById = new Map(columns.map((c) => [c.id, c]));
  const correlatedNumberByCurrencyId = getCorrelatedNumberColumnByCurrencyId(columns);

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api.columns.create(homeId, {
        name,
        dataType,
        unit: unit.trim() || null,
        isPayable,
        nonPayableReason: isPayable ? null : nonPayableReason.trim() || null,
        reconcileConsumption:
          dataType === 'number' && correlatedCurrencyColumnId ? reconcileConsumption : false,
        correlatedCurrencyColumnId:
          dataType === 'number' ? correlatedCurrencyColumnId || null : null,
      });
      setName('');
      setUnit('');
      setDataType('currency');
      setIsPayable(true);
      setNonPayableReason('');
      setReconcileConsumption(false);
      setCorrelatedCurrencyColumnId('');
      await onUpdated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create column');
    } finally {
      setBusy(false);
    }
  }

  function startEdit(col: ColumnDTO) {
    setEditingId(col.id);
    setEditName(col.name);
    setEditDataType(col.dataType);
    setEditUnit(col.unit ?? '');
    setEditIsPayable(col.isPayable);
    setEditNonPayableReason(col.nonPayableReason ?? '');
    setEditReconcileConsumption(col.reconcileConsumption);
    setEditCorrelatedCurrencyColumnId(col.correlatedCurrencyColumnId ?? '');
    setError(null);
  }

  async function saveEdit(columnId: string) {
    setError(null);
    setBusy(true);
    try {
      await api.columns.update(homeId, columnId, {
        name: editName,
        dataType: editDataType,
        unit: editUnit.trim() || null,
        isPayable: editIsPayable,
        nonPayableReason: editIsPayable ? null : editNonPayableReason.trim() || null,
        reconcileConsumption:
          editDataType === 'number' && editCorrelatedCurrencyColumnId
            ? editReconcileConsumption
            : false,
        correlatedCurrencyColumnId:
          editDataType === 'number' ? editCorrelatedCurrencyColumnId || null : null,
      });
      setEditingId(null);
      await onUpdated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update column');
    } finally {
      setBusy(false);
    }
  }

  async function handleMove(index: number, direction: -1 | 1) {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= columns.length) return;
    const next = [...columns];
    const [item] = next.splice(index, 1);
    next.splice(targetIndex, 0, item);
    setBusy(true);
    setError(null);
    try {
      await api.columns.reorder(
        homeId,
        next.map((c) => c.id),
      );
      await onUpdated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to reorder columns');
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(col: ColumnDTO) {
    if (!window.confirm(`Delete column "${col.name}" and all its cell values across every month?`)) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.columns.delete(homeId, col.id);
      await onUpdated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete column');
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
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white dark:bg-slate-900 dark:border dark:border-slate-800 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Manage Table Columns</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Define fees, taxes, and non-payable meter readings or informational columns.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 dark:text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {error && (
            <div className="rounded-lg border border-red-200 dark:border-red-800/80 bg-red-50 dark:bg-red-950/50 px-3 py-2 text-sm text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          <form onSubmit={handleAdd} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 p-4 space-y-3">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Add New Column
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Column Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Heating Fee, Water Index"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Type</label>
                <select
                  value={dataType}
                  onChange={(e) => {
                    const nextType = e.target.value as ColumnDataType;
                    setDataType(nextType);
                    if (nextType !== 'currency') setIsPayable(false);
                    else setIsPayable(true);
                    if (nextType !== 'number') {
                      setCorrelatedCurrencyColumnId('');
                      setReconcileConsumption(false);
                    }
                  }}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none"
                >
                  <option value="currency">Currency (Fee / Tax)</option>
                  <option value="number">Number (Meter / Qty)</option>
                  <option value="text">Text (Note / Ref)</option>
                </select>
              </div>
            </div>

            {dataType === 'number' && (
              <div className="space-y-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Correlated Price Column (Currency)
                  </label>
                  <select
                    value={correlatedCurrencyColumnId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setCorrelatedCurrencyColumnId(nextId);
                      if (!nextId) setReconcileConsumption(false);
                    }}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="">None (no price correlation)</option>
                    {currencyColumns.map((currCol) => {
                      const linkedBy = correlatedNumberByCurrencyId.get(currCol.id);
                      return (
                        <option key={currCol.id} value={currCol.id} disabled={Boolean(linkedBy)}>
                          {currCol.name}
                          {linkedBy ? ` (linked to ${linkedBy.name})` : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>
                {correlatedCurrencyColumnId && (
                  <label className="flex items-start gap-2 rounded-lg border border-sky-200 dark:border-sky-800/80 bg-sky-50/60 dark:bg-sky-950/40 p-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={reconcileConsumption}
                      onChange={(e) => setReconcileConsumption(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-indigo-600 focus:ring-indigo-500"
                    />
                    <div>
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        Reconcile consumption (compare declared vs. HOA billed)
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Adds a &ldquo;My Consumption&rdquo; input to each cell and marks only actually consumed quantities as payable across all months.
                      </div>
                    </div>
                  </label>
                )}
              </div>
            )}

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-4">
                  <div className="w-32">
                    <input
                      type="text"
                      value={unit}
                      onChange={(e) => setUnit(e.target.value)}
                      placeholder="Unit (m³, kWh)"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <label className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isPayable}
                      onChange={(e) => setIsPayable(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>Requires payment (payable)</span>
                  </label>
                </div>

                {isPayable && (
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                    Add Column
                  </button>
                )}
              </div>

              {!isPayable && (
                <div className="space-y-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Reason not to be paid (optional)
                    </label>
                    <textarea
                      rows={2}
                      value={nonPayableReason}
                      onChange={(e) => setNonPayableReason(e.target.value)}
                      placeholder="Explain why this column is not to be paid (e.g. paid directly to provider, informational meter reading)..."
                      className="w-full rounded-lg border border-amber-300 dark:border-amber-700/80 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={busy}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 cursor-pointer"
                    >
                      <Plus className="h-4 w-4" />
                      Add Column
                    </button>
                  </div>
                </div>
              )}
            </div>
          </form>

          <div className="space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Existing Columns ({columns.length})
            </div>
            {columns.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center text-sm text-slate-500 dark:text-slate-400">
                No columns defined yet. Add your first column above.
              </p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
                {columns.map((col, idx) => (
                  <div key={col.id} className="p-3">
                    {editingId === col.id ? (
                      <div className="space-y-3">
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                          <input
                            type="text"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-2.5 py-1.5 text-sm"
                          />
                          <select
                            value={editDataType}
                            onChange={(e) => {
                              const nextType = e.target.value as ColumnDataType;
                              setEditDataType(nextType);
                              if (nextType !== 'number') {
                                setEditCorrelatedCurrencyColumnId('');
                                setEditReconcileConsumption(false);
                              }
                            }}
                            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-2.5 py-1.5 text-sm"
                          >
                            <option value="currency">Currency</option>
                            <option value="number">Number</option>
                            <option value="text">Text</option>
                          </select>
                        </div>
                        {editDataType === 'number' && (
                          <div className="space-y-2">
                            <div>
                              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                                Correlated Price Column (Currency)
                              </label>
                              <select
                                value={editCorrelatedCurrencyColumnId}
                                onChange={(e) => {
                                  const nextId = e.target.value;
                                  setEditCorrelatedCurrencyColumnId(nextId);
                                  if (!nextId) setEditReconcileConsumption(false);
                                }}
                                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                              >
                                <option value="">None (no price correlation)</option>
                                {currencyColumns
                                  .filter((currCol) => currCol.id !== col.id)
                                  .map((currCol) => {
                                    const linkedBy = correlatedNumberByCurrencyId.get(currCol.id);
                                    const disabled = Boolean(linkedBy && linkedBy.id !== col.id);
                                    return (
                                      <option key={currCol.id} value={currCol.id} disabled={disabled}>
                                        {currCol.name}
                                        {disabled && linkedBy ? ` (linked to ${linkedBy.name})` : ''}
                                      </option>
                                    );
                                  })}
                              </select>
                            </div>
                            {editCorrelatedCurrencyColumnId && (
                              <label className="flex items-start gap-2 rounded-lg border border-sky-200 dark:border-sky-800/80 bg-sky-50/60 dark:bg-sky-950/40 p-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={editReconcileConsumption}
                                  onChange={(e) => setEditReconcileConsumption(e.target.checked)}
                                  className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 dark:border-slate-600 text-indigo-600"
                                />
                                <div>
                                  <div className="font-medium text-slate-900 dark:text-slate-100">
                                    Reconcile consumption (compare declared vs. HOA billed)
                                  </div>
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                    Adds a &ldquo;My Consumption&rdquo; input to each cell and marks only actually consumed quantities as payable across all months.
                                  </div>
                                </div>
                              </label>
                            )}
                          </div>
                        )}
                        {!editIsPayable && (
                          <div>
                            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                              Reason not to be paid (optional)
                            </label>
                            <textarea
                              rows={2}
                              value={editNonPayableReason}
                              onChange={(e) => setEditNonPayableReason(e.target.value)}
                              placeholder="Explain why this column is not to be paid..."
                              className="w-full rounded-lg border border-amber-300 dark:border-amber-700/80 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                            />
                          </div>
                        )}
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-3">
                            <input
                              type="text"
                              value={editUnit}
                              onChange={(e) => setEditUnit(e.target.value)}
                              placeholder="Unit (optional)"
                              className="w-28 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-2.5 py-1 text-xs"
                            />
                            <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={editIsPayable}
                                onChange={(e) => setEditIsPayable(e.target.checked)}
                                className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-indigo-600"
                              />
                              Payable
                            </label>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => saveEdit(col.id)}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                            >
                              <Check className="h-3.5 w-3.5" />
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium text-sm text-slate-900 dark:text-slate-100">{col.name}</span>
                            <span className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                              {col.dataType}
                            </span>
                            {col.unit && (
                              <span className="rounded bg-blue-50 dark:bg-blue-950/60 px-1.5 py-0.5 text-[11px] font-medium text-blue-700 dark:text-blue-300">
                                {col.unit}
                              </span>
                            )}
                            {col.isPayable ? (
                              <span className="rounded bg-emerald-50 dark:bg-emerald-950/50 px-1.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                                Payable
                              </span>
                            ) : (
                              <span className="rounded bg-amber-50 dark:bg-amber-950/50 px-1.5 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                                Not to be paid
                              </span>
                            )}
                            {col.dataType === 'number' &&
                              col.correlatedCurrencyColumnId &&
                              columnById.get(col.correlatedCurrencyColumnId) && (
                                <span className="inline-flex items-center gap-1 rounded bg-indigo-50 dark:bg-indigo-950/60 px-1.5 py-0.5 text-[11px] font-medium text-indigo-700 dark:text-indigo-300">
                                  <Link2 className="h-3 w-3" />
                                  Price: {columnById.get(col.correlatedCurrencyColumnId)!.name}
                                </span>
                              )}
                            {col.dataType === 'number' && col.reconcileConsumption && (
                              <span className="rounded bg-sky-50 dark:bg-sky-950/50 px-1.5 py-0.5 text-[11px] font-medium text-sky-700 dark:text-sky-300">
                                Reconciles consumption
                              </span>
                            )}
                            {col.dataType === 'currency' &&
                              correlatedNumberByCurrencyId.get(col.id) && (
                                <span className="inline-flex items-center gap-1 rounded bg-violet-50 dark:bg-violet-950/60 px-1.5 py-0.5 text-[11px] font-medium text-violet-700 dark:text-violet-300">
                                  <Link2 className="h-3 w-3" />
                                  Unit price from: {correlatedNumberByCurrencyId.get(col.id)!.name}
                                </span>
                              )}
                          </div>
                          {!col.isPayable && col.nonPayableReason && (
                            <p className="mt-1.5 rounded-md border border-amber-200/80 dark:border-amber-800/80 bg-amber-50/60 dark:bg-amber-950/40 px-2 py-1 text-xs text-amber-900 dark:text-amber-300 whitespace-pre-wrap break-words">
                              {col.nonPayableReason}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={busy || idx === 0}
                            onClick={() => handleMove(idx, -1)}
                            title="Move up"
                            className="rounded p-1 text-slate-400 dark:text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            disabled={busy || idx === columns.length - 1}
                            onClick={() => handleMove(idx, 1)}
                            title="Move down"
                            className="rounded p-1 text-slate-400 dark:text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => startEdit(col)}
                            title="Edit column"
                            className="rounded p-1 text-slate-400 dark:text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleDelete(col)}
                            title="Delete column"
                            className="rounded p-1 text-slate-400 dark:text-slate-500 hover:bg-red-50 dark:hover:bg-red-950/50 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
