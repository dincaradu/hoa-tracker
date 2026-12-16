import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { Elysia, t } from 'elysia';
import { db } from '../db';
import {
  hoaCells,
  hoaColumns,
  hoaMonths,
  homes,
  monthDocuments,
  paymentProofColumns,
  paymentProofs,
  uploadedFiles,
} from '../db/schema';
import { HttpError, requireHomeManager, requireHomeViewer } from '../auth/guards';
import { deleteStoredFileByKey } from '../storage/files';
import {
  computeUtilityReconciliations,
  type ReconciliationMonthInput,
} from '../../shared/reconciliation';
import type {
  CellDTO,
  ColumnDTO,
  LedgerResponse,
  MonthDocumentDTO,
  MonthRowDTO,
  PaymentProofDTO,
} from '../../shared/types';

function normalizeNumericInput(val: number | string | null | undefined): string | null {
  if (val === undefined || val === null || val === '') return null;
  const num = typeof val === 'number' ? val : Number(String(val).trim());
  if (!Number.isFinite(num)) {
    throw new HttpError(400, 'Amount must be a valid number');
  }
  return num.toFixed(2);
}

export const monthRoutes = new Elysia({ prefix: '/homes/:homeId' })
  .get('/ledger', async ({ request, params, query }) => {
    const { role } = await requireHomeViewer(request, params.homeId);

    const [home] = await db
      .select()
      .from(homes)
      .where(eq(homes.id, params.homeId))
      .limit(1);

    if (!home) {
      throw new HttpError(404, 'Home not found');
    }

    const yearRows = await db
      .selectDistinct({ year: hoaMonths.year })
      .from(hoaMonths)
      .where(eq(hoaMonths.homeId, params.homeId))
      .orderBy(desc(hoaMonths.year));

    const currentYear = new Date().getFullYear();
    const yearSet = new Set<number>(yearRows.map((r) => r.year));
    yearSet.add(currentYear);

    const requestedYear = query.year ? Number(query.year) : undefined;
    if (requestedYear !== undefined && (!Number.isInteger(requestedYear) || requestedYear < 2000 || requestedYear > 2100)) {
      throw new HttpError(400, 'Invalid year parameter');
    }

    const activeYear =
      requestedYear ??
      (yearRows.length > 0 ? yearRows[0].year : currentYear);
    yearSet.add(activeYear);

    const availableYears = Array.from(yearSet).sort((a, b) => b - a);

    const cols = await db
      .select()
      .from(hoaColumns)
      .where(eq(hoaColumns.homeId, params.homeId))
      .orderBy(asc(hoaColumns.sortOrder), asc(hoaColumns.createdAt));

    const months = await db
      .select()
      .from(hoaMonths)
      .where(and(eq(hoaMonths.homeId, params.homeId), eq(hoaMonths.year, activeYear)))
      .orderBy(desc(hoaMonths.month));

    const monthIds = months.map((m) => m.id);

    const cellsByMonth = new Map<string, Record<string, CellDTO>>();
    const docsByMonth = new Map<string, MonthDocumentDTO[]>();
    const proofsByMonth = new Map<string, PaymentProofDTO[]>();

    if (monthIds.length > 0) {
      const cells = await db
        .select()
        .from(hoaCells)
        .where(inArray(hoaCells.monthId, monthIds));

      for (const c of cells) {
        const record = cellsByMonth.get(c.monthId) ?? {};
        record[c.columnId] = {
          id: c.id,
          monthId: c.monthId,
          columnId: c.columnId,
          amount: c.amount,
          declaredAmount: c.declaredAmount,
          textValue: c.textValue,
          note: c.note,
          updatedAt: c.updatedAt.toISOString(),
        };
        cellsByMonth.set(c.monthId, record);
      }

      const docs = await db
        .select({
          id: monthDocuments.id,
          homeId: monthDocuments.homeId,
          monthId: monthDocuments.monthId,
          fileId: monthDocuments.fileId,
          fileName: uploadedFiles.originalName,
          mimeType: uploadedFiles.mimeType,
          sizeBytes: uploadedFiles.sizeBytes,
          category: monthDocuments.category,
          caption: monthDocuments.caption,
          createdAt: monthDocuments.createdAt,
        })
        .from(monthDocuments)
        .innerJoin(uploadedFiles, eq(monthDocuments.fileId, uploadedFiles.id))
        .where(inArray(monthDocuments.monthId, monthIds))
        .orderBy(desc(monthDocuments.createdAt));

      for (const d of docs) {
        const list = docsByMonth.get(d.monthId) ?? [];
        list.push({
          id: d.id,
          homeId: d.homeId,
          monthId: d.monthId,
          fileId: d.fileId,
          fileName: d.fileName,
          mimeType: d.mimeType,
          sizeBytes: d.sizeBytes,
          fileUrl: `/api/files/${d.fileId}`,
          category: d.category,
          caption: d.caption,
          createdAt: d.createdAt.toISOString(),
        });
        docsByMonth.set(d.monthId, list);
      }

      const proofs = await db
        .select({
          id: paymentProofs.id,
          homeId: paymentProofs.homeId,
          monthId: paymentProofs.monthId,
          fileId: paymentProofs.fileId,
          fileName: uploadedFiles.originalName,
          mimeType: uploadedFiles.mimeType,
          sizeBytes: uploadedFiles.sizeBytes,
          paidAt: paymentProofs.paidAt,
          amount: paymentProofs.amount,
          note: paymentProofs.note,
          createdAt: paymentProofs.createdAt,
        })
        .from(paymentProofs)
        .innerJoin(uploadedFiles, eq(paymentProofs.fileId, uploadedFiles.id))
        .where(inArray(paymentProofs.monthId, monthIds))
        .orderBy(desc(paymentProofs.createdAt));

      const proofIds = proofs.map((p) => p.id);
      const colIdsByProof = new Map<string, string[]>();

      if (proofIds.length > 0) {
        const links = await db
          .select()
          .from(paymentProofColumns)
          .where(inArray(paymentProofColumns.paymentProofId, proofIds));

        for (const link of links) {
          const list = colIdsByProof.get(link.paymentProofId) ?? [];
          list.push(link.columnId);
          colIdsByProof.set(link.paymentProofId, list);
        }
      }

      for (const p of proofs) {
        const list = proofsByMonth.get(p.monthId) ?? [];
        list.push({
          id: p.id,
          homeId: p.homeId,
          monthId: p.monthId,
          fileId: p.fileId,
          fileName: p.fileName,
          mimeType: p.mimeType,
          sizeBytes: p.sizeBytes,
          fileUrl: `/api/files/${p.fileId}`,
          paidAt: p.paidAt,
          amount: p.amount,
          note: p.note,
          columnIds: colIdsByProof.get(p.id) ?? [],
          createdAt: p.createdAt.toISOString(),
        });
        proofsByMonth.set(p.monthId, list);
      }
    }

    const serializedColumns: ColumnDTO[] = cols.map((c) => ({
      id: c.id,
      homeId: c.homeId,
      name: c.name,
      dataType: c.dataType,
      unit: c.unit,
      isPayable: c.isPayable,
      nonPayableReason: c.nonPayableReason,
      reconcileConsumption: c.reconcileConsumption,
      correlatedCurrencyColumnId: c.correlatedCurrencyColumnId,
      sortOrder: c.sortOrder,
      createdAt: c.createdAt.toISOString(),
    }));

    const reconciledCols = serializedColumns.filter(
      (c): c is ColumnDTO & { correlatedCurrencyColumnId: string } =>
        c.dataType === 'number' &&
        c.reconcileConsumption &&
        Boolean(c.correlatedCurrencyColumnId),
    );

    let reconciliationByMonth = new Map<string, MonthRowDTO['reconciliation']>();
    let utilitySummaries: LedgerResponse['utilitySummaries'] = [];

    if (reconciledCols.length > 0) {
      const allHomeMonths = await db
        .select({
          id: hoaMonths.id,
          year: hoaMonths.year,
          month: hoaMonths.month,
        })
        .from(hoaMonths)
        .where(eq(hoaMonths.homeId, params.homeId))
        .orderBy(asc(hoaMonths.year), asc(hoaMonths.month));

      const allMonthIds = allHomeMonths.map((m) => m.id);
      const relevantColIds = Array.from(
        new Set(
          reconciledCols.flatMap((c) => [c.id, c.correlatedCurrencyColumnId]),
        ),
      );

      const recCellsByMonth = new Map<
        string,
        Record<string, { amount: string | null; declaredAmount: string | null }>
      >();

      if (allMonthIds.length > 0 && relevantColIds.length > 0) {
        const recCells = await db
          .select({
            monthId: hoaCells.monthId,
            columnId: hoaCells.columnId,
            amount: hoaCells.amount,
            declaredAmount: hoaCells.declaredAmount,
          })
          .from(hoaCells)
          .where(
            and(
              inArray(hoaCells.monthId, allMonthIds),
              inArray(hoaCells.columnId, relevantColIds),
            ),
          );

        for (const rc of recCells) {
          const rec = recCellsByMonth.get(rc.monthId) ?? {};
          rec[rc.columnId] = { amount: rc.amount, declaredAmount: rc.declaredAmount };
          recCellsByMonth.set(rc.monthId, rec);
        }
      }

      const reconciliationInputs: ReconciliationMonthInput[] = allHomeMonths.map((m) => ({
        id: m.id,
        year: m.year,
        month: m.month,
        cells: recCellsByMonth.get(m.id) ?? {},
      }));

      const result = computeUtilityReconciliations(serializedColumns, reconciliationInputs);
      reconciliationByMonth = result.byMonthId;
      utilitySummaries = result.summaries;
    }

    const monthRows: MonthRowDTO[] = months.map((m) => ({
      id: m.id,
      homeId: m.homeId,
      year: m.year,
      month: m.month,
      notes: m.notes,
      paymentStatus: m.paymentStatus,
      createdAt: m.createdAt.toISOString(),
      cells: cellsByMonth.get(m.id) ?? {},
      documents: docsByMonth.get(m.id) ?? [],
      paymentProofs: proofsByMonth.get(m.id) ?? [],
      reconciliation: reconciliationByMonth.get(m.id) ?? {},
    }));

    const response: LedgerResponse = {
      home: {
        id: home.id,
        name: home.name,
        address: home.address,
        currency: home.currency,
        role,
        createdAt: home.createdAt.toISOString(),
      },
      role,
      year: activeYear,
      availableYears,
      columns: serializedColumns,
      months: monthRows,
      utilitySummaries,
    };

    return response;
  })
  .post(
    '/months',
    async ({ request, params, body, set }) => {
      await requireHomeManager(request, params.homeId);

      if (!Number.isInteger(body.year) || body.year < 2000 || body.year > 2100) {
        throw new HttpError(400, 'Year must be between 2000 and 2100');
      }
      if (!Number.isInteger(body.month) || body.month < 1 || body.month > 12) {
        throw new HttpError(400, 'Month must be between 1 and 12');
      }

      const existing = await db
        .select({ id: hoaMonths.id })
        .from(hoaMonths)
        .where(
          and(
            eq(hoaMonths.homeId, params.homeId),
            eq(hoaMonths.year, body.year),
            eq(hoaMonths.month, body.month),
          ),
        )
        .limit(1);

      if (existing.length > 0) {
        throw new HttpError(409, 'This month already exists for this home');
      }

      const [created] = await db
        .insert(hoaMonths)
        .values({
          homeId: params.homeId,
          year: body.year,
          month: body.month,
          notes: body.notes?.trim() || null,
          paymentStatus: body.paymentStatus ?? 'unpaid',
        })
        .returning();

      set.status = 201;
      return {
        month: {
          id: created.id,
          homeId: created.homeId,
          year: created.year,
          month: created.month,
          notes: created.notes,
          paymentStatus: created.paymentStatus,
          createdAt: created.createdAt.toISOString(),
        },
      };
    },
    {
      body: t.Object({
        year: t.Number(),
        month: t.Number(),
        notes: t.Optional(t.Union([t.String(), t.Null()])),
        paymentStatus: t.Optional(t.Union([t.Literal('unpaid'), t.Literal('paid')])),
      }),
    },
  )
  .patch(
    '/months/:monthId',
    async ({ request, params, body }) => {
      await requireHomeManager(request, params.homeId);

      const [existing] = await db
        .select()
        .from(hoaMonths)
        .where(and(eq(hoaMonths.id, params.monthId), eq(hoaMonths.homeId, params.homeId)))
        .limit(1);

      if (!existing) {
        throw new HttpError(404, 'Month not found');
      }

      const updates: Partial<typeof hoaMonths.$inferInsert> = {};
      if (body.notes !== undefined) {
        updates.notes = body.notes?.trim() || null;
      }
      if (body.paymentStatus !== undefined) {
        updates.paymentStatus = body.paymentStatus;
      }

      const [updated] =
        Object.keys(updates).length > 0
          ? await db
              .update(hoaMonths)
              .set(updates)
              .where(and(eq(hoaMonths.id, params.monthId), eq(hoaMonths.homeId, params.homeId)))
              .returning()
          : [existing];

      return {
        month: {
          id: updated.id,
          homeId: updated.homeId,
          year: updated.year,
          month: updated.month,
          notes: updated.notes,
          paymentStatus: updated.paymentStatus,
          createdAt: updated.createdAt.toISOString(),
        },
      };
    },
    {
      body: t.Object({
        notes: t.Optional(t.Union([t.String(), t.Null()])),
        paymentStatus: t.Optional(t.Union([t.Literal('unpaid'), t.Literal('paid')])),
      }),
    },
  )
  .delete('/months/:monthId', async ({ request, params }) => {
    await requireHomeManager(request, params.homeId);

    const [monthRow] = await db
      .select({ id: hoaMonths.id })
      .from(hoaMonths)
      .where(and(eq(hoaMonths.id, params.monthId), eq(hoaMonths.homeId, params.homeId)))
      .limit(1);

    if (!monthRow) {
      throw new HttpError(404, 'Month not found');
    }

    const docFiles = await db
      .select({ fileId: uploadedFiles.id, storageKey: uploadedFiles.storageKey })
      .from(monthDocuments)
      .innerJoin(uploadedFiles, eq(monthDocuments.fileId, uploadedFiles.id))
      .where(eq(monthDocuments.monthId, params.monthId));

    const proofFiles = await db
      .select({ fileId: uploadedFiles.id, storageKey: uploadedFiles.storageKey })
      .from(paymentProofs)
      .innerJoin(uploadedFiles, eq(paymentProofs.fileId, uploadedFiles.id))
      .where(eq(paymentProofs.monthId, params.monthId));

    const allFiles = [...docFiles, ...proofFiles];
    const fileIds = Array.from(new Set(allFiles.map((f) => f.fileId)));

    await db
      .delete(hoaMonths)
      .where(and(eq(hoaMonths.id, params.monthId), eq(hoaMonths.homeId, params.homeId)));

    if (fileIds.length > 0) {
      await db.delete(uploadedFiles).where(inArray(uploadedFiles.id, fileIds));
      await Promise.all(allFiles.map((f) => deleteStoredFileByKey(f.storageKey)));
    }

    return { ok: true };
  })
  .put(
    '/months/:monthId/cells/:columnId',
    async ({ request, params, body }) => {
      await requireHomeManager(request, params.homeId);

      const [monthRow] = await db
        .select({ id: hoaMonths.id })
        .from(hoaMonths)
        .where(and(eq(hoaMonths.id, params.monthId), eq(hoaMonths.homeId, params.homeId)))
        .limit(1);

      if (!monthRow) {
        throw new HttpError(404, 'Month not found');
      }

      const [colRow] = await db
        .select()
        .from(hoaColumns)
        .where(and(eq(hoaColumns.id, params.columnId), eq(hoaColumns.homeId, params.homeId)))
        .limit(1);

      if (!colRow) {
        throw new HttpError(404, 'Column not found');
      }

      const amount = colRow.dataType === 'text' ? null : normalizeNumericInput(body.amount);
      if (colRow.reconcileConsumption && amount !== null && Number(amount) < 0) {
        throw new HttpError(400, 'Billed quantity cannot be negative for reconciled columns');
      }

      let insertDeclaredAmount: string | null = null;
      let shouldUpdateDeclaredAmount = false;
      let updateDeclaredAmount: string | null = null;

      if (colRow.dataType !== 'number') {
        insertDeclaredAmount = null;
        shouldUpdateDeclaredAmount = true;
        updateDeclaredAmount = null;
      } else if (body.declaredAmount !== undefined) {
        const normalizedDeclared = normalizeNumericInput(body.declaredAmount);
        if (normalizedDeclared !== null && Number(normalizedDeclared) < 0) {
          throw new HttpError(400, 'Declared consumption cannot be negative');
        }
        insertDeclaredAmount = normalizedDeclared;
        shouldUpdateDeclaredAmount = true;
        updateDeclaredAmount = normalizedDeclared;
      }

      const textValue = colRow.dataType === 'text' ? (body.textValue?.trim() || null) : null;
      const note = body.note?.trim() || null;

      const updateSet: {
        amount: string | null;
        declaredAmount?: string | null;
        textValue: string | null;
        note: string | null;
        updatedAt: Date;
      } = {
        amount,
        textValue,
        note,
        updatedAt: new Date(),
      };
      if (shouldUpdateDeclaredAmount) {
        updateSet.declaredAmount = updateDeclaredAmount;
      }

      const [cell] = await db
        .insert(hoaCells)
        .values({
          monthId: params.monthId,
          columnId: params.columnId,
          amount,
          declaredAmount: insertDeclaredAmount,
          textValue,
          note,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [hoaCells.monthId, hoaCells.columnId],
          set: updateSet,
        })
        .returning();

      return {
        cell: {
          id: cell.id,
          monthId: cell.monthId,
          columnId: cell.columnId,
          amount: cell.amount,
          declaredAmount: cell.declaredAmount,
          textValue: cell.textValue,
          note: cell.note,
          updatedAt: cell.updatedAt.toISOString(),
        },
      };
    },
    {
      body: t.Object({
        amount: t.Optional(t.Union([t.Number(), t.String(), t.Null()])),
        declaredAmount: t.Optional(t.Union([t.Number(), t.String(), t.Null()])),
        textValue: t.Optional(t.Union([t.String(), t.Null()])),
        note: t.Optional(t.Union([t.String(), t.Null()])),
      }),
    },
  );
