import { mkdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { db } from '../db';
import { uploadedFiles } from '../db/schema';
import { env } from '../env';
import { HttpError } from '../auth/guards';

export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

export const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/heic',
  'application/pdf',
]);

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/heic': '.heic',
  'application/pdf': '.pdf',
};

function sanitizeExtension(originalName: string, mimeType: string): string {
  const ext = path.extname(originalName).toLowerCase();
  if (/^\.[a-z0-9]{1,8}$/.test(ext)) {
    return ext;
  }
  return MIME_TO_EXT[mimeType] ?? '';
}

export function getStoredFilePath(storageKey: string): string {
  const safeBase = path.basename(storageKey);
  if (!safeBase || safeBase !== storageKey || safeBase.includes('..')) {
    throw new HttpError(400, 'Invalid file storage key');
  }
  const resolved = path.resolve(env.UPLOAD_DIR, safeBase);
  const uploadRoot = path.resolve(env.UPLOAD_DIR);
  if (!resolved.startsWith(uploadRoot + path.sep) && resolved !== uploadRoot) {
    throw new HttpError(400, 'Invalid file path');
  }
  return resolved;
}

export async function saveUploadedFile(params: {
  file: File;
  homeId: string;
  uploadedBy: string;
}) {
  const { file, homeId, uploadedBy } = params;

  if (!(file instanceof File) || file.size === 0) {
    throw new HttpError(400, 'A non-empty file is required');
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new HttpError(400, 'File exceeds maximum allowed size of 15 MB');
  }

  const mimeType = file.type || 'application/octet-stream';
  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    throw new HttpError(
      400,
      'Unsupported file type. Allowed types: JPEG, PNG, WEBP, GIF, HEIC, and PDF',
    );
  }

  await mkdir(env.UPLOAD_DIR, { recursive: true });
  const ext = sanitizeExtension(file.name || 'upload', mimeType);
  const storageKey = `${randomUUID()}${ext}`;
  const targetPath = getStoredFilePath(storageKey);

  const bytes = await file.arrayBuffer();
  await Bun.write(targetPath, bytes);

  const [record] = await db
    .insert(uploadedFiles)
    .values({
      homeId,
      uploadedBy,
      originalName: file.name || `upload${ext}`,
      storageKey,
      mimeType,
      sizeBytes: file.size,
    })
    .returning();

  return record;
}

export async function deleteStoredFileByKey(storageKey: string): Promise<void> {
  try {
    const filePath = getStoredFilePath(storageKey);
    await unlink(filePath);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code !== 'ENOENT') {
      throw err;
    }
  }
}
