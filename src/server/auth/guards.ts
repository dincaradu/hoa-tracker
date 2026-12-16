import { and, eq } from 'drizzle-orm';
import type { EffectiveHomeRole } from '../../shared/types';
import { db } from '../db';
import { homeMembers } from '../db/schema';
import { type AuthUser, extractSessionToken, getUserBySessionToken } from './session';

export class HttpError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

export async function getAuthenticatedUser(request: Request): Promise<AuthUser | null> {
  const token = extractSessionToken(request);
  if (!token) return null;
  return getUserBySessionToken(token);
}

export async function requireAuth(request: Request): Promise<AuthUser> {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    throw new HttpError(401, 'Authentication required');
  }
  return user;
}

export async function requireAdmin(request: Request): Promise<AuthUser> {
  const user = await requireAuth(request);
  if (!user.isAdmin) {
    throw new HttpError(403, 'Administrator privileges required');
  }
  return user;
}

export async function getHomeRole(
  user: AuthUser,
  homeId: string,
): Promise<EffectiveHomeRole | null> {
  if (user.isAdmin) {
    return 'admin';
  }
  const rows = await db
    .select({ role: homeMembers.role })
    .from(homeMembers)
    .where(and(eq(homeMembers.homeId, homeId), eq(homeMembers.userId, user.id)))
    .limit(1);

  return rows[0]?.role ?? null;
}

export async function requireHomeViewer(
  request: Request,
  homeId: string,
): Promise<{ user: AuthUser; role: EffectiveHomeRole }> {
  const user = await requireAuth(request);
  const role = await getHomeRole(user, homeId);
  if (!role) {
    throw new HttpError(403, 'You do not have access to this home');
  }
  return { user, role };
}

export async function requireHomeManager(
  request: Request,
  homeId: string,
): Promise<{ user: AuthUser; role: 'admin' | 'user' }> {
  const user = await requireAuth(request);
  const role = await getHomeRole(user, homeId);
  if (role !== 'admin' && role !== 'user') {
    throw new HttpError(403, 'Manager access required for this home');
  }
  return { user, role };
}
