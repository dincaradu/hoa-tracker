import { eq } from 'drizzle-orm';
import { Elysia } from 'elysia';
import { db } from '../db';
import { uploadedFiles } from '../db/schema';
import { HttpError, requireHomeViewer } from '../auth/guards';
import { getStoredFilePath } from '../storage/files';

export const fileRoutes = new Elysia({ prefix: '/files' }).get('/:fileId', async ({ request, params }) => {
  const rows = await db
    .select()
    .from(uploadedFiles)
    .where(eq(uploadedFiles.id, params.fileId))
    .limit(1);

  const fileRecord = rows[0];
  if (!fileRecord) {
    throw new HttpError(404, 'File not found');
  }

  await requireHomeViewer(request, fileRecord.homeId);

  const filePath = getStoredFilePath(fileRecord.storageKey);
  const bunFile = Bun.file(filePath);
  const exists = await bunFile.exists();
  if (!exists) {
    throw new HttpError(404, 'File data missing from storage');
  }

  const safeFilename = fileRecord.originalName.replace(/["\r\n]/g, '_');

  return new Response(bunFile, {
    headers: {
      'Content-Type': fileRecord.mimeType,
      'Content-Disposition': `inline; filename="${safeFilename}"`,
      'Cache-Control': 'private, max-age=3600',
    },
  });
});
