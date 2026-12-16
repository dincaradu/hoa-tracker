import path from 'node:path';

export const env = {
  DATABASE_URL:
    process.env.DATABASE_URL ?? 'postgres://hoa_user:hoa_password@localhost:5432/tracker_hoa',
  PORT: Number(process.env.PORT ?? 3001),
  UPLOAD_DIR: path.resolve(process.cwd(), process.env.UPLOAD_DIR ?? './uploads'),
  SESSION_TTL_DAYS: Math.max(1, Number(process.env.SESSION_TTL_DAYS ?? 7)),
};
