import { useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Droplets,
  Eye,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Pencil,
  Receipt,
  Trash2,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import { api, ApiError } from '../lib/api';
import {
  formatCurrency,
  formatFileSize,
  formatMonthYear,
  formatNumberValue,
  formatUnitPrice,
  parseNumeric,
} from '../lib/format';
import {
  calculateUnitPriceBreakdown,
  getCorrelatedNumberColumnByCurrencyId,
} from '../lib/ledger';
import type {
  ColumnDTO,
  DocumentCategory,
  MonthDocumentDTO,
  MonthPaymentStatus,
  MonthRowDTO,
  PaymentProofDTO,
} from '../../shared/types';
import type { PreviewFile } from './FilePreviewModal';

export type DrawerTab = 'documents' | 'payments' | 'notes';

interface MonthDrawerProps {
  open: boolean;
  initialTab: DrawerTab;
  homeId: string;
  currency: string;
  canEdit: boolean;
  monthRow: MonthRowDTO | null;
  columns: ColumnDTO[];
  onClose: () => void;
  onUpdated: () => Promise<void>;
  onPreviewFile: (file: PreviewFile) => void;
}

const DOC_CATEGORY_META: Array<{
  key: DocumentCategory;
  label: string;
  icon: typeof Droplets;
  accent: string;
}> = [
  { key: 'water_meter', label: 'Water Consumption', icon: Droplets, accent: 'text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/60' },
  { key: 'electricity_meter', label: 'Electricity Consumption', icon: Zap, accent: 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/60' },
  { key: 'hoa_breakdown', label: 'Monthly HOA Breakdown', icon: FileSpreadsheet, accent: 'text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60' },
  { key: 'other', label: 'Other Documents', icon: FolderOpen, accent: 'text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800' },
];

export function MonthDrawer({
  open,
  initialTab,
  homeId,
  currency,
  canEdit,
  monthRow,
  columns,
  onClose,
  onUpdated,
  onPreviewFile,
}: MonthDrawerProps) {
  const [tab, setTab] = useState<DrawerTab>(initialTab);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Document upload state
  const [docCategory, setDocCategory] = useState<DocumentCategory>('water_meter');
  const [docCaption, setDocCaption] = useState('');
  const [docFile, setDocFile] = useState<File | null>(null);

  // Payment proof upload state
  const [payFile, setPayFile] = useState<File | null>(null);
  const [payColIds, setPayColIds] = useState<string[]>([]);
  const [payDate, setPayDate] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payNote, setPayNote] = useState('');
  const [markAsPaid, setMarkAsPaid] = useState(true);

  // Inline edit payment proof state
  const [editingProofId, setEditingProofId] = useState<string | null>(null);
  const [editProofColIds, setEditProofColIds] = useState<string[]>([]);
  const [editProofDate, setEditProofDate] = useState('');
  const [editProofAmount, setEditProofAmount] = useState('');
  const [editProofNote, setEditProofNote] = useState('');

  // Notes state
  const [notes, setNotes] = useState('');

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, monthRow?.id]);

  useEffect(() => {
    if (!monthRow) return;
    setNotes(monthRow.notes ?? '');
    setError(null);
    setEditingProofId(null);
    // Default selected columns: all payable columns
    const defaultPayable = columns
      .filter((c) => c.isPayable)
      .map((c) => c.id);
    setPayColIds(defaultPayable);
  }, [monthRow, columns]);

  if (!open || !monthRow) return null;

  const payableColumns = columns.filter((c) => c.isPayable);
  const colMap = new Map(columns.map((c) => [c.id, c]));
  const correlatedNumberByCurrencyId = getCorrelatedNumberColumnByCurrencyId(columns);

  async function handleUploadDocument(e: FormEvent) {
    e.preventDefault();
    if (!monthRow || !docFile) return;
    setBusy(true);
    setError(null);
    try {
      await api.documents.upload(homeId, monthRow.id, {
        file: docFile,
        category: docCategory,
        caption: docCaption.trim() || undefined,
      });
      setDocFile(null);
      setDocCaption('');
      const input = document.getElementById('doc-file-input') as HTMLInputElement | null;
      if (input) input.value = '';
      await onUpdated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to upload document');
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteDocument(doc: MonthDocumentDTO) {
    if (!window.confirm(`Delete "${doc.fileName}"?`)) return;
    setBusy(true);
    setError(null);
    try {
      await api.documents.delete(homeId, doc.id);
      await onUpdated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete document');
    } finally {
      setBusy(false);
    }
  }

  function togglePayCol(colId: string) {
    setPayColIds((prev) =>
      prev.includes(colId) ? prev.filter((id) => id !== colId) : [...prev, colId],
    );
  }

  function selectAllPayable() {
    setPayColIds(payableColumns.map((c) => c.id));
  }

  async function handleUploadPayment(e: FormEvent) {
    e.preventDefault();
    if (!monthRow || !payFile) return;
    if (payColIds.length === 0) {
      setError('Select at least one column covered by this proof of payment.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.payments.upload(homeId, monthRow.id, {
        file: payFile,
        columnIds: payColIds,
        paidAt: payDate || undefined,
        amount: payAmount.trim() || undefined,
        note: payNote.trim() || undefined,
        markAsPaid,
      });
      setPayFile(null);
      setPayAmount('');
      setPayDate('');
      setPayNote('');
      const input = document.getElementById('pay-file-input') as HTMLInputElement | null;
      if (input) input.value = '';
      await onUpdated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to upload payment proof');
    } finally {
      setBusy(false);
    }
  }

  function startEditProof(proof: PaymentProofDTO) {
    setEditingProofId(proof.id);
    setEditProofColIds(proof.columnIds);
    setEditProofDate(proof.paidAt ?? '');
    setEditProofAmount(proof.amount ?? '');
    setEditProofNote(proof.note ?? '');
  }

  async function handleSaveProofEdit(proofId: string) {
    if (editProofColIds.length === 0) {
      setError('At least one covered column must be selected.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.payments.update(homeId, proofId, {
        columnIds: editProofColIds,
        paidAt: editProofDate.trim() || null,
        amount: editProofAmount.trim() || null,
        note: editProofNote.trim() || null,
      });
      setEditingProofId(null);
      await onUpdated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update payment proof');
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteProof(proof: PaymentProofDTO) {
    if (!window.confirm(`Delete payment proof "${proof.fileName}"?`)) return;
    setBusy(true);
    setError(null);
    try {
      await api.payments.delete(homeId, proof.id);
      await onUpdated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete payment proof');
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveNotes(e: FormEvent) {
    e.preventDefault();
    if (!monthRow) return;
    setBusy(true);
    setError(null);
    try {
      await api.months.update(homeId, monthRow.id, { notes: notes.trim() || null });
      await onUpdated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save notes');
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateMonthStatus(status: MonthPaymentStatus) {
    if (!monthRow || !canEdit || busy || monthRow.paymentStatus === status) return;
    setBusy(true);
    setError(null);
    try {
      await api.months.update(homeId, monthRow.id, { paymentStatus: status });
      await onUpdated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update month status');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-slate-950/40 backdrop-blur-xs"
      onClick={onClose}
    >
      <aside
        className="flex h-full w-full max-w-2xl flex-col bg-white dark:bg-slate-900 dark:border-l dark:border-slate-800 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-6 py-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {formatMonthYear(monthRow.year, monthRow.month)}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {monthRow.documents.length} document(s) • {monthRow.paymentProofs.length} payment proof(s)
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

        <div className="flex border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 px-6">
          <button
            type="button"
            onClick={() => setTab('documents')}
            className={`border-b-2 px-4 py-3 text-xs font-semibold transition cursor-pointer ${
              tab === 'documents'
                ? 'border-indigo-600 dark:border-indigo-400 text-indigo-600 dark:text-indigo-400'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            Meters &amp; HOA Photos ({monthRow.documents.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('payments')}
            className={`border-b-2 px-4 py-3 text-xs font-semibold transition cursor-pointer ${
              tab === 'payments'
                ? 'border-indigo-600 dark:border-indigo-400 text-indigo-600 dark:text-indigo-400'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            Proofs of Payment ({monthRow.paymentProofs.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('notes')}
            className={`border-b-2 px-4 py-3 text-xs font-semibold transition cursor-pointer ${
              tab === 'notes'
                ? 'border-indigo-600 dark:border-indigo-400 text-indigo-600 dark:text-indigo-400'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            Notes &amp; Breakdown
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {error && (
            <div className="rounded-lg border border-red-200 dark:border-red-800/80 bg-red-50 dark:bg-red-950/50 px-3 py-2 text-sm text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {tab === 'documents' && (
            <>
              {canEdit && (
                <form
                  onSubmit={handleUploadDocument}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 p-4 space-y-3"
                >
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Upload Meter Photo or HOA Breakdown
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Category</label>
                      <select
                        value={docCategory}
                        onChange={(e) => setDocCategory(e.target.value as DocumentCategory)}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-3 py-1.5 text-sm"
                      >
                        <option value="water_meter">Water Consumption</option>
                        <option value="electricity_meter">Electricity Consumption</option>
                        <option value="hoa_breakdown">Monthly HOA Breakdown</option>
                        <option value="other">Other</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Caption (optional)
                      </label>
                      <input
                        type="text"
                        value={docCaption}
                        onChange={(e) => setDocCaption(e.target.value)}
                        placeholder="e.g. Kitchen water meter"
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-3 py-1.5 text-sm"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <input
                      id="doc-file-input"
                      type="file"
                      accept="image/*,application/pdf"
                      required
                      onChange={(e) => setDocFile(e.target.files?.[0] ?? null)}
                      className="text-xs text-slate-600 dark:text-slate-400 file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-50 dark:file:bg-indigo-950/60 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-indigo-700 dark:file:text-indigo-300 hover:file:bg-indigo-100 dark:hover:file:bg-indigo-900/60"
                    />
                    <button
                      type="submit"
                      disabled={busy || !docFile}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      Upload
                    </button>
                  </div>
                </form>
              )}

              <div className="space-y-5">
                {DOC_CATEGORY_META.map((cat) => {
                  const Icon = cat.icon;
                  const docs = monthRow.documents.filter((d) => d.category === cat.key);
                  return (
                    <div key={cat.key} className="space-y-2">
                      <div className="flex items-center gap-2">
                        <span className={`inline-flex h-6 w-6 items-center justify-center rounded-md ${cat.accent}`}>
                          <Icon className="h-3.5 w-3.5" />
                        </span>
                        <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                          {cat.label} ({docs.length})
                        </h3>
                      </div>

                      {docs.length === 0 ? (
                        <div className="rounded-lg border border-dashed border-slate-200 dark:border-slate-700 px-3 py-3 text-xs text-slate-400 dark:text-slate-500">
                          No files uploaded in this category.
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                          {docs.map((doc) => {
                            const isImg = doc.mimeType.startsWith('image/');
                            return (
                              <div
                                key={doc.id}
                                className="group flex items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 shadow-2xs"
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    onPreviewFile({
                                      url: doc.fileUrl,
                                      name: doc.fileName,
                                      mimeType: doc.mimeType,
                                    })
                                  }
                                  className="h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 flex items-center justify-center cursor-pointer"
                                >
                                  {isImg ? (
                                    <img
                                      src={doc.fileUrl}
                                      alt={doc.fileName}
                                      className="h-full w-full object-cover"
                                    />
                                  ) : (
                                    <FileText className="h-6 w-6 text-indigo-600 dark:text-indigo-400" />
                                  )}
                                </button>
                                <div className="min-w-0 flex-1">
                                  <div className="truncate text-xs font-semibold text-slate-800 dark:text-slate-200">
                                    {doc.caption || doc.fileName}
                                  </div>
                                  <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                                    {doc.fileName} • {formatFileSize(doc.sizeBytes)}
                                  </div>
                                  <div className="mt-1 flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onPreviewFile({
                                          url: doc.fileUrl,
                                          name: doc.fileName,
                                          mimeType: doc.mimeType,
                                        })
                                      }
                                      className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300 cursor-pointer"
                                    >
                                      <Eye className="h-3 w-3" />
                                      Preview
                                    </button>
                                    {canEdit && (
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => handleDeleteDocument(doc)}
                                        className="inline-flex items-center gap-1 text-[11px] font-medium text-red-600 dark:text-red-400 hover:text-red-800 dark:hover:text-red-300 cursor-pointer"
                                      >
                                        <Trash2 className="h-3 w-3" />
                                        Delete
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {tab === 'payments' && (
            <>
              {canEdit && (
                <form
                  onSubmit={handleUploadPayment}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 p-4 space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Upload Proof of Payment
                    </div>
                    <button
                      type="button"
                      onClick={selectAllPayable}
                      className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300 cursor-pointer"
                    >
                      Select all payable
                    </button>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Columns covered by this receipt (one or multiple)
                    </label>
                    {payableColumns.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        No payable columns defined for this home yet.
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {payableColumns.map((col) => {
                          const checked = payColIds.includes(col.id);
                          const cell = monthRow.cells[col.id];
                          const rec = monthRow.reconciliation[col.id];
                          const displayAmount = rec
                            ? rec.payableAmount
                            : cell?.amount != null
                              ? parseNumeric(cell.amount)
                              : null;
                          return (
                            <label
                              key={col.id}
                              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                                checked
                                  ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300'
                                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => togglePayCol(col.id)}
                                className="h-3.5 w-3.5 rounded border-slate-300 dark:border-slate-600 text-indigo-600"
                              />
                              <span>{col.name}</span>
                              {displayAmount !== null && (
                                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                  ({formatCurrency(displayAmount, currency)})
                                </span>
                              )}
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Paid Date
                      </label>
                      <input
                        type="date"
                        value={payDate}
                        onChange={(e) => setPayDate(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Receipt Amount ({currency})
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        value={payAmount}
                        onChange={(e) => setPayAmount(e.target.value)}
                        placeholder="Optional"
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Note
                      </label>
                      <input
                        type="text"
                        value={payNote}
                        onChange={(e) => setPayNote(e.target.value)}
                        placeholder="Bank ref / note"
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-2">
                      <input
                        id="pay-file-input"
                        type="file"
                        accept="image/*,application/pdf"
                        required
                        onChange={(e) => setPayFile(e.target.files?.[0] ?? null)}
                        className="block text-xs text-slate-600 dark:text-slate-400 file:mr-3 file:rounded-lg file:border-0 file:bg-emerald-50 dark:file:bg-emerald-950/60 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-emerald-700 dark:file:text-emerald-300 hover:file:bg-emerald-100 dark:hover:file:bg-emerald-900/60"
                      />
                      <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={markAsPaid}
                          onChange={(e) => setMarkAsPaid(e.target.checked)}
                          className="h-3.5 w-3.5 rounded border-slate-300 dark:border-slate-600 text-emerald-600"
                        />
                        Mark month as Paid automatically
                      </label>
                    </div>

                    <button
                      type="submit"
                      disabled={busy || !payFile || payColIds.length === 0}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                    >
                      <Receipt className="h-3.5 w-3.5" />
                      Upload Proof
                    </button>
                  </div>
                </form>
              )}

              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                  Uploaded Payment Proofs ({monthRow.paymentProofs.length})
                </h3>
                {monthRow.paymentProofs.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 p-6 text-center text-xs text-slate-400 dark:text-slate-500">
                    No payment proofs uploaded for this month yet.
                  </p>
                ) : (
                  monthRow.paymentProofs.map((proof) => {
                    const isImg = proof.mimeType.startsWith('image/');
                    const isEditing = editingProofId === proof.id;

                    return (
                      <div
                        key={proof.id}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-2xs space-y-3"
                      >
                        <div className="flex items-start gap-3">
                          <button
                            type="button"
                            onClick={() =>
                              onPreviewFile({
                                url: proof.fileUrl,
                                name: proof.fileName,
                                mimeType: proof.mimeType,
                              })
                            }
                            className="h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 flex items-center justify-center cursor-pointer"
                          >
                            {isImg ? (
                              <img
                                src={proof.fileUrl}
                                alt={proof.fileName}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <FileText className="h-6 w-6 text-emerald-600 dark:text-emerald-400" />
                            )}
                          </button>

                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                                {proof.fileName}
                              </span>
                              {proof.amount && (
                                <span className="shrink-0 rounded-md bg-emerald-50 dark:bg-emerald-950/50 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                                  {formatCurrency(proof.amount, currency)}
                                </span>
                              )}
                            </div>

                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              {proof.paidAt ? `Paid on ${proof.paidAt}` : 'Date not specified'}
                              {proof.note ? ` • ${proof.note}` : ''}
                            </div>

                            <div className="flex flex-wrap gap-1.5">
                              {proof.columnIds.map((cid) => (
                                <span
                                  key={cid}
                                  className="rounded-full bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800/80 px-2 py-0.5 text-[11px] font-medium text-indigo-700 dark:text-indigo-300"
                                >
                                  {colMap.get(cid)?.name ?? 'Removed column'}
                                </span>
                              ))}
                            </div>

                            <div className="flex items-center gap-3 pt-1">
                              <button
                                type="button"
                                onClick={() =>
                                  onPreviewFile({
                                    url: proof.fileUrl,
                                    name: proof.fileName,
                                    mimeType: proof.mimeType,
                                  })
                                }
                                className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300 cursor-pointer"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                Preview
                              </button>
                              {canEdit && !isEditing && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => startEditProof(proof)}
                                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                    Edit columns/details
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => handleDeleteProof(proof)}
                                    className="inline-flex items-center gap-1 text-xs font-medium text-red-600 dark:text-red-400 hover:text-red-800 dark:hover:text-red-300 cursor-pointer"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    Delete
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        {isEditing && (
                          <div className="border-t border-slate-100 dark:border-slate-800 pt-3 space-y-3">
                            <div className="flex flex-wrap gap-2">
                              {payableColumns.map((col) => {
                                const checked = editProofColIds.includes(col.id);
                                return (
                                  <label
                                    key={col.id}
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 px-2 py-1 text-xs cursor-pointer"
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() =>
                                        setEditProofColIds((prev) =>
                                          prev.includes(col.id)
                                            ? prev.filter((id) => id !== col.id)
                                            : [...prev, col.id],
                                        )
                                      }
                                    />
                                    {col.name}
                                  </label>
                                );
                              })}
                            </div>
                            <div className="grid grid-cols-3 gap-2">
                              <input
                                type="date"
                                value={editProofDate}
                                onChange={(e) => setEditProofDate(e.target.value)}
                                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-2 py-1 text-xs"
                              />
                              <input
                                type="number"
                                step="0.01"
                                value={editProofAmount}
                                onChange={(e) => setEditProofAmount(e.target.value)}
                                placeholder="Amount"
                                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-2 py-1 text-xs"
                              />
                              <input
                                type="text"
                                value={editProofNote}
                                onChange={(e) => setEditProofNote(e.target.value)}
                                placeholder="Note"
                                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-2 py-1 text-xs"
                              />
                            </div>
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingProofId(null)}
                                className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleSaveProofEdit(proof.id)}
                                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1 text-xs font-semibold text-white cursor-pointer"
                              >
                                <Check className="h-3.5 w-3.5" />
                                Save
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </>
          )}

          {tab === 'notes' && (
            <div className="space-y-6">
              <div className="space-y-2">
                <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200">
                  Month Payment Status
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={!canEdit || busy}
                    onClick={() => handleUpdateMonthStatus('unpaid')}
                    className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition cursor-pointer disabled:cursor-default ${
                      monthRow.paymentStatus === 'unpaid'
                        ? 'border-amber-400 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Clock className="h-3.5 w-3.5" />
                    Unpaid
                  </button>
                  <button
                    type="button"
                    disabled={!canEdit || busy}
                    onClick={() => handleUpdateMonthStatus('paid')}
                    className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition cursor-pointer disabled:cursor-default ${
                      monthRow.paymentStatus === 'paid'
                        ? 'border-emerald-500 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Paid
                  </button>
                </div>
              </div>

              <form onSubmit={handleSaveNotes} className="space-y-3">
                <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200">Month Notes</label>
                <textarea
                  rows={4}
                  disabled={!canEdit}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="General notes for this month's HOA statement..."
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 p-3 text-sm disabled:bg-slate-50 dark:disabled:bg-slate-800/60 dark:disabled:text-slate-400 focus:border-indigo-500 focus:outline-none"
                />
                {canEdit && (
                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                  >
                    Save Notes
                  </button>
                )}
              </form>

              <div className="space-y-2">
                <h4 className="text-sm font-semibold text-slate-800 dark:text-slate-200">Payable Columns Breakdown</h4>
                <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
                  {payableColumns.length === 0 ? (
                    <div className="p-4 text-xs text-slate-500 dark:text-slate-400">No payable columns defined.</div>
                  ) : (
                    payableColumns.map((col) => {
                      const cell = monthRow.cells[col.id];
                      const rec = monthRow.reconciliation[col.id];
                      const displayAmount = rec
                        ? rec.payableAmount
                        : cell?.amount != null
                          ? parseNumeric(cell.amount)
                          : null;
                      const breakdown =
                        col.dataType === 'currency'
                          ? calculateUnitPriceBreakdown(
                              col,
                              correlatedNumberByCurrencyId.get(col.id),
                              monthRow.cells,
                            )
                          : null;
                      return (
                        <div key={col.id} className="flex items-center justify-between px-4 py-2.5 text-sm">
                          <div>
                            <div className="font-medium text-slate-800 dark:text-slate-200">{col.name}</div>
                            {cell?.note && <div className="text-xs text-slate-500 dark:text-slate-400">{cell.note}</div>}
                            {rec && rec.notPayableAmount > 0 && (
                              <div className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                                Not paid: {formatCurrency(rec.notPayableAmount, currency)} (of{' '}
                                {formatCurrency(rec.billedAmount, currency)})
                              </div>
                            )}
                            {rec && rec.carryOverPayableAmount > 0 && (
                              <div className="text-[11px] font-medium text-indigo-700 dark:text-indigo-400">
                                Includes {formatCurrency(rec.carryOverPayableAmount, currency)} (
                                {formatNumberValue(rec.carryOverPayableQty, rec.unit)} from prior overbill)
                              </div>
                            )}
                          </div>
                          <div className="text-right">
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              {displayAmount !== null ? formatCurrency(displayAmount, currency) : '—'}
                            </div>
                            {breakdown && (
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                {formatUnitPrice(breakdown.unitPrice, currency, breakdown.unit)}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
