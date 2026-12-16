import { and, eq } from 'drizzle-orm';
import { Elysia } from 'elysia';
import { db } from '../db';
import { hoaMonths, monthDocuments, uploadedFiles } from '../db/schema';
import { HttpError, requireHomeManager } from '../auth/guards';
import { deleteStoredFileByKey, saveUploadedFile } from '../storage/files';
import type { DocumentCategory } from '../../shared/types';

const VALID_CATEGORIES = new Set<DocumentCategory>([
  'water_meter',
  'electricity_meter',
  'hoa_breakdown',
  'other',
]);

export const documentRoutes = new Elysia({ prefix: '/homes/:homeId' })
  .post('/months/:monthId/documents', async ({ request, params, set }) => {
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
    const rawCategory = String(formData.get('category') ?? '').trim() as DocumentCategory;
    const rawCaption = formData.get('caption');
    const caption = typeof rawCaption === 'string' && rawCaption.trim() ? rawCaption.trim() : null;

    if (!(file instanceof File)) {
      throw new HttpError(400, 'File is required');
    }
    if (!VALID_CATEGORIES.has(rawCategory)) {
      throw new HttpError(400, 'Invalid document category');
    }

    const savedFile = await saveUploadedFile({
      file,
      homeId: params.homeId,
      uploadedBy: user.id,
    });

    const [doc] = await db
      .insert(monthDocuments)
      .values({
        homeId: params.homeId,
        monthId: params.monthId,
        fileId: savedFile.id,
        category: rawCategory,
        caption,
      })
      .returning();

    set.status = 201;
    return {
      document: {
        id: doc.id,
        homeId: doc.homeId,
        monthId: doc.monthId,
        fileId: savedFile.id,
        fileName: savedFile.originalName,
        mimeType: savedFile.mimeType,
        sizeBytes: savedFile.sizeBytes,
        fileUrl: `/api/files/${savedFile.id}`,
        category: doc.category,
        caption: doc.caption,
        createdAt: doc.createdAt.toISOString(),
      },
    };
  })
  .delete('/documents/:docId', async ({ request, params }) => {
    await requireHomeManager(request, params.homeId);

    const rows = await db
      .select({
        docId: monthDocuments.id,
        fileId: uploadedFiles.id,
        storageKey: uploadedFiles.storageKey,
      })
      .from(monthDocuments)
      .innerJoin(uploadedFiles, eq(monthDocuments.fileId, uploadedFiles.id))
      .where(and(eq(monthDocuments.id, params.docId), eq(monthDocuments.homeId, params.homeId)))
      .limit(1);

    const target = rows[0];
    if (!target) {
      throw new HttpError(404, 'Document not found');
    }

    await db.delete(uploadedFiles).where(eq(uploadedFiles.id, target.fileId));
    await deleteStoredFileByKey(target.storageKey);

    return { ok: true };
  });
