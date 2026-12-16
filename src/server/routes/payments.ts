import { and, eq, inArray } from 'drizzle-orm';
import { Elysia, t } from 'elysia';
import { db } from '../db';
import {
  hoaColumns,
  hoaMonths,
  paymentProofColumns,
  paymentProofs,
  uploadedFiles,
} from '../db/schema';
import { HttpError, requireHomeManager } from '../auth/guards';
import { deleteStoredFileByKey, saveUploadedFile } from '../storage/files';

function parseColumnIdsJson(raw: FormDataEntryValue | null): string[] {
  if (typeof raw !== 'string') {
    throw new HttpError(400, 'columnIds JSON array is required');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new HttpError(400, 'Invalid columnIds JSON');
  }
  if (!Array.isArray(parsed) || parsed.length === 0 || !parsed.every((x) => typeof x === 'string')) {
    throw new HttpError(400, 'Select at least one column covered by this payment proof');
  }
  return Array.from(new Set(parsed));
}

function parseOptionalAmount(val: number | string | null | undefined): string | null {
  if (val === undefined || val === null || val === '') return null;
  const num = typeof val === 'number' ? val : Number(String(val).trim());
  if (!Number.isFinite(num)) {
    throw new HttpError(400, 'Payment amount must be a valid number');
  }
  return num.toFixed(2);
}

export const paymentRoutes = new Elysia({ prefix: '/homes/:homeId' })
  .post('/months/:monthId/payments', async ({ request, params, set }) => {
    const { user } = await requireHomeManager(request, params.homeId);

    const [monthRow] = await db
      .select({ id: hoaMonths.id })
      .from(hoaMonths)
      .where(and(eq(hoaMonths.id, params.monthId), eq(hoaMonths.homeId, params.homeId)))
      .limit(1);

    if (!monthRow) {
      throw new HttpError(404, 'Month not found');
    }

    const formData = await request.formData();
    const file = formData.get('file');
    if (!(file instanceof File)) {
      throw new HttpError(400, 'Proof of payment file is required');
    }

    const columnIds = parseColumnIdsJson(formData.get('columnIds'));

    const cols = await db
      .select({ id: hoaColumns.id })
      .from(hoaColumns)
      .where(and(eq(hoaColumns.homeId, params.homeId), inArray(hoaColumns.id, columnIds)));

    if (cols.length !== columnIds.length) {
      throw new HttpError(400, 'One or more selected columns do not belong to this home');
    }

    const rawPaidAt = formData.get('paidAt');
    const paidAt = typeof rawPaidAt === 'string' && rawPaidAt.trim() ? rawPaidAt.trim() : null;
    if (paidAt && !/^\d{4}-\d{2}-\d{2}$/.test(paidAt)) {
      throw new HttpError(400, 'paidAt must be in YYYY-MM-DD format');
    }

    const rawAmount = formData.get('amount');
    const amount = parseOptionalAmount(typeof rawAmount === 'string' ? rawAmount : null);

    const rawNote = formData.get('note');
    const note = typeof rawNote === 'string' && rawNote.trim() ? rawNote.trim() : null;

    const rawMarkAsPaid = formData.get('markAsPaid');
    const markAsPaid = rawMarkAsPaid === null ? true : String(rawMarkAsPaid) !== 'false';

    const savedFile = await saveUploadedFile({
      file,
      homeId: params.homeId,
      uploadedBy: user.id,
    });

    const [proof] = await db
      .insert(paymentProofs)
      .values({
        homeId: params.homeId,
        monthId: params.monthId,
        fileId: savedFile.id,
        paidAt,
        amount,
        note,
      })
      .returning();

    await db.insert(paymentProofColumns).values(
      columnIds.map((columnId) => ({
        paymentProofId: proof.id,
        columnId,
      })),
    );

    if (markAsPaid) {
      await db
        .update(hoaMonths)
        .set({ paymentStatus: 'paid' })
        .where(and(eq(hoaMonths.id, params.monthId), eq(hoaMonths.homeId, params.homeId)));
    }

    set.status = 201;
    return {
      paymentProof: {
        id: proof.id,
        homeId: proof.homeId,
        monthId: proof.monthId,
        fileId: savedFile.id,
        fileName: savedFile.originalName,
        mimeType: savedFile.mimeType,
        sizeBytes: savedFile.sizeBytes,
        fileUrl: `/api/files/${savedFile.id}`,
        paidAt: proof.paidAt,
        amount: proof.amount,
        note: proof.note,
        columnIds,
        createdAt: proof.createdAt.toISOString(),
      },
    };
  })
  .patch(
    '/payments/:paymentId',
    async ({ request, params, body }) => {
      await requireHomeManager(request, params.homeId);

      const [existing] = await db
        .select()
        .from(paymentProofs)
        .where(and(eq(paymentProofs.id, params.paymentId), eq(paymentProofs.homeId, params.homeId)))
        .limit(1);

      if (!existing) {
        throw new HttpError(404, 'Payment proof not found');
      }

      const updates: Partial<typeof paymentProofs.$inferInsert> = {};
      if (body.paidAt !== undefined) {
        const paidAt = body.paidAt?.trim() || null;
        if (paidAt && !/^\d{4}-\d{2}-\d{2}$/.test(paidAt)) {
          throw new HttpError(400, 'paidAt must be in YYYY-MM-DD format');
        }
        updates.paidAt = paidAt;
      }
      if (body.amount !== undefined) {
        updates.amount = parseOptionalAmount(body.amount);
      }
      if (body.note !== undefined) {
        updates.note = body.note?.trim() || null;
      }

      let finalColumnIds: string[] | null = null;
      if (body.columnIds !== undefined) {
        const uniqueIds = Array.from(new Set(body.columnIds));
        if (uniqueIds.length === 0) {
          throw new HttpError(400, 'Select at least one column covered by this payment proof');
        }
        const cols = await db
          .select({ id: hoaColumns.id })
          .from(hoaColumns)
          .where(and(eq(hoaColumns.homeId, params.homeId), inArray(hoaColumns.id, uniqueIds)));
        if (cols.length !== uniqueIds.length) {
          throw new HttpError(400, 'One or more selected columns do not belong to this home');
        }
        finalColumnIds = uniqueIds;
      }

      const [updated] =
        Object.keys(updates).length > 0
          ? await db
              .update(paymentProofs)
              .set(updates)
              .where(eq(paymentProofs.id, params.paymentId))
              .returning()
          : [existing];

      if (finalColumnIds) {
        await db
          .delete(paymentProofColumns)
          .where(eq(paymentProofColumns.paymentProofId, params.paymentId));
        await db.insert(paymentProofColumns).values(
          finalColumnIds.map((columnId) => ({
            paymentProofId: params.paymentId,
            columnId,
          })),
        );
      } else {
        const links = await db
          .select({ columnId: paymentProofColumns.columnId })
          .from(paymentProofColumns)
          .where(eq(paymentProofColumns.paymentProofId, params.paymentId));
        finalColumnIds = links.map((l) => l.columnId);
      }

      return {
        paymentProof: {
          id: updated.id,
          homeId: updated.homeId,
          monthId: updated.monthId,
          fileId: updated.fileId,
          paidAt: updated.paidAt,
          amount: updated.amount,
          note: updated.note,
          columnIds: finalColumnIds,
          createdAt: updated.createdAt.toISOString(),
        },
      };
    },
    {
      body: t.Object({
        paidAt: t.Optional(t.Union([t.String(), t.Null()])),
        amount: t.Optional(t.Union([t.Number(), t.String(), t.Null()])),
        note: t.Optional(t.Union([t.String(), t.Null()])),
        columnIds: t.Optional(t.Array(t.String())),
      }),
    },
  )
  .delete('/payments/:paymentId', async ({ request, params }) => {
    await requireHomeManager(request, params.homeId);

    const rows = await db
      .select({
        paymentId: paymentProofs.id,
        fileId: uploadedFiles.id,
        storageKey: uploadedFiles.storageKey,
      })
      .from(paymentProofs)
      .innerJoin(uploadedFiles, eq(paymentProofs.fileId, uploadedFiles.id))
      .where(and(eq(paymentProofs.id, params.paymentId), eq(paymentProofs.homeId, params.homeId)))
      .limit(1);

    const target = rows[0];
    if (!target) {
      throw new HttpError(404, 'Payment proof not found');
    }

    await db.delete(uploadedFiles).where(eq(uploadedFiles.id, target.fileId));
    await deleteStoredFileByKey(target.storageKey);

    return { ok: true };
  });
